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
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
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
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const STAFF_ROLES = ['admin', 'po', 'coordinator', 'volunteer', 'training'];
const LIST_KEYS = [
  'appliedAt',
  'driveId',
  'eligibilityResult',
  'id',
  'review',
  'rounds',
  'snapshot',
  'status',
  'studentId',
  'targetIndex',
];
const SNAPSHOT_KEYS = [
  'activeBacklogs',
  'batch',
  'cgpa',
  'email',
  'enrollmentNo',
  'name',
  'programmeId',
  'tenthPercent',
  'twelfthPercent',
  'verified',
];

const withdrawFrom = (actor, id, body) => {
  const req = request(app).post(`/api/applications/${id}/withdraw`).set(authHeader(actor));
  return body === undefined ? req : req.send(body);
};
const review = (actor, id, body) => request(app).post(`/api/applications/${id}/review`).set(authHeader(actor)).send(body);
const listReviews = (actor, query = {}) =>
  request(app).get('/api/applications/reviews').query(query).set(authHeader(actor));
const listApplicants = (actor, driveId, query = {}) =>
  request(app).get(`/api/drives/${driveId}/applicants`).query(query).set(authHeader(actor));
const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const plain = (doc) => JSON.parse(JSON.stringify(doc));
const withoutChangeFields = ({ status, statusHistory, review: _review, updatedAt, ...rest }) => rest;

let admin;
let deptA;
let deptB;
let catX;
let catY;
let progAX;
let progBX;
let progAY;
let session;
let company;
let enrollmentSeq = 0;

const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const targetFor = (prog) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
});

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      location: 'Pune',
      dates: currentDates(),
      targets: [targetFor(progAX), targetFor(progBX), targetFor(progAY)],
      ...overrides,
    })
  );

const createStudentUser = (prog = progAX) =>
  createUser({ role: 'student', departmentId: prog.departmentId, categoryId: prog.categoryId });

// An application built with the model, so any status and review can be set up directly.
const makeApplication = async ({ student, drive, prog = progAX, status = 'Applied', held = false, snapshot = {}, ...rest }) => {
  const owner = student || (await createStudentUser(prog));
  enrollmentSeq += 1;
  return Application.create(
    buildApplication({
      studentId: owner._id,
      driveId: drive._id,
      targetIndex: 0,
      status,
      statusHistory: [{ status: 'Applied', by: owner._id, at: new Date('2026-11-01T05:00:00Z'), note: 'Applied' }],
      eligibilityResult: held
        ? { status: 'RequiresReview', reasons: ['The profile has not been verified yet'] }
        : { status: 'Eligible', reasons: [] },
      review: { status: held ? 'Pending' : 'NotRequired' },
      profileSnapshot: {
        name: owner.name,
        email: owner.email,
        enrollmentNo: `ENR${String(enrollmentSeq).padStart(4, '0')}`,
        programmeId: prog._id,
        departmentId: prog.departmentId,
        categoryId: prog.categoryId,
        batch: 2027,
        completedSemesters: 2,
        cgpa: 8.2,
        tenthPercent: 90,
        twelfthPercent: 85,
        activeBacklogs: 0,
        clearedBacklogs: 0,
        skills: ['Java'],
        projects: [{ title: 'Secret project', description: 'Hidden', link: 'https://example.com/p' }],
        links: ['https://github.com/hidden'],
        verified: !held,
        declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
        capturedAt: new Date('2026-11-01T05:00:00Z'),
        ...snapshot,
      },
      appliedAt: new Date('2026-11-01T05:00:00Z'),
      ...rest,
    })
  );
};

const createPo = (dept, cat) =>
  createUser({ role: 'po', departmentId: dept._id, ...(cat ? { categoryId: cat._id } : {}) });

const assign = (user, drive, scope, overrides = {}) =>
  CoordinatorAssignment.create(
    buildCoordinatorAssignment({
      userId: user._id,
      driveId: drive._id,
      assignedBy: admin._id,
      ...(scope === undefined ? {} : { scope }),
      ...overrides,
    })
  );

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
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [catX, catY] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progAX, progBX, progAY] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catY._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
});

describe('POST /api/applications/:id/withdraw (APP-5, D121, T-A4)', () => {
  it.each([
    ['Applied', 'Open'],
    ['Shortlisted', 'Closed'],
    ['InRound', 'Closed'],
  ])('the owner withdraws a %s application with one history entry, one audit entry and no other change', async (status, driveStatus) => {
    const drive = await createDrive({ status: driveStatus });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status });
    const before = await Application.findById(application._id).lean();

    const res = await withdrawFrom(student, application._id, { note: 'Accepted another offer' });
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({ id: String(application._id), status: 'Withdrawn' });
    expect(res.body.data.application).not.toHaveProperty('profileSnapshot');

    const after = await Application.findById(application._id).lean();
    expect(after.status).toBe('Withdrawn');
    expect(after.statusHistory).toHaveLength(before.statusHistory.length + 1);
    expect(plain(after.statusHistory.slice(0, -1))).toEqual(plain(before.statusHistory));
    const entry = after.statusHistory.at(-1);
    expect(entry).toMatchObject({ status: 'Withdrawn', note: 'Accepted another offer' });
    expect(String(entry.by)).toBe(String(student._id));
    expect(plain(after.review)).toEqual(plain(before.review));
    expect(plain(withoutChangeFields(after))).toEqual(plain(withoutChangeFields(before)));

    const entries = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      entityType: 'Application',
      before: { status },
      after: { status: 'Withdrawn' },
      reason: 'Accepted another offer',
    });
    expect(String(entries[0].actorId)).toBe(String(student._id));
    expect(String(entries[0].driveId)).toBe(String(drive._id));
  });

  it('works without a note', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(200);
    const entry = (await Application.findById(application._id).lean()).statusHistory.at(-1);
    expect(entry.status).toBe('Withdrawn');
    expect(entry.note).toBeUndefined();
  });

  it("another student's application gives 403 and nothing changes", async () => {
    const drive = await createDrive();
    const application = await makeApplication({ drive });
    const intruder = await createStudentUser();

    const res = await withdrawFrom(intruder, application._id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(res.body.data).toBeUndefined();
    expect((await Application.findById(application._id).lean()).status).toBe('Applied');
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED)).toHaveLength(0);
  });

  it.each(['Selected', 'Rejected', 'Withdrawn', 'NoShow'])('a %s application gives 409', async (status) => {
    const drive = await createDrive({ status: 'Closed' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect((await Application.findById(application._id).lean()).status).toBe(status);
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED)).toHaveLength(0);
  });

  it('an InProgress drive allows withdrawal (D169)', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('Withdrawn');
    expect((await Application.findById(application._id).lean()).status).toBe('Withdrawn');
  });

  it('a Completed drive gives 409 and nothing changes', async () => {
    const drive = await createDrive({ status: 'Completed' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });
    const before = await Application.findById(application._id).lean();

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(
      'The drive is completed, so this application can no longer be withdrawn'
    );
    expect(plain(await Application.findById(application._id).lean())).toEqual(plain(before));
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED)).toHaveLength(0);
  });

  it.each(STAFF_ROLES)('%s gets 403 (T-A3)', async (role) => {
    const drive = await createDrive();
    const application = await makeApplication({ drive });
    const res = await withdrawFrom(await createUser({ role }), application._id);
    expect(res.status).toBe(403);
    expect((await Application.findById(application._id).lean()).status).toBe('Applied');
  });

  it('a status sent in the body is refused (T-A3, strict body)', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive });

    const res = await withdrawFrom(student, application._id, { status: 'Selected' });
    expect(res.status).toBe(400);
    expect((await Application.findById(application._id).lean()).status).toBe('Applied');
  });

  it('a note over 500 characters gives 400', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive });
    expect((await withdrawFrom(student, application._id, { note: 'x'.repeat(501) })).status).toBe(400);
    expect((await withdrawFrom(student, application._id, { note: 'x'.repeat(500) })).status).toBe(200);
  });

  it('an unknown id gives 404, a bad id 400 and no token 401', async () => {
    const student = await createStudentUser();
    const res = await withdrawFrom(student, oid());
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect((await withdrawFrom(student, 'not-an-id')).status).toBe(400);
    expect((await request(app).post(`/api/applications/${oid()}/withdraw`)).status).toBe(401);
  });

  it('two simultaneous withdrawals give one 200 and one 409', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive });

    const results = await Promise.all([withdrawFrom(student, application._id), withdrawFrom(student, application._id)]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const stored = await Application.findById(application._id).lean();
    expect(stored.statusHistory.filter((entry) => entry.status === 'Withdrawn')).toHaveLength(1);
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED)).toHaveLength(1);
  });

  it('a held application can be withdrawn and keeps review Pending', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, held: true });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({ status: 'Withdrawn', review: { status: 'Pending' } });
    expect((await Application.findById(application._id).lean()).review.status).toBe('Pending');
  });
});

describe('POST /api/applications/:id/review (APP-16, D122, A.1.1)', () => {
  let drive;
  let po;

  beforeEach(async () => {
    drive = await createDrive();
    po = await createPo(deptA, catX);
  });

  const reviewAudits = (filter = {}) => audits(AUDIT_ACTIONS.ELIGIBILITY_REVIEWED, filter);

  it('approve keeps Applied, records the decision and writes ELIGIBILITY_REVIEWED', async () => {
    const application = await makeApplication({ drive, held: true });

    const res = await review(po, application._id, { decision: 'approve', reason: 'Documents checked in person' });
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({
      id: String(application._id),
      status: 'Applied',
      review: { status: 'Approved', decidedBy: String(po._id), reason: 'Documents checked in person' },
    });
    expect(res.body.data.application).not.toHaveProperty('profileSnapshot');

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('Applied');
    expect(stored.review).toMatchObject({ status: 'Approved', reason: 'Documents checked in person' });
    expect(String(stored.review.decidedBy)).toBe(String(po._id));
    expect(stored.review.decidedAt).toBeInstanceOf(Date);
    expect(stored.statusHistory).toHaveLength(1);

    const entries = await reviewAudits({ entityId: application._id });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      entityType: 'Application',
      before: { status: 'Applied', review: { status: 'Pending' } },
      after: { status: 'Applied', review: { status: 'Approved', reason: 'Documents checked in person' } },
      reason: 'Documents checked in person',
    });
    expect(String(entries[0].actorId)).toBe(String(po._id));
    expect(String(entries[0].driveId)).toBe(String(drive._id));
  });

  it('reject sets Rejected on the review and the status, with a history entry', async () => {
    const application = await makeApplication({ drive, held: true });

    const res = await review(po, application._id, { decision: 'reject', reason: 'Marksheet does not match' });
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({ status: 'Rejected', review: { status: 'Rejected' } });

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('Rejected');
    expect(stored.review.status).toBe('Rejected');
    expect(stored.statusHistory).toHaveLength(2);
    expect(stored.statusHistory[1]).toMatchObject({ status: 'Rejected', note: 'Marksheet does not match' });
    expect(String(stored.statusHistory[1].by)).toBe(String(po._id));

    const [entry] = await reviewAudits({ entityId: application._id });
    expect(entry).toMatchObject({
      before: { status: 'Applied', review: { status: 'Pending' } },
      after: { status: 'Rejected', review: { status: 'Rejected' } },
      reason: 'Marksheet does not match',
    });
  });

  it.each([
    ['a reason shorter than 5 characters', { decision: 'approve', reason: 'ok' }],
    ['a reason longer than 500 characters', { decision: 'approve', reason: 'x'.repeat(501) }],
    ['a missing reason', { decision: 'approve' }],
    ['an unknown decision', { decision: 'maybe', reason: 'Some reason' }],
    ['an extra field', { decision: 'approve', reason: 'Some reason', status: 'Selected' }],
  ])('%s gives 400', async (_label, body) => {
    const application = await makeApplication({ drive, held: true });
    const res = await review(po, application._id, body);
    expect(res.status).toBe(400);
    expect((await Application.findById(application._id).lean()).review.status).toBe('Pending');
  });

  it.each(['NotRequired', 'Approved', 'Rejected'])('a %s review gives 409', async (reviewStatus) => {
    const application = await makeApplication({ drive, review: { status: reviewStatus } });
    const res = await review(po, application._id, { decision: 'approve', reason: 'Looks fine to me' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(await reviewAudits()).toHaveLength(0);
  });

  it('rejecting a held application that was withdrawn gives 409 (Withdrawn is final)', async () => {
    const application = await makeApplication({ drive, held: true, status: 'Withdrawn' });
    const res = await review(po, application._id, { decision: 'reject', reason: 'Marksheet does not match' });
    expect(res.status).toBe(409);
    expect((await Application.findById(application._id).lean()).status).toBe('Withdrawn');
  });

  it.each(['approve', 'reject'])(
    '%s on a held application withdrawn by the student gives 409 and changes nothing (D124)',
    async (decision) => {
      const student = await createStudentUser();
      const application = await makeApplication({ student, drive, held: true });
      expect((await withdrawFrom(student, application._id)).status).toBe(200);
      const before = await Application.findById(application._id).lean();

      for (const user of [po, admin]) {
        const res = await review(user, application._id, { decision, reason: 'Documents checked in person' });
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('CONFLICT');
        expect(res.body.message).toBe('This application is not waiting for a review');
        expect(res.body.data).toBeUndefined();
      }

      const after = await Application.findById(application._id).lean();
      expect(plain(after)).toEqual(plain(before));
      expect(after.status).toBe('Withdrawn');
      expect(after.review.status).toBe('Pending');
      expect(await reviewAudits()).toHaveLength(0);
    }
  );

  it('an out-of-scope PO still gets 403, not 409, for a withdrawn held application', async () => {
    const application = await makeApplication({ drive, held: true, status: 'Withdrawn' });
    const res = await review(await createPo(deptB, catX), application._id, {
      decision: 'approve',
      reason: 'Documents checked',
    });
    expect(res.status).toBe(403);
  });

  it('two simultaneous decisions give one 200 and one 409', async () => {
    const application = await makeApplication({ drive, held: true });

    const results = await Promise.all([
      review(po, application._id, { decision: 'approve', reason: 'Documents checked' }),
      review(admin, application._id, { decision: 'reject', reason: 'Marksheet does not match' }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await reviewAudits()).toHaveLength(1);
    const stored = await Application.findById(application._id).lean();
    expect(['Approved', 'Rejected']).toContain(stored.review.status);
    expect(stored.statusHistory.length).toBeLessThanOrEqual(2);
  });

  it('a PO of another department or another category gets 403 and nothing changes', async () => {
    const application = await makeApplication({ drive, held: true });
    const otherDepartment = await createPo(deptB, catX);
    const otherCategory = await createPo(deptA, catY);

    for (const user of [otherDepartment, otherCategory]) {
      const res = await review(user, application._id, { decision: 'approve', reason: 'Documents checked' });
      expect(res.status).toBe(403);
      expect(res.body.data).toBeUndefined();
    }
    expect((await Application.findById(application._id).lean()).review.status).toBe('Pending');
    expect(await reviewAudits()).toHaveLength(0);
  });

  it('a PO without a category decides for their department; the admin decides anywhere', async () => {
    const departmentPo = await createPo(deptA);
    const inDepartment = await makeApplication({ drive, prog: progAY, held: true });
    const elsewhere = await makeApplication({ drive, prog: progBX, held: true });

    expect((await review(departmentPo, inDepartment._id, { decision: 'approve', reason: 'Documents checked' })).status).toBe(200);
    expect((await review(departmentPo, elsewhere._id, { decision: 'approve', reason: 'Documents checked' })).status).toBe(403);
    expect((await review(admin, elsewhere._id, { decision: 'approve', reason: 'Documents checked' })).status).toBe(200);
  });

  it('nobody decides on their own record (rule 7)', async () => {
    const application = await makeApplication({ drive, student: po, held: true });
    const res = await review(po, application._id, { decision: 'approve', reason: 'Documents checked' });
    expect(res.status).toBe(403);
    expect((await Application.findById(application._id).lean()).review.status).toBe('Pending');
  });

  it.each(['coordinator', 'student', 'volunteer', 'training'])('%s gets 403', async (role) => {
    const application = await makeApplication({ drive, held: true });
    const res = await review(await createUser({ role }), application._id, {
      decision: 'approve',
      reason: 'Documents checked',
    });
    expect(res.status).toBe(403);
    expect((await Application.findById(application._id).lean()).review.status).toBe('Pending');
  });

  it('an unknown id gives 404 and a bad id 400', async () => {
    const res = await review(admin, oid(), { decision: 'approve', reason: 'Documents checked' });
    expect(res.status).toBe(404);
    expect((await review(admin, 'nope', { decision: 'approve', reason: 'Documents checked' })).status).toBe(400);
  });

  it('a company criteria failure never becomes a held application (ENG-4)', async () => {
    const student = await createStudentUser();
    await StudentProfile.create(
      buildStudentProfile({
        userId: student._id,
        programmeId: progAX._id,
        departmentId: progAX.departmentId,
        categoryId: progAX.categoryId,
        batch: 2027,
        completedSemesters: 2,
        cgpa: 6,
        verified: false,
        declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      })
    );
    const res = await request(app).post(`/api/drives/${drive._id}/apply`).set(authHeader(student));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('NOT_ELIGIBLE');
    expect(await Application.countDocuments()).toBe(0);
    expect((await listReviews(admin)).body.data).toEqual([]);
  });
});

describe('GET /api/applications/reviews (D122)', () => {
  const seed = async () => {
    const drive = await createDrive();
    const otherCompany = await Company.create(buildCompany({ name: 'Wipro' }));
    const otherDrive = await createDrive({ companyId: otherCompany._id, roleTitle: 'Analyst' });
    const at = (iso) => new Date(iso);
    const heldAX = await makeApplication({ drive, held: true, appliedAt: at('2026-11-05T05:00:00Z') });
    const heldBX = await makeApplication({ drive: otherDrive, prog: progBX, held: true, appliedAt: at('2026-11-07T05:00:00Z') });
    const heldAY = await makeApplication({ drive, prog: progAY, held: true, appliedAt: at('2026-11-06T05:00:00Z') });
    const notHeld = await makeApplication({ drive: otherDrive, appliedAt: at('2026-11-08T05:00:00Z') });
    const decided = await makeApplication({
      drive,
      held: true,
      review: { status: 'Approved', decidedBy: admin._id, reason: 'Fine', decidedAt: new Date() },
    });
    return { drive, otherDrive, heldAX, heldBX, heldAY, notHeld, decided };
  };

  it('the admin sees every pending review, newest first, with the snapshot summary and the drive', async () => {
    const { heldAX, heldBX, heldAY, otherDrive } = await seed();

    const res = await listReviews(admin);
    expect(res.status).toBe(200);
    expect(res.body.data.map((item) => item.id)).toEqual([String(heldBX._id), String(heldAY._id), String(heldAX._id)]);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });

    const [top] = res.body.data;
    expect(Object.keys(top).sort()).toEqual([...LIST_KEYS, 'drive'].sort());
    expect(Object.keys(top.snapshot).sort()).toEqual(SNAPSHOT_KEYS);
    expect(top).toMatchObject({
      status: 'Applied',
      review: { status: 'Pending' },
      eligibilityResult: { status: 'RequiresReview', reasons: ['The profile has not been verified yet'] },
      snapshot: { verified: false, programmeId: String(progBX._id), batch: 2027, cgpa: 8.2 },
      drive: { id: String(otherDrive._id), companyName: 'Wipro', roleTitle: 'Analyst' },
      appliedAt: '2026-11-07T05:00:00.000Z',
    });
    const text = JSON.stringify(res.body);
    for (const hidden of ['Secret project', 'github.com/hidden', 'passwordHash', 'declaration', 'skills']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('a PO sees only their department and category', async () => {
    const { heldAX, heldAY } = await seed();

    const narrow = await listReviews(await createPo(deptA, catX));
    expect(narrow.status).toBe(200);
    expect(narrow.body.data.map((item) => item.id)).toEqual([String(heldAX._id)]);
    expect(narrow.body.meta.total).toBe(1);

    const wide = await listReviews(await createPo(deptA));
    expect(wide.body.data.map((item) => item.id)).toEqual([String(heldAY._id), String(heldAX._id)]);
  });

  it('a PO without a department sees nothing', async () => {
    await seed();
    const res = await listReviews(await createUser({ role: 'po' }));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('paginates', async () => {
    const { heldAY } = await seed();
    const res = await listReviews(admin, { page: 2, limit: 1 });
    expect(res.body.data.map((item) => item.id)).toEqual([String(heldAY._id)]);
    expect(res.body.meta).toEqual({ page: 2, limit: 1, total: 3 });
  });

  it('loads the drives of the page with one query', async () => {
    await seed();
    const driveSpy = jest.spyOn(Drive, 'find');
    try {
      const res = await listReviews(admin);
      expect(res.body.data).toHaveLength(3);
      expect(driveSpy).toHaveBeenCalledTimes(1);
    } finally {
      driveSpy.mockRestore();
    }
  });

  it('a held application that was withdrawn leaves the queue and the count, and keeps review Pending (D124)', async () => {
    const { drive, heldBX, heldAY, heldAX } = await seed();
    const student = await createStudentUser();
    const withdrawn = await makeApplication({ student, drive, held: true, appliedAt: new Date('2026-11-09T05:00:00Z') });

    const beforeWithdraw = await listReviews(admin);
    expect(beforeWithdraw.body.data.map((item) => item.id)).toContain(String(withdrawn._id));
    expect(beforeWithdraw.body.meta.total).toBe(4);

    expect((await withdrawFrom(student, withdrawn._id)).status).toBe(200);
    expect((await Application.findById(withdrawn._id).lean()).review.status).toBe('Pending');

    const res = await listReviews(admin);
    expect(res.status).toBe(200);
    expect(res.body.data.map((item) => item.id)).toEqual([String(heldBX._id), String(heldAY._id), String(heldAX._id)]);
    expect(res.body.meta.total).toBe(3);

    const scoped = await listReviews(await createPo(deptA, catX));
    expect(scoped.body.data.map((item) => item.id)).toEqual([String(heldAX._id)]);
    expect(scoped.body.meta.total).toBe(1);
  });

  it.each(['coordinator', 'volunteer', 'training', 'student'])('%s gets 403', async (role) => {
    await seed();
    const res = await listReviews(await createUser({ role }));
    expect(res.status).toBe(403);
    expect(res.body.data).toBeUndefined();
  });
});

describe('GET /api/drives/:id/applicants (D123, D87)', () => {
  let drive;
  let appAX;
  let appBX;
  let appAY;

  beforeEach(async () => {
    drive = await createDrive({ status: 'Closed' });
    appAX = await makeApplication({ drive, prog: progAX, snapshot: { enrollmentNo: 'ENR-C' } });
    appBX = await makeApplication({ drive, prog: progBX, held: true, snapshot: { enrollmentNo: 'ENR-A' } });
    appAY = await makeApplication({ drive, prog: progAY, status: 'Withdrawn', snapshot: { enrollmentNo: 'ENR-B' } });
    const otherDrive = await createDrive();
    await makeApplication({ drive: otherDrive, prog: progAX });
  });

  const ids = (res) => res.body.data.map((item) => item.id);

  it('the admin sees every applicant of the drive sorted by enrollment number', async () => {
    const res = await listApplicants(admin, drive._id);
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([String(appBX._id), String(appAY._id), String(appAX._id)]);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });

    const [first] = res.body.data;
    expect(Object.keys(first).sort()).toEqual(LIST_KEYS);
    expect(Object.keys(first.snapshot).sort()).toEqual(SNAPSHOT_KEYS);
    expect(first).toMatchObject({
      driveId: String(drive._id),
      targetIndex: 0,
      status: 'Applied',
      review: { status: 'Pending' },
      eligibilityResult: { status: 'RequiresReview' },
      snapshot: { enrollmentNo: 'ENR-A', verified: false },
    });
  });

  it('never returns the full snapshot or a password hash', async () => {
    const res = await listApplicants(admin, drive._id);
    const text = JSON.stringify(res.body);
    for (const hidden of ['Secret project', 'github.com/hidden', 'passwordHash', 'declaration', 'skills', 'projects', 'links']) {
      expect(text).not.toContain(hidden);
    }
  });

  it('a PO sees only applications whose snapshot matches their department and category', async () => {
    const res = await listApplicants(await createPo(deptA, catX), drive._id);
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([String(appAX._id)]);
    expect(res.body.meta.total).toBe(1);

    const departmentWide = await listApplicants(await createPo(deptA), drive._id);
    expect(ids(departmentWide)).toEqual([String(appAY._id), String(appAX._id)]);
  });

  it('a PO whose scope has no target on the drive gets 403; a missing drive gives 404 to admin and PO', async () => {
    const deptC = await Department.create(buildDepartment());
    const outsider = await createPo(deptC);
    const res = await listApplicants(outsider, drive._id);
    expect(res.status).toBe(403);
    expect(res.body.data).toBeUndefined();

    expect((await listApplicants(admin, oid())).status).toBe(404);
    expect((await listApplicants(await createPo(deptA, catX), oid())).status).toBe(404);
  });

  it('a coordinator sees the applicants covered by their assignment scope', async () => {
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, drive, { departmentId: deptA._id });
    const res = await listApplicants(coordinator, drive._id);
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([String(appAY._id), String(appAX._id)]);

    const programmeOnly = await createUser({ role: 'coordinator' });
    await assign(programmeOnly, drive, { programmeIds: [progBX._id] });
    expect(ids(await listApplicants(programmeOnly, drive._id))).toEqual([String(appBX._id)]);
  });

  it("uses only the assignment on this drive, not the coordinator's other assignments", async () => {
    const coordinator = await createUser({ role: 'coordinator' });
    const otherDrive = await createDrive();
    await assign(coordinator, drive, { programmeIds: [progBX._id] });
    await assign(coordinator, otherDrive, { departmentId: deptA._id });
    expect(ids(await listApplicants(coordinator, drive._id))).toEqual([String(appBX._id)]);
  });

  it('a coordinator whose assignment has no scope or an empty scope sees none (fail closed)', async () => {
    const noScope = await createUser({ role: 'coordinator' });
    await assign(noScope, drive);
    const emptyScope = await createUser({ role: 'coordinator' });
    await assign(emptyScope, drive, { programmeIds: [] });

    for (const user of [noScope, emptyScope]) {
      const res = await listApplicants(user, drive._id);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    }
  });

  it('a coordinator without an active assignment on the drive gets 403, also for a missing drive', async () => {
    const unassigned = await createUser({ role: 'coordinator' });
    const inactive = await createUser({ role: 'coordinator' });
    await assign(inactive, drive, { departmentId: deptA._id }, { active: false });

    for (const user of [unassigned, inactive]) {
      const res = await listApplicants(user, drive._id);
      expect(res.status).toBe(403);
      expect(res.body.data).toBeUndefined();
    }
    expect((await listApplicants(unassigned, oid())).status).toBe(403);
  });

  it('volunteer, training and student get 403, even with an assignment', async () => {
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer, drive, { departmentId: deptA._id }, { functions: ['movement_attendance'] });
    for (const user of [volunteer, await createUser({ role: 'training' }), await createStudentUser()]) {
      const res = await listApplicants(user, drive._id);
      expect(res.status).toBe(403);
      expect(res.body.data).toBeUndefined();
    }
  });

  it('filters by status, review and verified', async () => {
    expect(ids(await listApplicants(admin, drive._id, { status: 'Withdrawn' }))).toEqual([String(appAY._id)]);
    expect(ids(await listApplicants(admin, drive._id, { review: 'pending' }))).toEqual([String(appBX._id)]);
    expect(ids(await listApplicants(admin, drive._id, { review: 'notRequired' }))).toEqual([
      String(appAY._id),
      String(appAX._id),
    ]);
    expect(ids(await listApplicants(admin, drive._id, { review: 'approved' }))).toEqual([]);
    expect(ids(await listApplicants(admin, drive._id, { verified: 'false' }))).toEqual([String(appBX._id)]);
    expect(ids(await listApplicants(admin, drive._id, { verified: 'true', status: 'Applied' }))).toEqual([
      String(appAX._id),
    ]);
  });

  it('bad filter values give 400', async () => {
    for (const query of [{ status: 'Eligible' }, { review: 'Pending' }, { verified: 'yes' }, { limit: 101 }]) {
      expect((await listApplicants(admin, drive._id, query)).status).toBe(400);
    }
    expect((await listApplicants(admin, 'not-an-id')).status).toBe(400);
  });

  it('paginates with meta', async () => {
    const res = await listApplicants(admin, drive._id, { page: 2, limit: 2 });
    expect(ids(res)).toEqual([String(appAX._id)]);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
  });

  it('an out-of-scope caller never receives an applicant in the body', async () => {
    const outsiders = [await createPo(deptB, catY)];
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, drive, { categoryId: catY._id, departmentId: deptB._id });
    outsiders.push(coordinator);

    for (const user of outsiders) {
      const res = await listApplicants(user, drive._id);
      const text = JSON.stringify(res.body);
      for (const application of [appAX, appBX, appAY]) {
        expect(text).not.toContain(String(application._id));
        expect(text).not.toContain(application.profileSnapshot.email);
        expect(text).not.toContain(application.profileSnapshot.enrollmentNo);
      }
    }
  });

  it('no token gives 401', async () => {
    expect((await request(app).get(`/api/drives/${drive._id}/applicants`)).status).toBe(401);
  });
});
