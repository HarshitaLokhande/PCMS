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
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const InterviewExperience = require('../src/models/InterviewExperience');
const TrainingSession = require('../src/models/TrainingSession');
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
} = require('./helpers/builders');

let seq = 0;
const nextEmail = (prefix) => {
  seq += 1;
  return `${prefix}${seq}@college.edu`;
};

let admin;
let trainingUser;
let student;
let department;
let otherDepartment;
let category;
let programme;
let session;
let company;
let draftDrive;
let openDrive;
let application;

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
    CoordinatorAssignment.init(),
    InterviewExperience.init(),
    TrainingSession.init(),
  ]);
});

beforeEach(async () => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  department = await Department.create(buildDepartment({ name: 'IT' }));
  otherDepartment = await Department.create(buildDepartment({ name: 'ME' }));
  category = await Category.create(buildCategory());
  programme = await Programme.create(
    buildProgramme({ departmentId: department._id, categoryId: category._id })
  );
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany());
  admin = await createUser({ role: 'admin' });
  trainingUser = await createUser({ role: 'training' });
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
  const dates = {
    registrationOpensAt: new Date(now - 3600000),
    registrationClosesAt: new Date(now + 86400000),
    driveDate: new Date(now + 172800000),
  };
  const targets = [
    {
      departmentId: department._id,
      programmeId: programme._id,
      categoryId: category._id,
      yearOfPassing: 2027,
      minCgpa: 7,
    },
  ];

  draftDrive = await Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      ownerDepartmentId: department._id,
      status: 'Draft',
      roleTitle: 'Engineer',
      location: 'Pune',
      packageLpa: 10,
      dates,
      targets,
    })
  );

  openDrive = await Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date(),
      dates,
      targets,
    })
  );

  application = await Application.create(
    buildApplication({
      studentId: student._id,
      driveId: openDrive._id,
      status: 'Shortlisted',
      targetIndex: 0,
      eligibilityResult: { status: 'Eligible', reasons: [] },
      profileSnapshot: { batch: 2027, cgpa: 8.2, verified: true },
    })
  );
});

function forbiddenExtras() {
  return [
    { role: 'admin' },
    { active: false },
    { verified: true },
    { status: 'Selected' },
    { isFinal: true },
    { createdBy: String(admin._id) },
    { assignedBy: String(oid()) },
    { moderationStatus: 'Approved' },
    { departmentId: String(otherDepartment._id) },
  ];
}

describe('mass assignment and prototype keys (AUTH-4, D277)', () => {
  it('refuses or ignores each forbidden key on representative write routes', async () => {
    for (const extra of forbiddenExtras()) {
      const registerRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Mass User',
          email: nextEmail('mass'),
          password: PASSWORD,
          ...extra,
        });
      expect([201, 400]).toContain(registerRes.status);
      if (registerRes.status === 201) {
        const stored = await User.findById(registerRes.body.data.user._id).lean();
        expect(stored.role).toBe('student');
        expect(stored.active).toBe(true);
      }

      const profileStudent = await createUser({
        role: 'student',
        departmentId: department._id,
        categoryId: category._id,
      });
      const createProfileRes = await request(app)
        .post('/api/students')
        .set(authHeader(profileStudent))
        .send({
          enrollmentNo: `E${seq}${Date.now()}`.slice(0, 20),
          programmeId: String(programme._id),
          batch: 2027,
          completedSemesters: 2,
          cgpa: 8,
          tenthPercent: 90,
          twelfthPercent: 85,
          ...extra,
        });
      expect([201, 400]).toContain(createProfileRes.status);
      if (createProfileRes.status === 201) {
        const profile = await StudentProfile.findOne({ userId: profileStudent._id }).lean();
        expect(profile.verified).toBe(false);
        expect(String(profile.departmentId)).toBe(String(department._id));
      }

      const updateProfileRes = await request(app)
        .patch(`/api/students/${student._id}`)
        .set(authHeader(student))
        .send({ skills: ['Java'], ...extra });
      expect([200, 400]).toContain(updateProfileRes.status);
      const profileAfter = await StudentProfile.findOne({ userId: student._id }).lean();
      expect(profileAfter.verified).toBe(true);
      expect(String(profileAfter.departmentId)).toBe(String(department._id));

      const driveCreateRes = await request(app)
        .post('/api/drives')
        .set(authHeader(admin))
        .send({
          companyId: String(company._id),
          sessionId: String(session._id),
          level: 'university',
          dates: {
            registrationOpensAt: '2026-11-10T10:00:00',
            driveDate: '2026-11-20',
          },
          ...extra,
        });
      expect([201, 400]).toContain(driveCreateRes.status);
      if (driveCreateRes.status === 201) {
        const driveId = driveCreateRes.body.data.drive.id || driveCreateRes.body.data.drive._id;
        const created = await Drive.findById(driveId).lean();
        expect(created).toBeTruthy();
        expect(created.status).toBe('Draft');
        expect(String(created.createdBy)).toBe(String(admin._id));
      }

      const driveUpdateRes = await request(app)
        .patch(`/api/drives/${draftDrive._id}`)
        .set(authHeader(admin))
        .send({ roleTitle: 'Updated Role', ...extra });
      expect([200, 400]).toContain(driveUpdateRes.status);
      const driveAfter = await Drive.findById(draftDrive._id).lean();
      expect(driveAfter.status).toBe('Draft');

      const applyRes = await request(app)
        .post(`/api/drives/${openDrive._id}/apply`)
        .set(authHeader(student))
        .send({ ...extra });
      expect([201, 400, 409]).toContain(applyRes.status);

      const selectRes = await request(app)
        .post(`/api/applications/${application._id}/select`)
        .set(authHeader(admin))
        .send({ type: 'fulltime', ...extra });
      expect([200, 201, 400, 409]).toContain(selectRes.status);

      const coordinator = await createUser({ role: 'coordinator', departmentId: department._id });
      const assignmentRes = await request(app)
        .post('/api/assignments')
        .set(authHeader(admin))
        .send({
          userId: String(coordinator._id),
          driveId: String(openDrive._id),
          functions: ['registration_verification'],
          ...extra,
        });
      expect([201, 400]).toContain(assignmentRes.status);
      if (assignmentRes.status === 201) {
        const stored = await CoordinatorAssignment.findById(assignmentRes.body.data.id).lean();
        expect(String(stored.assignedBy)).toBe(String(admin._id));
      }

      const experienceRes = await request(app)
        .post('/api/experiences')
        .set(authHeader(student))
        .send({ company: 'Acme', role: 'SDE', year: 2026, ...extra });
      expect([201, 400]).toContain(experienceRes.status);
      if (experienceRes.status === 201) {
        const stored = await InterviewExperience.findById(experienceRes.body.data.id).lean();
        expect(stored.moderationStatus).toBe('Pending');
      }

      const trainingRes = await request(app)
        .post('/api/training')
        .set(authHeader(trainingUser))
        .send({
          title: 'Aptitude',
          schedule: { start: '2030-06-01T10:00:00', end: '2030-06-01T12:00:00' },
          venue: 'Hall A',
          capacity: 30,
          ...extra,
        });
      expect([201, 400]).toContain(trainingRes.status);
      if (trainingRes.status === 201) {
        const stored = await TrainingSession.findById(trainingRes.body.data.id).lean();
        expect(String(stored.createdBy)).toBe(String(trainingUser._id));
      }

      const skillsRes = await request(app)
        .put('/api/resume/skills')
        .set(authHeader(student))
        .send({ skills: ['Java'], ...extra });
      expect([200, 400]).toContain(skillsRes.status);
      if (skillsRes.status === 200) {
        const profile = await StudentProfile.findOne({ userId: student._id }).lean();
        expect(profile.role).toBeUndefined();
        expect(profile.isFinal).toBeUndefined();
      }
    }
  });

  it('refuses or ignores prototype keys and leaves Object.prototype clean', async () => {
    const email = nextEmail('proto');
    // JSON.stringify drops __proto__; send raw bodies so the keys are actually present.
    const registerRaw = `{"name":"Proto User","email":"${email}","password":"${PASSWORD}","__proto__":{"admin":true}}`;
    const registerRes = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send(registerRaw);
    expect([201, 400]).toContain(registerRes.status);

    const experienceRaw =
      '{"company":"Acme","role":"SDE","year":2026,"__proto__":{"admin":true}}';
    const experienceRes = await request(app)
      .post('/api/experiences')
      .set(authHeader(student))
      .set('Content-Type', 'application/json')
      .send(experienceRaw);
    expect([201, 400]).toContain(experienceRes.status);

    const skillsRaw = '{"skills":["Go"],"constructor":{"prototype":{"admin":true}}}';
    const skillsRes = await request(app)
      .put('/api/resume/skills')
      .set(authHeader(student))
      .set('Content-Type', 'application/json')
      .send(skillsRaw);
    expect([200, 400]).toContain(skillsRes.status);

    expect(Object.prototype.admin).toBeUndefined();
    expect(({}).admin).toBeUndefined();
  });
});
