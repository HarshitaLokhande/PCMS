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
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { APPLICATION_TRANSITIONS } = require('../src/utils/transitions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const notificationService = require('../src/services/notificationService');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildApplication,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const RESULT_TARGETS = ['Shortlisted', 'InRound', 'Rejected'];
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

const changeStatus = (actor, id, body) =>
  request(app).patch(`/api/applications/${id}/status`).set(authHeader(actor)).send(body);
const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();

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
      status: 'Closed',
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

const makeApplication = async ({
  student,
  drive,
  prog = progAX,
  status = 'Applied',
  held = false,
  snapshot = {},
  ...rest
}) => {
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
      functions: ['results_status'],
      ...(scope === undefined ? {} : { scope }),
      ...overrides,
    })
  );

const driveStatusFor = (from, to) => {
  if (to === 'InRound') return 'InProgress';
  if (to === 'Shortlisted') return from === 'Applied' ? 'Closed' : 'InProgress';
  return 'InProgress';
};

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
    AuditLog.init(),
    Notification.init(),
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

describe('PATCH /api/applications/:id/status (APP-3, APP-4, APP-6, D135–D138, T-A1/T-A2/T-A3/T-D6)', () => {
  const allowedMoves = [];
  for (const [from, allowed] of Object.entries(APPLICATION_TRANSITIONS)) {
    for (const to of RESULT_TARGETS) {
      if (allowed.includes(to)) allowedMoves.push([from, to]);
    }
  }

  it.each(allowedMoves)(
    'allowed move %s → %s returns 200 with history and audit (T-A1)',
    async (from, to) => {
      const drive = await createDrive({ status: driveStatusFor(from, to) });
      const application = await makeApplication({ drive, status: from });
      const beforeLen = application.statusHistory.length;

      const res = await changeStatus(admin, application._id, { status: to, note: 'Round one recorded' });
      expect(res.status).toBe(200);
      expect(Object.keys(res.body.data.application).sort()).toEqual(LIST_KEYS);
      expect(res.body.data.application).toMatchObject({
        id: String(application._id),
        status: to,
        studentId: String(application.studentId),
      });
      expect(res.body.data.application).not.toHaveProperty('profileSnapshot');

      const stored = await Application.findById(application._id).lean();
      expect(stored.status).toBe(to);
      expect(stored.statusHistory).toHaveLength(beforeLen + 1);
      expect(stored.statusHistory.at(-1)).toMatchObject({
        status: to,
        note: 'Round one recorded',
      });
      expect(String(stored.statusHistory.at(-1).by)).toBe(String(admin._id));

      const entries = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id });
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        entityType: 'Application',
        before: { status: from },
        after: { status: to },
        reason: 'Round one recorded',
      });
      expect(String(entries[0].actorId)).toBe(String(admin._id));
      expect(String(entries[0].driveId)).toBe(String(drive._id));
    }
  );

  const disallowedMoves = [];
  for (const [from, allowed] of Object.entries(APPLICATION_TRANSITIONS)) {
    for (const to of RESULT_TARGETS) {
      if (!allowed.includes(to)) disallowedMoves.push([from, to]);
    }
  }

  it.each(disallowedMoves)('disallowed move %s → %s returns 409 (T-A2)', async (from, to) => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: from });

    const res = await changeStatus(admin, application._id, { status: to });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect((await Application.findById(application._id).lean()).status).toBe(from);
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id })).toHaveLength(0);
  });

  it.each(['Selected', 'Rejected', 'Withdrawn', 'NoShow'])(
    'terminal status %s returns 409 for all three targets (T-A2)',
    async (from) => {
      const drive = await createDrive({ status: 'InProgress' });
      const application = await makeApplication({ drive, status: from });
      for (const to of RESULT_TARGETS) {
        const res = await changeStatus(admin, application._id, { status: to });
        expect(res.status).toBe(409);
      }
      expect((await Application.findById(application._id).lean()).status).toBe(from);
    }
  );

  it('student, volunteer and training get 403, including Shortlisted or Selected (T-A3)', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive });
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer, drive, { departmentId: deptA._id }, { functions: ['movement_attendance'] });
    const training = await createUser({ role: 'training' });

    for (const [actor, body] of [
      [student, { status: 'Shortlisted' }],
      [student, { status: 'Selected' }],
      [volunteer, { status: 'Shortlisted' }],
      [training, { status: 'Rejected' }],
    ]) {
      const res = await changeStatus(actor, application._id, body);
      expect(res.status).toBe(403);
    }
    expect((await Application.findById(application._id).lean()).status).toBe('Applied');
  });

  it.each(['Selected', 'NoShow', 'Withdrawn'])(
    'status %s in the body returns 400 for staff',
    async (status) => {
      const drive = await createDrive({ status: 'InProgress' });
      const application = await makeApplication({ drive, status: 'Applied' });
      const res = await changeStatus(admin, application._id, { status });
      expect(res.status).toBe(400);
      expect((await Application.findById(application._id).lean()).status).toBe('Applied');
    }
  );

  it('admin 200; PO in scope 200; PO of another department 403; PO with a different category 403', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const forAdmin = await makeApplication({ drive, prog: progAX });
    expect((await changeStatus(admin, forAdmin._id, { status: 'Shortlisted' })).status).toBe(200);

    const po = await createPo(deptA, catX);
    const forPo = await makeApplication({ drive, prog: progAX });
    expect((await changeStatus(po, forPo._id, { status: 'Rejected' })).status).toBe(200);

    // PO of deptB must not change a deptA snapshot.
    const forOtherDept = await makeApplication({ drive, prog: progAX });
    expect((await changeStatus(await createPo(deptB, catX), forOtherDept._id, { status: 'Rejected' })).status).toBe(
      403
    );
    // PO with catX must not change a catY snapshot in the same department.
    const forOtherCat = await makeApplication({ drive, prog: progAY });
    expect((await changeStatus(await createPo(deptA, catX), forOtherCat._id, { status: 'Rejected' })).status).toBe(
      403
    );
  });

  it('coordinator with results_status and covering scope 200; without function, no scope, or unassigned 403', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive, prog: progAX });

    const okCoord = await createUser({ role: 'coordinator' });
    await assign(okCoord, drive, { departmentId: deptA._id, categoryId: catX._id });
    expect((await changeStatus(okCoord, application._id, { status: 'Shortlisted' })).status).toBe(200);

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(wrongFn, drive, { departmentId: deptA._id }, { functions: ['registration_verification'] });
    const appWrongFn = await makeApplication({ drive, prog: progAX });
    expect((await changeStatus(wrongFn, appWrongFn._id, { status: 'Shortlisted' })).status).toBe(403);

    const noScope = await createUser({ role: 'coordinator' });
    await assign(noScope, drive);
    const appNoScope = await makeApplication({ drive, prog: progAX });
    expect((await changeStatus(noScope, appNoScope._id, { status: 'Shortlisted' })).status).toBe(403);

    const emptyScope = await createUser({ role: 'coordinator' });
    await assign(emptyScope, drive, { programmeIds: [] });
    const appEmpty = await makeApplication({ drive, prog: progAX });
    expect((await changeStatus(emptyScope, appEmpty._id, { status: 'Shortlisted' })).status).toBe(403);

    const unassigned = await createUser({ role: 'coordinator' });
    const existing = await makeApplication({ drive, prog: progAX });
    const missingId = oid();
    const existingRes = await changeStatus(unassigned, existing._id, { status: 'Shortlisted' });
    const missingRes = await changeStatus(unassigned, missingId, { status: 'Shortlisted' });
    expect(existingRes.status).toBe(403);
    expect(missingRes.status).toBe(403);
    expect(existingRes.body.code).toBe(missingRes.body.code);
  });

  it('self-mutation: application.studentId equal to the caller gives 403', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const po = await createPo(deptA, catX);
    const application = await makeApplication({ student: po, drive, prog: progAX });
    const res = await changeStatus(po, application._id, { status: 'Shortlisted' });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/own record/i);
    expect((await Application.findById(application._id).lean()).status).toBe('Applied');
  });

  it('held application (review Pending) gives 409', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive, held: true });
    const res = await changeStatus(admin, application._id, { status: 'Shortlisted' });
    expect(res.status).toBe(409);
    expect((await Application.findById(application._id).lean()).status).toBe('Applied');
  });

  it('Shortlisted on Open gives 409; InRound on Closed gives 409; any change on Completed gives 409', async () => {
    const openDrive = await createDrive({ status: 'Open' });
    const openApp = await makeApplication({ drive: openDrive });
    expect((await changeStatus(admin, openApp._id, { status: 'Shortlisted' })).status).toBe(409);

    const closedDrive = await createDrive({ status: 'Closed' });
    const shortlisted = await makeApplication({ drive: closedDrive, status: 'Shortlisted' });
    expect((await changeStatus(admin, shortlisted._id, { status: 'InRound' })).status).toBe(409);

    const completed = await createDrive({ status: 'Completed' });
    const completedApp = await makeApplication({ drive: completed, status: 'Applied' });
    for (const to of RESULT_TARGETS) {
      expect((await changeStatus(admin, completedApp._id, { status: to })).status).toBe(409);
    }
  });

  it('Open drive whose deadline has passed: Shortlisted closes first then moves to InProgress', async () => {
    const now = Date.now();
    const drive = await createDrive({
      status: 'Open',
      dates: {
        registrationOpensAt: new Date(now - 3 * DAY),
        registrationClosesAt: new Date(now - HOUR),
        driveDate: new Date(now + 2 * DAY),
      },
    });
    const application = await makeApplication({ drive });

    const res = await changeStatus(admin, application._id, { status: 'Shortlisted' });
    expect(res.status).toBe(200);

    const storedDrive = await Drive.findById(drive._id).lean();
    expect(storedDrive.status).toBe('InProgress');

    const autoClose = await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, { entityId: drive._id });
    expect(autoClose).toHaveLength(1);
    const started = await audits(AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, { entityId: drive._id });
    expect(started).toHaveLength(1);
  });

  it('first shortlist on Closed drive makes InProgress with one DRIVE_PROCESS_STARTED; second writes none (T-D6)', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const first = await makeApplication({ drive });
    const second = await makeApplication({ drive });

    expect((await changeStatus(admin, first._id, { status: 'Shortlisted' })).status).toBe(200);
    expect((await Drive.findById(drive._id).lean()).status).toBe('InProgress');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, { entityId: drive._id })).toHaveLength(1);

    expect((await changeStatus(admin, second._id, { status: 'Shortlisted' })).status).toBe(200);
    expect((await Drive.findById(drive._id).lean()).status).toBe('InProgress');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, { entityId: drive._id })).toHaveLength(1);
  });

  it('two simultaneous requests with different target statuses: exactly one 200 and one 409', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive });

    const results = await Promise.all([
      changeStatus(admin, application._id, { status: 'Shortlisted' }),
      changeStatus(admin, application._id, { status: 'Rejected' }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    const stored = await Application.findById(application._id).lean();
    expect(['Shortlisted', 'Rejected']).toContain(stored.status);
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id })).toHaveLength(1);
  });

  it('strict body: unknown field 400; role, studentId or review in the body changes nothing', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive });

    expect((await changeStatus(admin, application._id, { status: 'Shortlisted', extra: true })).status).toBe(400);

    for (const body of [
      { status: 'Shortlisted', role: 'admin' },
      { status: 'Shortlisted', studentId: String(admin._id) },
      { status: 'Shortlisted', review: { status: 'Approved' } },
    ]) {
      const res = await changeStatus(admin, application._id, body);
      expect(res.status).toBe(400);
      expect((await Application.findById(application._id).lean()).status).toBe('Applied');
      expect((await Application.findById(application._id).lean()).review.status).toBe('NotRequired');
    }
  });

  it('notification for Shortlisted and Rejected; none for InRound; notification failure still 200', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentUser();
    const shortlistedApp = await makeApplication({ student, drive, status: 'Applied' });

    expect((await changeStatus(admin, shortlistedApp._id, { status: 'Shortlisted' })).status).toBe(200);
    const shortlistNotes = await notificationsOf(student, { type: 'shortlist' });
    expect(shortlistNotes).toHaveLength(1);
    expect(shortlistNotes[0].message).toContain('Infosys');
    expect(shortlistNotes[0].message).toContain('Engineer');

    const rejectedStudent = await createStudentUser();
    const rejectedApp = await makeApplication({ student: rejectedStudent, drive, status: 'Applied' });
    expect((await changeStatus(admin, rejectedApp._id, { status: 'Rejected' })).status).toBe(200);
    const resultNotes = await notificationsOf(rejectedStudent, { type: 'result' });
    expect(resultNotes).toHaveLength(1);
    expect(resultNotes[0].message).toContain('Infosys');
    expect(resultNotes[0].message).toContain('Engineer');

    const inRoundStudent = await createStudentUser();
    const inRoundApp = await makeApplication({
      student: inRoundStudent,
      drive,
      status: 'Shortlisted',
    });
    const beforeCount = await Notification.countDocuments({ userId: inRoundStudent._id });
    expect((await changeStatus(admin, inRoundApp._id, { status: 'InRound' })).status).toBe(200);
    expect(await Notification.countDocuments({ userId: inRoundStudent._id })).toBe(beforeCount);

    const failStudent = await createStudentUser();
    const failApp = await makeApplication({ student: failStudent, drive, status: 'Applied' });
    const spy = jest.spyOn(notificationService, 'notifyApplicationResult').mockRejectedValue(new Error('boom'));
    try {
      expect((await changeStatus(admin, failApp._id, { status: 'Rejected' })).status).toBe(200);
      expect((await Application.findById(failApp._id).lean()).status).toBe('Rejected');
    } finally {
      spy.mockRestore();
    }
  });

  it('audit entry has actor, before, after, reason and driveId', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive });
    const res = await changeStatus(admin, application._id, {
      status: 'Rejected',
      note: 'Did not meet cutoff',
    });
    expect(res.status).toBe(200);

    const [entry] = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id });
    expect(entry).toMatchObject({
      before: { status: 'Applied' },
      after: { status: 'Rejected' },
      reason: 'Did not meet cutoff',
    });
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(String(entry.driveId)).toBe(String(drive._id));
  });

  it('note under 5 characters gives 400; missing application gives 404 to admin', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive });
    expect((await changeStatus(admin, application._id, { status: 'Shortlisted', note: 'abcd' })).status).toBe(400);
    expect((await changeStatus(admin, oid(), { status: 'Shortlisted' })).status).toBe(404);
    expect((await request(app).patch(`/api/applications/${application._id}/status`).send({ status: 'Shortlisted' }))
      .status).toBe(401);
  });
});
