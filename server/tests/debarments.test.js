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
const Debarment = require('../src/models/Debarment');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { DEBARMENT_TRANSITIONS } = require('../src/utils/transitions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, setPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { SYSTEM_EMAIL } = require('../src/services/systemUser');
const debarmentService = require('../src/services/debarmentService');
const lifecycle = require('../src/services/driveLifecycleService');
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
  buildDebarment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const decide = (actor, id, body) =>
  request(app).post(`/api/debarments/${id}/decision`).set(authHeader(actor)).send(body);
const listDebarments = (actor, query = {}) =>
  request(app).get('/api/debarments').set(authHeader(actor)).query(query);
const listMine = (actor) => request(app).get('/api/debarments/mine').set(authHeader(actor));
const eligibility = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/eligibility`).set(authHeader(actor));
const closeDrive = (actor, id) => request(app).post(`/api/drives/${id}/close`).set(authHeader(actor)).send({});
const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();
const reasonCodes = (res) => (res.body.data.reasons || []).map((r) => r.code);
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

const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const targetFor = (prog, overrides = {}) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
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
      packageLpa: 12.5,
      dates: currentDates(),
      targets: [targetFor(progAX)],
      ...overrides,
    })
  );

const createStudentWithProfile = async (prog = progAX, profileOverrides = {}) => {
  const user = await createUser({
    role: 'student',
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
  });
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
      ...profileOverrides,
    })
  );
  return user;
};

const createPo = (dept, cat) =>
  createUser({ role: 'po', departmentId: dept._id, ...(cat ? { categoryId: cat._id } : {}) });

const confirmBody = (overrides = {}) => ({
  decision: 'confirm',
  reason: 'Confirmed after review of the case',
  ...overrides,
});

const waiveBody = (overrides = {}) => ({
  decision: 'waive',
  reason: 'Waived after review of the case',
  ...overrides,
});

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

describe('DEBARMENT_TRANSITIONS (state_sequence.md)', () => {
  it('equals the documented map', () => {
    expect(DEBARMENT_TRANSITIONS).toEqual({
      Proposed: ['Confirmed', 'Waived'],
      Confirmed: ['Expired', 'Waived'],
      Waived: [],
      Expired: [],
    });
  });
});

describe('proposeDebarment (D166)', () => {
  it('creates Proposed with no drivesRemaining, audits and notifies POs in scope only', async () => {
    const student = await createStudentWithProfile(progAX);
    const drive = await createDrive({ roleTitle: 'SDE' });
    const poIn = await createPo(deptA, catX);
    const poOut = await createPo(deptB, catX);

    const created = await debarmentService.proposeDebarment({
      studentId: student._id,
      driveId: drive._id,
      reason: 'withdrawal',
      actorId: student._id,
      now: new Date('2026-11-15T10:00:00Z'),
    });

    expect(created.status).toBe('Proposed');
    expect(created.drivesRemaining).toBeUndefined();
    expect(created.reason).toBe('withdrawal');

    const [entry] = await audits(AUDIT_ACTIONS.DEBARMENT_PROPOSED, { entityId: created._id });
    expect(String(entry.actorId)).toBe(String(student._id));
    expect(entry.before).toBeNull();
    expect(entry.after).toEqual({ status: 'Proposed', reason: 'withdrawal' });
    expect(String(entry.driveId)).toBe(String(drive._id));

    const inNotes = await notificationsOf(poIn, { type: 'debarment_set' });
    expect(inNotes).toHaveLength(1);
    expect(inNotes[0].message).toContain(student.name);
    expect(inNotes[0].message).toContain('withdrew after the process started');
    expect(inNotes[0].message).toContain('Infosys');
    expect(inNotes[0].message).toContain('SDE');
    expect(await notificationsOf(poOut, { type: 'debarment_set' })).toHaveLength(0);
  });

  it('a second call for the same student and drive returns the same record with no new audit or notification', async () => {
    const student = await createStudentWithProfile();
    const drive = await createDrive();
    const po = await createPo(deptA, catX);

    const first = await debarmentService.proposeDebarment({
      studentId: student._id,
      driveId: drive._id,
      reason: 'no_show',
      actorId: admin._id,
    });
    expect(await notificationsOf(po, { type: 'debarment_set' })).toHaveLength(1);

    const second = await debarmentService.proposeDebarment({
      studentId: student._id,
      driveId: drive._id,
      reason: 'no_show',
      actorId: admin._id,
    });
    expect(String(second._id)).toBe(String(first._id));
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.DEBARMENT_PROPOSED })).toBe(1);
    expect(await notificationsOf(po, { type: 'debarment_set' })).toHaveLength(1);
  });

  it('with autoProposeDebarment false returns null and writes nothing', async () => {
    await setSetting('autoProposeDebarment', false);
    const student = await createStudentWithProfile();
    const drive = await createDrive();

    const result = await debarmentService.proposeDebarment({
      studentId: student._id,
      driveId: drive._id,
      reason: 'withdrawal',
      actorId: admin._id,
    });
    expect(result).toBeNull();
    expect(await Debarment.countDocuments()).toBe(0);
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.DEBARMENT_PROPOSED })).toBe(0);
  });

  it('rejects reasons other than withdrawal and no_show', async () => {
    const student = await createStudentWithProfile();
    const drive = await createDrive();
    await expect(
      debarmentService.proposeDebarment({
        studentId: student._id,
        driveId: drive._id,
        reason: 'misrepresentation',
        actorId: admin._id,
      })
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(await Debarment.countDocuments()).toBe(0);
  });
});

describe('POST /api/debarments/:id/decision (T-B1, D145, D164)', () => {
  it('admin and PO in scope confirm with the default and with an override ("change")', async () => {
    const student = await createStudentWithProfile();
    const po = await createPo(deptA, catX);
    const d1 = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));
    const d2 = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));
    const d3 = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));

    const adminRes = await decide(admin, d1._id, confirmBody());
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.debarment.status).toBe('Confirmed');
    expect(adminRes.body.data.debarment.drivesRemaining).toBe(3);

    await setSetting('debarDrivesDefault', 5);
    const poRes = await decide(po, d2._id, confirmBody());
    expect(poRes.status).toBe(200);
    expect(poRes.body.data.debarment.drivesRemaining).toBe(5);

    const changeRes = await decide(admin, d3._id, confirmBody({ drivesRemaining: 2 }));
    expect(changeRes.status).toBe(200);
    expect(changeRes.body.data.debarment.drivesRemaining).toBe(2);

    for (const entityId of [d1._id, d2._id, d3._id]) {
      const [entry] = await audits(AUDIT_ACTIONS.DEBARMENT_DECIDED, { entityId });
      expect(entry.before).toEqual({ status: 'Proposed', drivesRemaining: null });
      expect(entry.after.status).toBe('Confirmed');
      expect(entry.reason).toBe('Confirmed after review of the case');
    }
    expect(await notificationsOf(student, { type: 'debarment_set' })).toHaveLength(3);
  });

  it('waive from Proposed and from Confirmed', async () => {
    const student = await createStudentWithProfile();
    const proposed = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));
    const confirmed = await Debarment.create(
      buildDebarment({ studentId: student._id, status: 'Confirmed', drivesRemaining: 3, decidedAt: new Date() })
    );

    expect((await decide(admin, proposed._id, waiveBody())).status).toBe(200);
    expect((await Debarment.findById(proposed._id)).status).toBe('Waived');
    expect((await Debarment.findById(proposed._id)).drivesRemaining).toBeUndefined();

    expect((await decide(admin, confirmed._id, waiveBody({ reason: 'Waived after a later review' }))).status).toBe(200);
    const waived = await Debarment.findById(confirmed._id).lean();
    expect(waived.status).toBe('Waived');
    expect(waived.drivesRemaining).toBe(3);

    const notes = await notificationsOf(student, { type: 'debarment_set' });
    expect(notes.some((n) => n.message.toLowerCase().includes('waived'))).toBe(true);
  });

  it('validation: missing/short/long reason, drivesRemaining with waive, bounds, unknown field', async () => {
    const student = await createStudentWithProfile();
    const debarment = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));

    expect((await decide(admin, debarment._id, { decision: 'confirm' })).status).toBe(400);
    expect((await decide(admin, debarment._id, confirmBody({ reason: 'abcd' }))).status).toBe(400);
    expect((await decide(admin, debarment._id, confirmBody({ reason: 'x'.repeat(501) }))).status).toBe(400);
    expect((await decide(admin, debarment._id, waiveBody({ drivesRemaining: 2 }))).status).toBe(400);
    expect((await decide(admin, debarment._id, confirmBody({ drivesRemaining: 0 }))).status).toBe(400);
    expect((await decide(admin, debarment._id, confirmBody({ drivesRemaining: 21 }))).status).toBe(400);
    expect((await decide(admin, debarment._id, confirmBody({ extra: true }))).status).toBe(400);
  });

  it('illegal transitions and concurrent decisions give 409', async () => {
    const student = await createStudentWithProfile();
    const confirmed = await Debarment.create(
      buildDebarment({ studentId: student._id, status: 'Confirmed', drivesRemaining: 2, decidedAt: new Date() })
    );
    const waived = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Waived' }));
    const expired = await Debarment.create(
      buildDebarment({ studentId: student._id, status: 'Expired', drivesRemaining: 0 })
    );
    const proposed = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));

    expect((await decide(admin, confirmed._id, confirmBody())).status).toBe(409);
    expect((await decide(admin, waived._id, waiveBody())).status).toBe(409);
    expect((await decide(admin, waived._id, confirmBody())).status).toBe(409);
    expect((await decide(admin, expired._id, waiveBody())).status).toBe(409);
    expect((await decide(admin, expired._id, confirmBody())).status).toBe(409);

    const [a, b] = await Promise.all([
      decide(admin, proposed._id, confirmBody()),
      decide(admin, proposed._id, waiveBody()),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(await Debarment.countDocuments({ _id: proposed._id, status: { $in: ['Confirmed', 'Waived'] } })).toBe(1);
  });

  it('scope, self, role and missing id guards', async () => {
    const student = await createStudentWithProfile(progAX);
    const otherStudent = await createStudentWithProfile(progBX);
    const debarment = await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));
    const poOwn = await createPo(deptA, catX);
    await StudentProfile.create(
      buildStudentProfile({
        userId: poOwn._id,
        programmeId: progAX._id,
        departmentId: deptA._id,
        categoryId: catX._id,
        batch: 2027,
        enrollmentNo: `PO${Date.now()}`,
      })
    );
    const ownDebarment = await Debarment.create(buildDebarment({ studentId: poOwn._id, status: 'Proposed' }));
    const poOut = await createPo(deptB, catX);
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const training = await createUser({ role: 'training' });

    expect((await decide(poOut, debarment._id, confirmBody())).status).toBe(403);
    expect((await decide(poOwn, ownDebarment._id, confirmBody())).status).toBe(403);
    expect((await decide(student, debarment._id, confirmBody())).status).toBe(403);
    expect((await decide(volunteer, debarment._id, confirmBody())).status).toBe(403);
    expect((await decide(coordinator, debarment._id, confirmBody())).status).toBe(403);
    expect((await decide(training, debarment._id, confirmBody())).status).toBe(403);
    expect((await decide(admin, oid(), confirmBody())).status).toBe(404);
    expect((await decide(admin, otherStudent._id, confirmBody())).status).toBe(404);
  });
});

describe('Debarment lists (D163)', () => {
  it('admin sees all; PO sees only scoped students; pagination and status filter; items carry student and drive', async () => {
    const studentA = await createStudentWithProfile(progAX);
    const studentB = await createStudentWithProfile(progBX);
    const drive = await createDrive();
    await Debarment.create(
      buildDebarment({
        studentId: studentA._id,
        driveId: drive._id,
        status: 'Proposed',
        proposedAt: new Date('2026-11-10T00:00:00Z'),
      })
    );
    await Debarment.create(
      buildDebarment({
        studentId: studentB._id,
        driveId: drive._id,
        status: 'Confirmed',
        drivesRemaining: 2,
        proposedAt: new Date('2026-11-11T00:00:00Z'),
        decidedAt: new Date('2026-11-12T00:00:00Z'),
      })
    );
    const po = await createPo(deptA, catX);

    const adminAll = await listDebarments(admin);
    expect(adminAll.status).toBe(200);
    expect(adminAll.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(adminAll.body.data).toHaveLength(2);
    expect(adminAll.body.data[0]).toMatchObject({
      student: { name: studentB.name, enrollmentNo: expect.any(String) },
      drive: { companyName: 'Infosys', roleTitle: 'Engineer' },
    });

    const poList = await listDebarments(po);
    expect(poList.status).toBe(200);
    expect(poList.body.meta.total).toBe(1);
    expect(String(poList.body.data[0].studentId)).toBe(String(studentA._id));

    const filtered = await listDebarments(admin, { status: 'Confirmed', page: 1, limit: 1 });
    expect(filtered.body.meta).toEqual({ page: 1, limit: 1, total: 1 });
    expect(filtered.body.data[0].status).toBe('Confirmed');
  });

  it('student mine shows Confirmed, Waived and Expired but never Proposed or another student', async () => {
    const student = await createStudentWithProfile();
    const other = await createStudentWithProfile(progAY);
    const drive = await createDrive();
    await Debarment.create(buildDebarment({ studentId: student._id, driveId: drive._id, status: 'Proposed' }));
    await Debarment.create(
      buildDebarment({ studentId: student._id, driveId: drive._id, status: 'Confirmed', drivesRemaining: 1 })
    );
    await Debarment.create(buildDebarment({ studentId: student._id, driveId: drive._id, status: 'Waived' }));
    await Debarment.create(
      buildDebarment({ studentId: student._id, driveId: drive._id, status: 'Expired', drivesRemaining: 0 })
    );
    await Debarment.create(
      buildDebarment({ studentId: other._id, driveId: drive._id, status: 'Confirmed', drivesRemaining: 1 })
    );

    const res = await listMine(student);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(3);
    expect(res.body.data.items.map((i) => i.status).sort()).toEqual(['Confirmed', 'Expired', 'Waived']);
    expect(res.body.data.items.every((i) => String(i.studentId) === String(student._id))).toBe(true);
    expect(res.body.data.items[0].drive).toMatchObject({ companyName: 'Infosys', roleTitle: 'Engineer' });
  });

  it('coordinator and volunteer get 403 on list routes', async () => {
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    expect((await listDebarments(coordinator)).status).toBe(403);
    expect((await listDebarments(volunteer)).status).toBe(403);
    expect((await listMine(coordinator)).status).toBe(403);
    expect((await listMine(volunteer)).status).toBe(403);
  });
});

describe('Engine through eligibility (T-B2)', () => {
  it('Confirmed with drivesRemaining > 0 blocks normal and dream; Proposed/Waived/Expired/0 do not', async () => {
    const student = await createStudentWithProfile();
    const normal = await createDrive();
    const dream = await createDrive({ isDream: true });

    const active = await Debarment.create(
      buildDebarment({ studentId: student._id, status: 'Confirmed', drivesRemaining: 2 })
    );

    for (const drive of [normal, dream]) {
      const res = await eligibility(student, drive._id);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('NotEligible');
      expect(reasonCodes(res)).toContain('DEBARRED');
    }

    await Debarment.findByIdAndUpdate(active._id, { $set: { status: 'Waived' } });
    expect((await eligibility(student, normal._id)).body.data.status).toBe('Eligible');

    await Debarment.deleteMany({ studentId: student._id });
    await Debarment.create(buildDebarment({ studentId: student._id, status: 'Proposed' }));
    expect((await eligibility(student, normal._id)).body.data.status).toBe('Eligible');

    await Debarment.deleteMany({ studentId: student._id });
    await Debarment.create(buildDebarment({ studentId: student._id, status: 'Expired', drivesRemaining: 0 }));
    expect((await eligibility(student, normal._id)).body.data.status).toBe('Eligible');

    await Debarment.deleteMany({ studentId: student._id });
    await Debarment.create(buildDebarment({ studentId: student._id, status: 'Confirmed', drivesRemaining: 0 }));
    expect((await eligibility(student, normal._id)).body.data.status).toBe('Eligible');
  });
});

describe('Counting (T-B3, D146, D165)', () => {
  const pastDates = (closesAt) => ({
    registrationOpensAt: new Date(closesAt.getTime() - DAY),
    registrationClosesAt: closesAt,
    driveDate: new Date(closesAt.getTime() + 2 * DAY),
  });

  it('counts matching closes once, expires at 0, and restores eligibility', async () => {
    const student = await createStudentWithProfile();
    const causeDrive = await createDrive({ status: 'Closed' });
    const decidedAt = new Date('2026-11-10T08:00:00.000Z');
    const debarment = await Debarment.create(
      buildDebarment({
        studentId: student._id,
        driveId: causeDrive._id,
        status: 'Confirmed',
        drivesRemaining: 2,
        decidedAt,
        countedDriveIds: [],
      })
    );

    const manual = await createDrive({
      status: 'Open',
      dates: currentDates(),
      targets: [targetFor(progAX)],
    });
    const deadline = new Date('2026-11-20T11:00:00.000Z');
    const auto = await createDrive({
      status: 'Open',
      dates: pastDates(deadline),
      targets: [targetFor(progAX)],
    });

    expect((await closeDrive(admin, manual._id)).status).toBe(200);
    let fresh = await Debarment.findById(debarment._id).lean();
    expect(fresh.drivesRemaining).toBe(1);
    expect(fresh.countedDriveIds.map(String)).toEqual([String(manual._id)]);
    expect(fresh.status).toBe('Confirmed');

    expect(await lifecycle.closeExpiredDrives(new Date('2026-11-20T11:30:00.000Z'))).toBe(1);
    fresh = await Debarment.findById(debarment._id).lean();
    expect(fresh.drivesRemaining).toBe(0);
    expect(fresh.status).toBe('Expired');
    expect(fresh.countedDriveIds.map(String).sort()).toEqual([String(manual._id), String(auto._id)].sort());

    const [expireAudit] = await audits(AUDIT_ACTIONS.DEBARMENT_DECIDED, {
      entityId: debarment._id,
      reason: 'All counted drives used',
    });
    const actor = await User.findById(expireAudit.actorId).lean();
    expect(actor.email).toBe(SYSTEM_EMAIL);
    expect(expireAudit.before).toEqual({ status: 'Confirmed', drivesRemaining: 1 });
    expect(expireAudit.after).toEqual({ status: 'Expired', drivesRemaining: 0 });
    expect(await notificationsOf(student, { type: 'debarment_set' })).toEqual(
      expect.arrayContaining([expect.objectContaining({ message: 'Your debarment has ended' })])
    );

    const next = await createDrive({ status: 'Open', dates: currentDates() });
    expect((await eligibility(student, next._id)).body.data.status).toBe('Eligible');
  });

  it('never counts the same drive twice, skips non-matching / cause / pre-decision closes, and skips Proposed/Waived', async () => {
    const student = await createStudentWithProfile();
    const cause = await createDrive({ status: 'Closed' });
    // decidedAt must be before the manual close's closedAt (now).
    const decidedAt = new Date(Date.now() - DAY);
    const debarment = await Debarment.create(
      buildDebarment({
        studentId: student._id,
        driveId: cause._id,
        status: 'Confirmed',
        drivesRemaining: 3,
        decidedAt,
        countedDriveIds: [],
      })
    );

    const matching = await createDrive({ status: 'Open', dates: currentDates() });
    expect((await closeDrive(admin, matching._id)).status).toBe(200);
    expect((await Debarment.findById(debarment._id)).drivesRemaining).toBe(2);

    // Closing again (already Closed) / re-running counting must not double-count.
    expect((await closeDrive(admin, matching._id)).status).toBe(409);
    await debarmentService.countClosedDrive({
      drive: await Drive.findById(matching._id).lean(),
      closedAt: new Date(),
    });
    expect((await Debarment.findById(debarment._id)).drivesRemaining).toBe(2);
    expect((await Debarment.findById(debarment._id)).countedDriveIds).toHaveLength(1);

    const otherProg = await createDrive({
      status: 'Open',
      dates: currentDates(),
      targets: [targetFor(progBX)],
    });
    expect((await closeDrive(admin, otherProg._id)).status).toBe(200);
    expect((await Debarment.findById(debarment._id)).drivesRemaining).toBe(2);

    // Cause drive must never count (even if re-counted with a later closedAt).
    await debarmentService.countClosedDrive({
      drive: await Drive.findById(cause._id).lean(),
      closedAt: new Date('2026-11-16T00:00:00.000Z'),
    });
    expect((await Debarment.findById(debarment._id)).drivesRemaining).toBe(2);

    // Deadline before decidedAt: lazy close later uses closedAt = registrationClosesAt.
    const earlyDeadline = new Date(decidedAt.getTime() - HOUR);
    const early = await createDrive({
      status: 'Open',
      dates: pastDates(earlyDeadline),
    });
    await lifecycle.closeIfExpired(early._id, new Date(decidedAt.getTime() + DAY));
    expect((await Debarment.findById(debarment._id)).drivesRemaining).toBe(2);

    const proposed = await Debarment.create(
      buildDebarment({ studentId: student._id, status: 'Proposed', decidedAt: undefined })
    );
    const waived = await Debarment.create(
      buildDebarment({
        studentId: student._id,
        status: 'Waived',
        drivesRemaining: 2,
        decidedAt: new Date('2026-11-10T00:00:00.000Z'),
      })
    );
    const another = await createDrive({ status: 'Open', dates: currentDates() });
    expect((await closeDrive(admin, another._id)).status).toBe(200);
    expect((await Debarment.findById(proposed._id)).status).toBe('Proposed');
    expect((await Debarment.findById(waived._id)).drivesRemaining).toBe(2);
    expect((await Debarment.findById(debarment._id)).drivesRemaining).toBe(1);
  });

  it('two drives closing at the same moment count both exactly once', async () => {
    const student = await createStudentWithProfile();
    const debarment = await Debarment.create(
      buildDebarment({
        studentId: student._id,
        status: 'Confirmed',
        drivesRemaining: 2,
        decidedAt: new Date('2026-11-01T00:00:00.000Z'),
        countedDriveIds: [],
      })
    );
    const a = await createDrive({ status: 'Open', dates: currentDates() });
    const b = await createDrive({ status: 'Open', dates: currentDates() });

    const [ra, rb] = await Promise.all([closeDrive(admin, a._id), closeDrive(admin, b._id)]);
    expect(ra.status).toBe(200);
    expect(rb.status).toBe(200);

    const fresh = await Debarment.findById(debarment._id).lean();
    expect(fresh.drivesRemaining).toBe(0);
    expect(fresh.status).toBe('Expired');
    expect(fresh.countedDriveIds.map(String).sort()).toEqual([String(a._id), String(b._id)].sort());
  });

  it('a counting failure is logged and the close still succeeds', async () => {
    const drive = await createDrive({ status: 'Open', dates: currentDates() });
    const failure = new Error('count boom');
    failure.name = 'CountFailedError';
    const spy = jest.spyOn(debarmentService, 'countClosedDrive').mockRejectedValueOnce(failure);
    const error = jest.spyOn(logger, 'error');

    try {
      const res = await closeDrive(admin, drive._id);
      expect(res.status).toBe(200);
      expect((await Drive.findById(drive._id)).status).toBe('Closed');
      expect(error).toHaveBeenCalled();
      const logged = error.mock.calls.map((args) => args.map(String).join(' ')).join(' ');
      expect(logged).toContain('CountFailedError');
    } finally {
      spy.mockRestore();
      error.mockRestore();
    }
  });
});
