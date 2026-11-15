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
const Debarment = require('../src/models/Debarment');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, setPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const debarmentService = require('../src/services/debarmentService');
const logger = require('../src/utils/logger');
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

const withdrawFrom = (actor, id, body) => {
  const req = request(app).post(`/api/applications/${id}/withdraw`).set(authHeader(actor));
  return body === undefined ? req : req.send(body);
};
const recordRound = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/rounds`).set(authHeader(actor)).send(body);
const changeStatus = (actor, id, body) =>
  request(app).patch(`/api/applications/${id}/status`).set(authHeader(actor)).send(body);
const listApplicants = (actor, driveId, query = {}) =>
  request(app).get(`/api/drives/${driveId}/applicants`).query(query).set(authHeader(actor));
const listMineDebarments = (actor) => request(app).get('/api/debarments/mine').set(authHeader(actor));
const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();
const setSetting = (key, value) => setPolicy({ key, value, actor: { id: admin._id }, reason: 'Test setting' });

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

const createStudentWithProfile = async (prog = progAX) => {
  const user = await createStudentUser(prog);
  await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      tenthPercent: 90,
      twelfthPercent: 85,
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
    })
  );
  return user;
};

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
    Debarment.init(),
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

describe('withdraw before process / held (T-A4, D169)', () => {
  it.each(['Open', 'Closed'])('student withdraws on a %s drive: Withdrawn, history, audit, no debarment', async (driveStatus) => {
    const drive = await createDrive({ status: driveStatus });
    const student = await createStudentWithProfile();
    const application = await makeApplication({ student, drive, status: 'Applied' });
    const beforeLen = application.statusHistory.length;

    const res = await withdrawFrom(student, application._id, { note: 'Leaving early' });
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('Withdrawn');
    expect(res.body.data).not.toHaveProperty('debarment');

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('Withdrawn');
    expect(stored.statusHistory).toHaveLength(beforeLen + 1);
    expect(stored.statusHistory.at(-1)).toMatchObject({ status: 'Withdrawn', note: 'Leaving early' });

    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id })).toHaveLength(1);
    expect(await Debarment.countDocuments({ studentId: student._id })).toBe(0);
    expect(await audits(AUDIT_ACTIONS.DEBARMENT_PROPOSED)).toHaveLength(0);
  });

  it('a held application withdrawn on an InProgress drive creates no debarment', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentWithProfile();
    const application = await makeApplication({ student, drive, held: true });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({ status: 'Withdrawn', review: { status: 'Pending' } });
    expect(await Debarment.countDocuments({ studentId: student._id })).toBe(0);
    expect(await audits(AUDIT_ACTIONS.DEBARMENT_PROPOSED)).toHaveLength(0);
  });
});

describe('withdraw after process started (T-A5, D169)', () => {
  it('Shortlisted on InProgress: Withdrawn, Proposed debarment, audits, PO notified; student sees nothing', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentWithProfile();
    const po = await createPo(deptA, catX);
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('Withdrawn');
    expect(JSON.stringify(res.body)).not.toMatch(/Proposed|debarment/i);

    const debarments = await Debarment.find({ studentId: student._id }).lean();
    expect(debarments).toHaveLength(1);
    expect(debarments[0]).toMatchObject({
      reason: 'withdrawal',
      status: 'Proposed',
      driveId: drive._id,
    });
    expect(debarments[0].drivesRemaining).toBeUndefined();

    expect(await audits(AUDIT_ACTIONS.DEBARMENT_PROPOSED, { entityId: debarments[0]._id })).toHaveLength(1);
    const poNotes = await notificationsOf(po, { type: 'debarment_set' });
    expect(poNotes.length).toBeGreaterThanOrEqual(1);

    const mine = await listMineDebarments(student);
    expect(mine.status).toBe(200);
    expect(mine.body.data.items).toEqual([]);
  });

  it('autoProposeDebarment false: Withdrawn and no debarment', async () => {
    await setSetting('autoProposeDebarment', false);
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentWithProfile();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('Withdrawn');
    expect(await Debarment.countDocuments({ studentId: student._id })).toBe(0);
  });

  it('Completed drive: 409 and nothing changes', async () => {
    const drive = await createDrive({ status: 'Completed' });
    const student = await createStudentWithProfile();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });
    const before = await Application.findById(application._id).lean();

    const res = await withdrawFrom(student, application._id);
    expect(res.status).toBe(409);
    expect(JSON.parse(JSON.stringify(await Application.findById(application._id).lean()))).toEqual(
      JSON.parse(JSON.stringify(before))
    );
    expect(await Debarment.countDocuments({ studentId: student._id })).toBe(0);
  });

  it('a failing proposeDebarment is logged and the withdrawal still succeeds', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentWithProfile();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });
    const failure = new Error('propose boom');
    failure.name = 'ProposeFailedError';
    const spy = jest.spyOn(debarmentService, 'proposeDebarment').mockRejectedValueOnce(failure);
    const error = jest.spyOn(logger, 'error');

    try {
      const res = await withdrawFrom(student, application._id);
      expect(res.status).toBe(200);
      expect((await Application.findById(application._id).lean()).status).toBe('Withdrawn');
      expect(error).toHaveBeenCalled();
      const logged = error.mock.calls.map((args) => args.map(String).join(' ')).join(' ');
      expect(logged).toContain('ProposeFailedError');
    } finally {
      spy.mockRestore();
      error.mockRestore();
    }
  });
});

describe('POST /api/applications/:id/rounds (T-A6, D148, D168, D170)', () => {
  it('coordinator records Absent: NoShow, debarment, audits, student and PO notified; then terminal', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentWithProfile();
    const po = await createPo(deptA, catX);
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });
    const coord = await createUser({ role: 'coordinator' });
    await assign(coord, drive, { departmentId: deptA._id, categoryId: catX._id }, {
      functions: ['movement_attendance'],
    });

    const res = await recordRound(coord, application._id, { name: 'Technical', attendance: 'Absent' });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data.application).sort()).toEqual(LIST_KEYS);
    expect(res.body.data.application).toMatchObject({
      status: 'NoShow',
      rounds: [{ name: 'Technical', attendance: 'Absent', result: 'Pending' }],
    });

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('NoShow');
    expect(stored.statusHistory.at(-1)).toMatchObject({ status: 'NoShow' });
    expect(String(stored.statusHistory.at(-1).by)).toBe(String(coord._id));

    const debarments = await Debarment.find({ studentId: student._id }).lean();
    expect(debarments).toHaveLength(1);
    expect(debarments[0]).toMatchObject({ reason: 'no_show', status: 'Proposed', driveId: drive._id });

    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id })).toHaveLength(1);
    expect(await audits(AUDIT_ACTIONS.DEBARMENT_PROPOSED, { entityId: debarments[0]._id })).toHaveLength(1);

    const studentNotes = await notificationsOf(student, { type: 'result' });
    expect(studentNotes.some((n) => n.message === 'You were marked absent for Technical (Infosys, Engineer)')).toBe(
      true
    );
    expect((await notificationsOf(po, { type: 'debarment_set' })).length).toBeGreaterThanOrEqual(1);

    expect((await changeStatus(admin, application._id, { status: 'Rejected' })).status).toBe(409);
    expect((await recordRound(admin, application._id, { name: 'HR', attendance: 'Present' })).status).toBe(409);
    expect((await Application.findById(application._id).lean()).status).toBe('NoShow');
  });

  it('Present on InRound: entry stored, status unchanged, no debarment', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'InRound' });

    const res = await recordRound(admin, application._id, { name: 'Technical', attendance: 'Present' });
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('InRound');
    expect(res.body.data.application.rounds).toEqual([
      { name: 'Technical', attendance: 'Present', result: 'Pending' },
    ]);
    expect(await Debarment.countDocuments({ studentId: application.studentId })).toBe(0);
    expect((await Application.findById(application._id).lean()).statusHistory).toHaveLength(1);
  });

  it('result only: entry stored', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'Shortlisted' });

    const res = await recordRound(admin, application._id, { name: 'Technical', result: 'Cleared' });
    expect(res.status).toBe(200);
    expect(res.body.data.application).toMatchObject({
      status: 'Shortlisted',
      rounds: [{ name: 'Technical', result: 'Cleared', attendance: 'NotRecorded' }],
    });
  });

  it('both attendance and result in one request', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'Applied' });

    const res = await recordRound(admin, application._id, {
      name: 'Aptitude',
      attendance: 'Present',
      result: 'Cleared',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.application.rounds).toEqual([
      { name: 'Aptitude', attendance: 'Present', result: 'Cleared' },
    ]);
  });

  it('updating the same name again changes the entry in place (one entry)', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'InRound' });

    expect((await recordRound(admin, application._id, { name: 'HR', attendance: 'Present' })).status).toBe(200);
    const res = await recordRound(admin, application._id, { name: 'HR', result: 'Rejected' });
    expect(res.status).toBe(200);
    expect(res.body.data.application.rounds).toEqual([
      { name: 'HR', attendance: 'Present', result: 'Rejected' },
    ]);
    expect((await Application.findById(application._id).lean()).rounds).toHaveLength(1);
  });

  it('two different names give two entries', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'InRound' });

    await recordRound(admin, application._id, { name: 'Technical', attendance: 'Present' });
    const res = await recordRound(admin, application._id, { name: 'HR', result: 'Cleared' });
    expect(res.status).toBe(200);
    expect(res.body.data.application.rounds).toHaveLength(2);
    expect(res.body.data.application.rounds.map((r) => r.name).sort()).toEqual(['HR', 'Technical']);
  });

  it('two simultaneous first records of the same name give exactly one entry', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'InRound' });

    const results = await Promise.all([
      recordRound(admin, application._id, { name: 'Technical', attendance: 'Present' }),
      recordRound(admin, application._id, { name: 'Technical', attendance: 'Present' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await Application.findById(application._id).lean()).rounds).toHaveLength(1);
  });

  it('Present to Absent on the same name moves the application to NoShow', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentWithProfile();
    const application = await makeApplication({ student, drive, status: 'InRound' });

    expect((await recordRound(admin, application._id, { name: 'Technical', attendance: 'Present' })).status).toBe(
      200
    );
    const res = await recordRound(admin, application._id, { name: 'Technical', attendance: 'Absent' });
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('NoShow');
    expect(res.body.data.application.rounds).toEqual([
      { name: 'Technical', attendance: 'Absent', result: 'Pending' },
    ]);
    expect(await Debarment.countDocuments({ studentId: student._id, reason: 'no_show' })).toBe(1);
  });

  it('Open drive gives 409; Completed gives 409', async () => {
    const openDrive = await createDrive({ status: 'Open' });
    const openApp = await makeApplication({ drive: openDrive, status: 'Applied' });
    expect((await recordRound(admin, openApp._id, { name: 'R1', attendance: 'Present' })).status).toBe(409);

    const doneDrive = await createDrive({ status: 'Completed' });
    const doneApp = await makeApplication({ drive: doneDrive, status: 'Shortlisted' });
    expect((await recordRound(admin, doneApp._id, { name: 'R1', attendance: 'Present' })).status).toBe(409);
  });

  it('Closed becomes InProgress with one DRIVE_PROCESS_STARTED; a second record writes none', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const first = await makeApplication({ drive, status: 'Applied' });
    const second = await makeApplication({ drive, status: 'Applied', prog: progBX });

    expect((await recordRound(admin, first._id, { name: 'Aptitude', attendance: 'Present' })).status).toBe(200);
    expect((await Drive.findById(drive._id).lean()).status).toBe('InProgress');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, { entityId: drive._id })).toHaveLength(1);

    expect((await recordRound(admin, second._id, { name: 'Aptitude', result: 'Cleared' })).status).toBe(200);
    expect((await Drive.findById(drive._id).lean()).status).toBe('InProgress');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, { entityId: drive._id })).toHaveLength(1);
  });

  it('held application gives 409', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, held: true });
    const res = await recordRound(admin, application._id, { name: 'R1', attendance: 'Present' });
    expect(res.status).toBe(409);
    expect((await Application.findById(application._id).lean()).rounds || []).toHaveLength(0);
  });

  it.each(['Selected', 'Rejected', 'Withdrawn', 'NoShow'])('terminal %s gives 409', async (status) => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status });
    expect((await recordRound(admin, application._id, { name: 'R1', attendance: 'Present' })).status).toBe(409);
    expect((await recordRound(admin, application._id, { name: 'R1', result: 'Cleared' })).status).toBe(409);
  });

  it('student, volunteer and training get 403', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status: 'InRound' });
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer, drive, { departmentId: deptA._id }, { functions: ['movement_attendance'] });
    const training = await createUser({ role: 'training' });

    for (const actor of [student, volunteer, training]) {
      expect((await recordRound(actor, application._id, { name: 'R1', attendance: 'Present' })).status).toBe(403);
    }
  });

  it('PO out of scope 403', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, prog: progAX, status: 'InRound' });
    expect(
      (await recordRound(await createPo(deptB, catX), application._id, { name: 'R1', attendance: 'Present' })).status
    ).toBe(403);
  });

  it('coordinator function and scope checks', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, prog: progAX, status: 'InRound' });

    const noAttendance = await createUser({ role: 'coordinator' });
    await assign(noAttendance, drive, { departmentId: deptA._id, categoryId: catX._id }, {
      functions: ['results_status'],
    });
    expect(
      (await recordRound(noAttendance, application._id, { name: 'R1', attendance: 'Present' })).status
    ).toBe(403);

    const noResult = await createUser({ role: 'coordinator' });
    await assign(noResult, drive, { departmentId: deptA._id, categoryId: catX._id }, {
      functions: ['movement_attendance'],
    });
    expect((await recordRound(noResult, application._id, { name: 'R1', result: 'Cleared' })).status).toBe(403);

    const onlyOne = await createUser({ role: 'coordinator' });
    await assign(onlyOne, drive, { departmentId: deptA._id, categoryId: catX._id }, {
      functions: ['movement_attendance'],
    });
    expect(
      (
        await recordRound(onlyOne, application._id, {
          name: 'R1',
          attendance: 'Present',
          result: 'Cleared',
        })
      ).status
    ).toBe(403);

    const both = await createUser({ role: 'coordinator' });
    await assign(both, drive, { departmentId: deptA._id, categoryId: catX._id }, {
      functions: ['movement_attendance', 'results_status'],
    });
    expect(
      (
        await recordRound(both, application._id, {
          name: 'Both',
          attendance: 'Present',
          result: 'Cleared',
        })
      ).status
    ).toBe(200);

    const wrongScope = await createUser({ role: 'coordinator' });
    await assign(wrongScope, drive, { departmentId: deptB._id }, {
      functions: ['movement_attendance'],
    });
    expect(
      (await recordRound(wrongScope, application._id, { name: 'Scope', attendance: 'Present' })).status
    ).toBe(403);

    const unassigned = await createUser({ role: 'coordinator' });
    const existing = await recordRound(unassigned, application._id, { name: 'X', attendance: 'Present' });
    const missing = await recordRound(unassigned, oid(), { name: 'X', attendance: 'Present' });
    expect(existing.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(existing.body.message).toBe(missing.body.message);
  });

  it('self-mutation 403', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const application = await makeApplication({ student, drive, status: 'InRound' });
    await assign(student, drive, { departmentId: deptA._id, categoryId: catX._id }, {
      functions: ['movement_attendance'],
    });
    expect((await recordRound(student, application._id, { name: 'R1', attendance: 'Present' })).status).toBe(403);
  });

  it('validation: no attendance and no result, unknown field, name bounds, bad enum, ignored status fields', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'InRound' });

    expect((await recordRound(admin, application._id, { name: 'R1' })).status).toBe(400);
    expect((await recordRound(admin, application._id, { name: 'R1', attendance: 'Present', extra: 1 })).status).toBe(
      400
    );
    expect((await recordRound(admin, application._id, { name: '', attendance: 'Present' })).status).toBe(400);
    expect(
      (await recordRound(admin, application._id, { name: 'x'.repeat(101), attendance: 'Present' })).status
    ).toBe(400);
    expect((await recordRound(admin, application._id, { name: 'R1', attendance: 'Late' })).status).toBe(400);
    expect((await recordRound(admin, application._id, { name: 'R1', result: 'Passed' })).status).toBe(400);

    const before = await Application.findById(application._id).lean();
    const sneaky = await recordRound(admin, application._id, {
      name: 'R1',
      attendance: 'Present',
      status: 'Selected',
      studentId: oid(),
      review: { status: 'Approved' },
    });
    expect(sneaky.status).toBe(400);
    expect(JSON.parse(JSON.stringify(await Application.findById(application._id).lean()))).toEqual(
      JSON.parse(JSON.stringify(before))
    );
  });

  it('staff DTO of applicants list and status route carries rounds', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const application = await makeApplication({ drive, status: 'Applied' });
    await recordRound(admin, application._id, { name: 'Aptitude', attendance: 'Present' });

    const list = await listApplicants(admin, drive._id);
    expect(list.status).toBe(200);
    const item = list.body.data.find((row) => row.id === String(application._id));
    expect(Object.keys(item).sort()).toEqual(LIST_KEYS);
    expect(item.rounds).toEqual([{ name: 'Aptitude', attendance: 'Present', result: 'Pending' }]);

    const statusRes = await changeStatus(admin, application._id, { status: 'Shortlisted' });
    expect(statusRes.status).toBe(200);
    expect(Object.keys(statusRes.body.data.application).sort()).toEqual(LIST_KEYS);
    expect(statusRes.body.data.application.rounds).toEqual([
      { name: 'Aptitude', attendance: 'Present', result: 'Pending' },
    ]);
  });
});
