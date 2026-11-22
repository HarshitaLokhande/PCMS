const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const StudentProfile = require('../src/models/StudentProfile');
const Application = require('../src/models/Application');
const Offer = require('../src/models/Offer');
const Debarment = require('../src/models/Debarment');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const InterviewExperience = require('../src/models/InterviewExperience');
const TrainingSession = require('../src/models/TrainingSession');
const QueueEntry = require('../src/models/QueueEntry');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader, PASSWORD } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildStudentProfile,
  buildApplication,
  buildOffer,
  buildDebarment,
  buildCoordinatorAssignment,
  buildInterviewExperience,
} = require('./helpers/builders');

const SAMPLE_ID = 'a'.repeat(24);

const operatorBodies = [
  { email: { $gt: '' }, password: PASSWORD },
  { email: { $ne: null }, password: PASSWORD },
  { email: 'op@college.edu', password: { $gt: '' } },
  { email: ['op@college.edu'], password: PASSWORD },
  { email: { nested: true }, password: PASSWORD },
  { email: 'x'.repeat(10000), password: PASSWORD },
];

// forgot-password only validates email; a plain valid email returns 200 by design (D40).
const forgotOperatorBodies = [
  { email: { $gt: '' } },
  { email: { $ne: null } },
  { email: ['op@college.edu'] },
  { email: { nested: true } },
  { email: 'x'.repeat(10000) },
];

let admin;
let student;
let department;
let category;
let programme;
let session;
let company;
let drive;

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Company.init(),
    Drive.init(),
    StudentProfile.init(),
    Application.init(),
    Offer.init(),
    Debarment.init(),
    CoordinatorAssignment.init(),
    InterviewExperience.init(),
    TrainingSession.init(),
    QueueEntry.init(),
  ]);
});

beforeEach(async () => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  department = await Department.create(buildDepartment());
  category = await Category.create(buildCategory());
  programme = await Programme.create(
    buildProgramme({ departmentId: department._id, categoryId: category._id })
  );
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany());
  admin = await createUser({ role: 'admin' });
  student = await createUser({
    role: 'student',
    departmentId: department._id,
    categoryId: category._id,
  });
  await StudentProfile.create(
    buildStudentProfile({
      userId: student._id,
      programmeId: programme._id,
      departmentId: department._id,
      categoryId: category._id,
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: new Date() },
    })
  );
  const now = Date.now();
  drive = await Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date(),
      dates: {
        registrationOpensAt: new Date(now - 3600000),
        registrationClosesAt: new Date(now + 86400000),
        driveDate: new Date(now + 172800000),
      },
      targets: [
        {
          departmentId: department._id,
          programmeId: programme._id,
          categoryId: category._id,
          yearOfPassing: 2027,
          minCgpa: 7,
        },
      ],
    })
  );
});

const expectAuthInjectionRejected = (res) => {
  expect([400, 401]).toContain(res.status);
  expect(res.status).not.toBe(500);
  expect(res.body.data?.token).toBeUndefined();
  if (res.body.data) expect(res.body.data.token).toBeUndefined();
};

describe('NoSQL / operator injection (D277, NFR-2)', () => {
  it.each([
    ['login', '/api/auth/login'],
    ['register', '/api/auth/register'],
  ])('rejects operator payloads on %s', async (_label, path) => {
    for (const body of operatorBodies) {
      const payload = path.includes('register')
        ? {
            name: 'Op User',
            email: body.email,
            password: typeof body.password === 'string' ? body.password : 'Password123!',
          }
        : body;

      if (path.includes('register') && typeof body.password !== 'string') {
        payload.password = { $gt: '' };
      }

      const res = await request(app).post(path).send(payload);
      expectAuthInjectionRejected(res);
    }
  });

  it('rejects operator payloads on forgot-password', async () => {
    for (const body of forgotOperatorBodies) {
      const res = await request(app).post('/api/auth/forgot-password').send(body);
      expectAuthInjectionRejected(res);
    }
  });

  it('rejects query operators on representative list routes', async () => {
    const queries = [
      'role[$ne]=x',
      'status[$gt]=',
      'q[$regex]=.*',
      'page[$gt]=0',
      'driveId[$ne]=1',
    ];

    const routes = [
      { method: 'get', path: '/api/users', actor: admin },
      { method: 'get', path: '/api/students', actor: admin },
      { method: 'get', path: '/api/drives', actor: admin },
      { method: 'get', path: `/api/drives/${drive._id}/applicants`, actor: admin },
      { method: 'get', path: `/api/drives/${drive._id}/offers`, actor: admin },
      { method: 'get', path: '/api/debarments', actor: admin },
      { method: 'get', path: '/api/assignments', actor: admin },
      { method: 'get', path: '/api/audit', actor: admin },
      { method: 'get', path: '/api/analytics/overview', actor: admin },
      { method: 'get', path: '/api/experiences', actor: student },
      { method: 'get', path: '/api/training', actor: admin },
    ];

    for (const route of routes) {
      for (const query of queries) {
        const res = await request(app)
          [route.method](`${route.path}?${query}`)
          .set(authHeader(route.actor));

        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
        expect(res.status).not.toBe(500);
        expect(res.body.data).toBeUndefined();
      }
    }
  });

  it('rejects body ids as objects on representative write routes and changes nothing', async () => {
    const before = {
      applications: await Application.countDocuments(),
      offers: await Offer.countDocuments(),
      assignments: await CoordinatorAssignment.countDocuments(),
      queue: await QueueEntry.countDocuments(),
      debarments: await Debarment.countDocuments(),
      experiences: await InterviewExperience.countDocuments(),
      training: await TrainingSession.countDocuments(),
    };

    const attacks = [
      {
        req: () =>
          request(app)
            .post(`/api/drives/${drive._id}/apply`)
            .set(authHeader(student))
            .send({ studentId: { $ne: null } }),
      },
      {
        req: () =>
          request(app)
            .post(`/api/applications/${SAMPLE_ID}/select`)
            .set(authHeader(admin))
            .send({ type: 'fulltime', driveId: { $gt: '' } }),
      },
      {
        req: () =>
          request(app)
            .post('/api/assignments')
            .set(authHeader(admin))
            .send({
              userId: ['x'],
              driveId: String(drive._id),
              functions: ['registration_verification'],
            }),
      },
      {
        req: () =>
          request(app)
            .post(`/api/interviews/panels/${SAMPLE_ID}/entries`)
            .set(authHeader(admin))
            .send({ studentIds: [{ $ne: null }] }),
      },
      {
        req: () =>
          request(app)
            .post('/api/offers/choose')
            .set(authHeader(student))
            .send({ offerId: { $ne: null } }),
      },
      {
        req: () =>
          request(app)
            .post(`/api/debarments/${SAMPLE_ID}/decision`)
            .set(authHeader(admin))
            .send({ decision: 'waive', reason: 'not valid attack payload here', studentId: { $ne: null } }),
      },
      {
        req: () =>
          request(app)
            .post('/api/experiences')
            .set(authHeader(student))
            .send({
              company: 'Acme',
              role: 'SDE',
              year: 2026,
              studentId: { $ne: null },
            }),
      },
      {
        req: () =>
          request(app)
            .post(`/api/training/${encodeURIComponent('[object Object]')}/register`)
            .set(authHeader(student)),
      },
    ];

    for (const attack of attacks) {
      const res = await attack.req();
      expect([400, 404]).toContain(res.status);
      expect(res.status).not.toBe(500);
    }

    expect(await Application.countDocuments()).toBe(before.applications);
    expect(await Offer.countDocuments()).toBe(before.offers);
    expect(await CoordinatorAssignment.countDocuments()).toBe(before.assignments);
    expect(await QueueEntry.countDocuments()).toBe(before.queue);
    expect(await Debarment.countDocuments()).toBe(before.debarments);
    expect(await InterviewExperience.countDocuments()).toBe(before.experiences);
    expect(await TrainingSession.countDocuments()).toBe(before.training);
  });

  it('rejects repeated query keys on enum filters', async () => {
    const drivesRes = await request(app)
      .get('/api/drives?status=Open&status=Closed')
      .set(authHeader(admin));
    expect(drivesRes.status).toBe(400);

    const debarRes = await request(app)
      .get('/api/debarments?status=Proposed&status=Confirmed')
      .set(authHeader(admin));
    expect(debarRes.status).toBe(400);
  });
});
