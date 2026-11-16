const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const Application = require('../src/models/Application');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const InterviewRound = require('../src/models/InterviewRound');
const Panel = require('../src/models/Panel');
const QueueEntry = require('../src/models/QueueEntry');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { formatIst } = require('../src/utils/formatIst');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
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
  buildPanel,
  buildQueueEntry,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ROUND_AT = new Date('2026-12-10T04:30:00.000Z');
const CANNOT_ADD = 'This student cannot be added: no shortlisted application on this drive';
const ALREADY_IN_ROUND = 'This student is already in a queue for this round';

const addEntries = (actor, panelId, body) =>
  request(app).post(`/api/interviews/panels/${panelId}/entries`).set(authHeader(actor)).send(body);
const removeEntry = (actor, id, body) =>
  request(app).post(`/api/interviews/entries/${id}/remove`).set(authHeader(actor)).send(body);
const panelBoard = (actor, panelId) =>
  request(app).get(`/api/interviews/panels/${panelId}/board`).set(authHeader(actor));
const driveBoard = (actor, driveId) =>
  request(app).get(`/api/interviews/drives/${driveId}/board`).set(authHeader(actor));
const myInterviews = (actor) => request(app).get('/api/interviews/mine').set(authHeader(actor));

const queueAudits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED, ...filter }).lean();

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
let po;
let poOther;
let enrollmentSeq = 0;

const currentDates = (overrides = {}) => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
    ...overrides,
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
      status: 'InProgress',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      packageLpa: 12.5,
      dates: currentDates(),
      targets: [targetFor(progAX)],
      ...overrides,
    })
  );

const createDeptDrive = (dept, prog, overrides = {}) =>
  createDrive({
    level: 'department',
    ownerDepartmentId: dept._id,
    targets: [targetFor(prog)],
    ...overrides,
  });

const createRound = (drive, overrides = {}) =>
  InterviewRound.create({
    driveId: drive._id,
    name: overrides.name || 'Technical Round',
    mode: overrides.mode || 'offline',
    dateTime: overrides.dateTime || ROUND_AT,
    location: overrides.location,
    createdBy: admin._id,
    ...overrides,
  });

const createPanel = (round, drive, overrides = {}) =>
  Panel.create(
    buildPanel({
      roundId: round._id,
      driveId: drive._id,
      name: 'Panel A',
      room: 'Lab 1',
      createdBy: admin._id,
      ...overrides,
    })
  );

const createStudent = (prog = progAX, overrides = {}) =>
  createUser({
    role: 'student',
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
    ...overrides,
  });

const makeApplication = async ({
  student,
  drive,
  prog = progAX,
  status = 'Shortlisted',
  held = false,
  enrollmentNo,
  snapshot = {},
  ...rest
}) => {
  const owner = student || (await createStudent(prog));
  enrollmentSeq += 1;
  const enr = enrollmentNo || `ENR${String(enrollmentSeq).padStart(4, '0')}`;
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
        enrollmentNo: enr,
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
        projects: [],
        links: [],
        verified: !held,
        capturedAt: new Date('2026-11-01T05:00:00Z'),
        ...snapshot,
      },
      appliedAt: new Date('2026-11-01T05:00:00Z'),
      ...rest,
    })
  );
};

const assign = (userId, driveId, overrides = {}) =>
  CoordinatorAssignment.create(
    buildCoordinatorAssignment({
      userId,
      driveId,
      functions: ['interview_rooms'],
      assignedBy: admin._id,
      active: true,
      ...overrides,
    })
  );

const seedPanel = async (overrides = {}) => {
  const drive = await createDeptDrive(deptA, progAX, overrides.drive);
  const round = await createRound(drive, overrides.round);
  const panel = await createPanel(round, drive, overrides.panel);
  return { drive, round, panel };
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
    Application.init(),
    CoordinatorAssignment.init(),
    InterviewRound.init(),
    Panel.init(),
    QueueEntry.init(),
    AuditLog.init(),
    Notification.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  enrollmentSeq = 0;

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [catX, catY] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progAX, progBX, progAY] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catX._id, name: 'Prog AX' })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: catX._id, name: 'Prog BX' })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catY._id, name: 'Prog AY' })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: deptA._id, categoryId: catX._id });
  poOther = await createUser({ role: 'po', departmentId: deptB._id, categoryId: catX._id });
});

describe('POST /api/interviews/panels/:id/entries add', () => {
  it('admin adds three shortlisted students with positions, audits and interview notifications', async () => {
    const { drive, round, panel } = await seedPanel();
    const students = await Promise.all([createStudent(), createStudent(), createStudent()]);
    await Promise.all(
      students.map((student, i) =>
        makeApplication({ student, drive, enrollmentNo: `ADD${i + 1}` })
      )
    );

    const res = await addEntries(admin, panel._id, {
      studentIds: students.map((s) => String(s._id)),
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ total: 3, succeeded: 3, failed: 0, errors: [] });
    expect(res.body.data.entries).toHaveLength(3);
    expect(res.body.data.entries.map((e) => e.status)).toEqual(['NotArrived', 'NotArrived', 'NotArrived']);
    expect(res.body.data.entries.map((e) => e.position)).toEqual([1, 2, 3]);
    expect(res.body.data.entries[0]).not.toHaveProperty('studentId');

    const audits = await queueAudits({ driveId: drive._id });
    expect(audits).toHaveLength(3);
    for (const entry of audits) {
      expect(entry).toMatchObject({
        actorId: admin._id,
        entityType: 'QueueEntry',
        before: null,
      });
      expect(entry.after).toMatchObject({
        status: 'NotArrived',
        panelId: panel._id,
        roundId: round._id,
      });
    }

    const when = formatIst(ROUND_AT);
    for (const student of students) {
      const notes = await Notification.find({ userId: student._id, type: 'interview_scheduled' }).lean();
      expect(notes).toHaveLength(1);
      expect(notes[0].message).toContain('Technical Round');
      expect(notes[0].message).toContain('Panel A');
      expect(notes[0].message).toContain('Lab 1');
      expect(notes[0].message).toContain(when);
      expect(notes[0].message).toContain('Infosys');
      expect(notes[0].message).toContain('Engineer');
    }
  });

  it('a second batch continues the numbering and InRound is accepted', async () => {
    const { drive, panel } = await seedPanel();
    const first = await createStudent();
    const second = await createStudent();
    const third = await createStudent();
    await makeApplication({ student: first, drive });
    await makeApplication({ student: second, drive });
    await makeApplication({ student: third, drive, status: 'InRound' });

    expect((await addEntries(admin, panel._id, { studentIds: [String(first._id)] })).status).toBe(200);
    const res = await addEntries(admin, panel._id, {
      studentIds: [String(second._id), String(third._id)],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.entries.map((e) => e.position)).toEqual([2, 3]);
  });

  it.each(['Applied', 'Selected', 'Rejected', 'Withdrawn', 'NoShow'])(
    '%s applications fail with the same message as no application and other-drive students',
    async (status) => {
      const { drive, panel } = await seedPanel();
      const otherDrive = await createDeptDrive(deptA, progAX);
      const bad = await createStudent();
      const none = await createStudent();
      const other = await createStudent();
      await makeApplication({ student: bad, drive, status });
      await makeApplication({ student: other, drive: otherDrive, status: 'Shortlisted' });

      const res = await addEntries(admin, panel._id, {
        studentIds: [String(bad._id), String(none._id), String(other._id)],
      });
      expect(res.status).toBe(207);
      expect(res.body.data.failed).toBe(3);
      expect(res.body.data.errors.map((e) => e.message)).toEqual([CANNOT_ADD, CANNOT_ADD, CANNOT_ADD]);
      expect(await QueueEntry.countDocuments({ panelId: panel._id })).toBe(0);
    }
  );

  it('held applications fail with the same cannot-add message', async () => {
    const { drive, panel } = await seedPanel();
    const student = await createStudent();
    await makeApplication({ student, drive, status: 'Applied', held: true });
    const res = await addEntries(admin, panel._id, { studentIds: [String(student._id)] });
    expect(res.status).toBe(207);
    expect(res.body.data.errors[0].message).toBe(CANNOT_ADD);
  });

  it('students outside PO or coordinator scope fail with the same cannot-add message', async () => {
    const drive = await createDrive({
      level: 'university',
      targets: [targetFor(progAX), targetFor(progBX), targetFor(progAY)],
    });
    const round = await createRound(drive);
    const panel = await createPanel(round, drive);
    const inScope = await createStudent(progAX);
    const outPo = await createStudent(progAY);
    const outCoord = await createStudent(progBX);
    await makeApplication({ student: inScope, drive, prog: progAX });
    await makeApplication({ student: outPo, drive, prog: progAY });
    await makeApplication({ student: outCoord, drive, prog: progBX });

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });

    const poRes = await addEntries(po, panel._id, {
      studentIds: [String(inScope._id), String(outPo._id)],
    });
    expect(poRes.status).toBe(207);
    expect(poRes.body.data).toMatchObject({ succeeded: 1, failed: 1 });
    expect(poRes.body.data.errors).toEqual([{ index: 2, studentId: String(outPo._id), message: CANNOT_ADD }]);

    const coordRes = await addEntries(coordinator, panel._id, {
      studentIds: [String(outCoord._id)],
    });
    expect(coordRes.status).toBe(207);
    expect(coordRes.body.data.errors[0].message).toBe(CANNOT_ADD);
  });

  it('a student already in this round fails, duplicate ids in one request are 400, and races leave one entry', async () => {
    const { drive, panel } = await seedPanel();
    const student = await createStudent();
    await makeApplication({ student, drive });

    expect((await addEntries(admin, panel._id, { studentIds: [String(student._id)] })).status).toBe(200);

    const again = await addEntries(admin, panel._id, { studentIds: [String(student._id)] });
    expect(again.status).toBe(207);
    expect(again.body.data.errors[0].message).toBe(ALREADY_IN_ROUND);

    const dupBody = await addEntries(admin, panel._id, {
      studentIds: [String(student._id), String(student._id)],
    });
    expect(dupBody.status).toBe(400);

    const other = await createStudent();
    await makeApplication({ student: other, drive });
    const results = await Promise.all([
      addEntries(admin, panel._id, { studentIds: [String(other._id)] }),
      addEntries(admin, panel._id, { studentIds: [String(other._id)] }),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 207]);
    const failed = results.find((r) => r.status === 207);
    expect(failed.body.data.errors[0].message).toBe(ALREADY_IN_ROUND);
    expect(await QueueEntry.countDocuments({ roundId: panel.roundId, studentId: other._id })).toBe(1);
  });

  it('a mixed request gives 207 with exact 1-based indexes', async () => {
    const { drive, panel } = await seedPanel();
    const ok1 = await createStudent();
    const bad = await createStudent();
    const ok2 = await createStudent();
    await makeApplication({ student: ok1, drive });
    await makeApplication({ student: bad, drive, status: 'Applied' });
    await makeApplication({ student: ok2, drive });

    const res = await addEntries(admin, panel._id, {
      studentIds: [String(ok1._id), String(bad._id), String(ok2._id)],
    });
    expect(res.status).toBe(207);
    expect(res.body.data).toMatchObject({ total: 3, succeeded: 2, failed: 1 });
    expect(res.body.data.errors).toEqual([{ index: 2, studentId: String(bad._id), message: CANNOT_ADD }]);
    expect(res.body.data.entries.map((e) => e.position)).toEqual([1, 2]);
  });

  it('0 or 101 ids, an invalid id and an unknown field give 400', async () => {
    const { panel } = await seedPanel();
    const student = await createStudent();
    expect((await addEntries(admin, panel._id, { studentIds: [] })).status).toBe(400);
    expect(
      (await addEntries(admin, panel._id, { studentIds: Array.from({ length: 101 }, () => String(oid())) })).status
    ).toBe(400);
    expect((await addEntries(admin, panel._id, { studentIds: ['not-an-id'] })).status).toBe(400);
    expect(
      (await addEntries(admin, panel._id, { studentIds: [String(student._id)], extra: true })).status
    ).toBe(400);
  });

  it('Open or Completed drives give 409 and create nothing', async () => {
    for (const status of ['Open', 'Completed']) {
      const drive = await createDeptDrive(deptA, progAX, { status });
      const round = await createRound(drive);
      const panel = await createPanel(round, drive);
      const student = await createStudent();
      await makeApplication({ student, drive });
      const res = await addEntries(admin, panel._id, { studentIds: [String(student._id)] });
      expect(res.status).toBe(409);
      expect(await QueueEntry.countDocuments({ panelId: panel._id })).toBe(0);
    }
  });
});

describe('POST /api/interviews/panels/:id/entries access', () => {
  it('PO who can see the drive and coordinator with interview_rooms succeed', async () => {
    const { drive, panel } = await seedPanel();
    const student = await createStudent();
    await makeApplication({ student, drive });
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id },
    });

    expect((await addEntries(po, panel._id, { studentIds: [String(student._id)] })).status).toBe(200);

    const other = await createStudent();
    await makeApplication({ student: other, drive });
    expect((await addEntries(coordinator, panel._id, { studentIds: [String(other._id)] })).status).toBe(200);
  });

  it.each([
    ['coordinator without interview_rooms', async (drive) => {
      const user = await createUser({ role: 'coordinator' });
      await assign(user._id, drive._id, { functions: ['results_status'], scope: { departmentId: deptA._id } });
      return user;
    }],
    ['unassigned coordinator', async () => createUser({ role: 'coordinator' })],
    ['volunteer', async (drive) => {
      const user = await createUser({ role: 'volunteer' });
      await assign(user._id, drive._id);
      return user;
    }],
    ['student', async () => createUser({ role: 'student' })],
    ['training', async () => createUser({ role: 'training' })],
  ])('%s gets 403', async (_label, makeActor) => {
    const { drive, panel } = await seedPanel();
    const student = await createStudent();
    await makeApplication({ student, drive });
    const actor = await makeActor(drive);
    const res = await addEntries(actor, panel._id, { studentIds: [String(student._id)] });
    expect(res.status).toBe(403);
  });

  it('unassigned coordinator and PO get the same 403 for existing and missing panels; admin gets 404', async () => {
    const { panel } = await seedPanel();
    const missing = new mongoose.Types.ObjectId();
    const coordinator = await createUser({ role: 'coordinator' });
    const student = await createStudent();

    for (const actor of [coordinator, poOther]) {
      const existing = await addEntries(actor, panel._id, { studentIds: [String(student._id)] });
      const absent = await addEntries(actor, missing, { studentIds: [String(student._id)] });
      expect(existing.status).toBe(403);
      expect(absent.status).toBe(403);
      expect(existing.body.message).toBe(absent.body.message);
    }

    expect((await addEntries(admin, missing, { studentIds: [String(student._id)] })).status).toBe(404);
  });
});

describe('POST /api/interviews/entries/:id/remove', () => {
  const reason = { reason: 'Wrong panel assignment' };

  it('NotArrived entry is removed by admin, PO in scope and coordinator in scope', async () => {
    const { drive, panel } = await seedPanel();
    const students = await Promise.all([createStudent(), createStudent(), createStudent()]);
    await Promise.all(students.map((student) => makeApplication({ student, drive })));
    const add = await addEntries(admin, panel._id, {
      studentIds: students.map((s) => String(s._id)),
    });
    expect(add.status).toBe(200);
    const [first, second, third] = add.body.data.entries;

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id },
    });

    expect((await removeEntry(admin, first.id, reason)).status).toBe(200);
    const afterAdmin = await QueueEntry.find({ panelId: panel._id }).sort({ position: 1 }).lean();
    expect(afterAdmin.map((e) => e.position)).toEqual([2, 3]);

    expect((await removeEntry(po, second.id, reason)).status).toBe(200);
    expect((await removeEntry(coordinator, third.id, reason)).status).toBe(200);

    const audits = await queueAudits({ entityId: first.id });
    expect(audits.some((a) => a.after === null && a.reason === reason.reason)).toBe(true);

    expect(await QueueEntry.countDocuments({ panelId: panel._id })).toBe(0);
    const readd = await addEntries(admin, panel._id, { studentIds: [String(students[0]._id)] });
    expect(readd.status).toBe(200);
  });

  it.each(['CalledToWaitingRoom', 'Ongoing', 'Completed', 'Absent'])(
    '%s entries give 409',
    async (status) => {
      const { drive, round, panel } = await seedPanel();
      const student = await createStudent();
      await makeApplication({ student, drive });
      const entry = await QueueEntry.create(
        buildQueueEntry({
          studentId: student._id,
          panelId: panel._id,
          roundId: round._id,
          driveId: drive._id,
          position: 1,
          status,
        })
      );
      expect((await removeEntry(admin, entry._id, reason)).status).toBe(409);
      expect(await QueueEntry.exists({ _id: entry._id })).toBeTruthy();
    }
  );

  it('reason missing or 4 characters gives 400', async () => {
    const { drive, round, panel } = await seedPanel();
    const student = await createStudent();
    await makeApplication({ student, drive });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 1,
      })
    );
    expect((await removeEntry(admin, entry._id, {})).status).toBe(400);
    expect((await removeEntry(admin, entry._id, { reason: 'abcd' })).status).toBe(400);
  });

  it('PO and coordinator outside scope, and a volunteer, get 403', async () => {
    const drive = await createDrive({
      level: 'university',
      targets: [targetFor(progAX), targetFor(progBX)],
    });
    const round = await createRound(drive);
    const panel = await createPanel(round, drive);
    const student = await createStudent(progBX);
    await makeApplication({ student, drive, prog: progBX });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 1,
      })
    );

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);

    expect((await removeEntry(po, entry._id, reason)).status).toBe(403);
    expect((await removeEntry(coordinator, entry._id, reason)).status).toBe(403);
    expect((await removeEntry(volunteer, entry._id, reason)).status).toBe(403);
  });

  it('two simultaneous removes give one 200 and one 409', async () => {
    const { drive, round, panel } = await seedPanel();
    const student = await createStudent();
    await makeApplication({ student, drive });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 1,
      })
    );
    const results = await Promise.all([
      removeEntry(admin, entry._id, reason),
      removeEntry(admin, entry._id, reason),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await QueueEntry.countDocuments({ _id: entry._id })).toBe(0);
  });

  it('missing id is 404 for admin and the same 403 for coordinator', async () => {
    const missing = new mongoose.Types.ObjectId();
    const coordinator = await createUser({ role: 'coordinator' });
    expect((await removeEntry(admin, missing, reason)).status).toBe(404);
    const first = await removeEntry(coordinator, missing, reason);
    const { panel } = await seedPanel();
    const student = await createStudent();
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: panel.roundId,
        driveId: panel.driveId,
        position: 1,
      })
    );
    const second = await removeEntry(coordinator, entry._id, reason);
    expect(first.status).toBe(403);
    expect(second.status).toBe(403);
    expect(first.body.message).toBe(second.body.message);
  });
});

describe('GET /api/interviews/panels/:id/board', () => {
  it('admin, PO and coordinator see ordered entries with staff fields; scope filters apply', async () => {
    const drive = await createDrive({
      level: 'university',
      targets: [targetFor(progAX), targetFor(progAY)],
    });
    const round = await createRound(drive);
    const panel = await createPanel(round, drive);
    const s1 = await createStudent(progAX, { name: 'Alpha Student' });
    const s2 = await createStudent(progAY, { name: 'Beta Student' });
    await makeApplication({ student: s1, drive, prog: progAX, enrollmentNo: 'ENRA1' });
    await makeApplication({ student: s2, drive, prog: progAY, enrollmentNo: 'ENRAY' });
    await addEntries(admin, panel._id, { studentIds: [String(s1._id), String(s2._id)] });

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });

    const adminBoard = await panelBoard(admin, panel._id);
    expect(adminBoard.status).toBe(200);
    expect(adminBoard.body.data.entries.map((e) => e.enrollmentNo)).toEqual(['ENRA1', 'ENRAY']);
    expect(adminBoard.body.data.entries[0]).toMatchObject({
      name: 'Alpha Student',
      studentId: String(s1._id),
      programmeName: 'Prog AX',
      position: 1,
    });
    expect(adminBoard.body.data.panel.round).toMatchObject({ name: 'Technical Round', mode: 'offline' });

    const poBoard = await panelBoard(po, panel._id);
    expect(poBoard.body.data.entries.map((e) => e.enrollmentNo)).toEqual(['ENRA1']);
    expect(poBoard.body.data.entries[0]).toHaveProperty('studentId');
    expect(poBoard.body.data.entries[0]).toHaveProperty('programmeName');

    const coordBoard = await panelBoard(coordinator, panel._id);
    expect(coordBoard.body.data.entries.map((e) => e.enrollmentNo)).toEqual(['ENRA1']);
  });

  it('listed volunteer with interview_rooms sees limited fields; others get 403', async () => {
    const { drive, panel } = await seedPanel();
    const student = await createStudent(progAX, { name: 'Vol View' });
    await makeApplication({ student, drive, enrollmentNo: 'VOL1' });
    await addEntries(admin, panel._id, { studentIds: [String(student._id)] });

    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);
    await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });

    const res = await panelBoard(volunteer, panel._id);
    expect(res.status).toBe(200);
    expect(res.body.data.entries).toHaveLength(1);
    expect(Object.keys(res.body.data.entries[0]).sort()).toEqual(
      ['enrollmentNo', 'id', 'name', 'position', 'status', 'updatedAt'].sort()
    );
    expect(res.body.data.entries[0]).toMatchObject({
      name: 'Vol View',
      enrollmentNo: 'VOL1',
      status: 'NotArrived',
      position: 1,
    });

    const notListed = await createUser({ role: 'volunteer' });
    await assign(notListed._id, drive._id);
    expect((await panelBoard(notListed, panel._id)).status).toBe(403);

    const deactivated = await createUser({ role: 'volunteer' });
    await assign(deactivated._id, drive._id, { active: false });
    await Panel.findByIdAndUpdate(panel._id, { $addToSet: { volunteerIds: deactivated._id } });
    expect((await panelBoard(deactivated, panel._id)).status).toBe(403);

    const wrongFn = await createUser({ role: 'volunteer' });
    await assign(wrongFn._id, drive._id, { functions: ['results_status'] });
    await Panel.findByIdAndUpdate(panel._id, { $addToSet: { volunteerIds: wrongFn._id } });
    expect((await panelBoard(wrongFn, panel._id)).status).toBe(403);

    const otherDrive = await createDeptDrive(deptA, progAX);
    const otherVol = await createUser({ role: 'volunteer' });
    await assign(otherVol._id, otherDrive._id);
    await Panel.findByIdAndUpdate(panel._id, { $addToSet: { volunteerIds: otherVol._id } });
    expect((await panelBoard(otherVol, panel._id)).status).toBe(403);

    const missing = new mongoose.Types.ObjectId();
    const missingRes = await panelBoard(volunteer, missing);
    expect(missingRes.status).toBe(403);
    expect(missingRes.body.message).toBe((await panelBoard(notListed, panel._id)).body.message);

    expect((await panelBoard(await createUser({ role: 'student' }), panel._id)).status).toBe(403);
  });
});

describe('GET /api/interviews/drives/:driveId/board', () => {
  it('returns rounds and panels with status counts; volunteer sees only their panels', async () => {
    const { drive, round, panel } = await seedPanel();
    const round2 = await createRound(drive, { name: 'HR Round', dateTime: new Date('2026-12-11T04:30:00.000Z') });
    const panel2 = await createPanel(round2, drive, { name: 'Panel B', room: 'Lab 2' });
    const students = await Promise.all([
      createStudent(),
      createStudent(),
      createStudent(),
      createStudent(),
      createStudent(),
    ]);
    await Promise.all(students.map((student) => makeApplication({ student, drive })));
    await addEntries(admin, panel._id, {
      studentIds: students.slice(0, 3).map((s) => String(s._id)),
    });
    await addEntries(admin, panel2._id, {
      studentIds: students.slice(3).map((s) => String(s._id)),
    });
    await QueueEntry.findOneAndUpdate(
      { studentId: students[0]._id },
      { $set: { status: 'CalledToWaitingRoom' } }
    );
    await QueueEntry.findOneAndUpdate({ studentId: students[1]._id }, { $set: { status: 'Ongoing' } });
    await QueueEntry.findOneAndUpdate({ studentId: students[2]._id }, { $set: { status: 'Completed' } });
    await QueueEntry.findOneAndUpdate({ studentId: students[3]._id }, { $set: { status: 'Absent' } });

    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);
    await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });

    const adminRes = await driveBoard(admin, drive._id);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.truncated).toBe(false);
    expect(adminRes.body.data.rounds).toHaveLength(2);
    expect(adminRes.body.data.rounds[0].round.name).toBe('Technical Round');
    expect(adminRes.body.data.rounds[0].panels[0].counts).toEqual({
      NotArrived: 0,
      CalledToWaitingRoom: 1,
      Ongoing: 1,
      Completed: 1,
      Absent: 0,
    });

    const volRes = await driveBoard(volunteer, drive._id);
    expect(volRes.status).toBe(200);
    const volPanelIds = volRes.body.data.rounds.flatMap((r) => r.panels.map((p) => String(p.panel.id)));
    expect(volPanelIds).toEqual([String(panel._id)]);

    const none = await createUser({ role: 'volunteer' });
    await assign(none._id, drive._id);
    expect((await driveBoard(none, drive._id)).status).toBe(403);

    expect((await driveBoard(poOther, drive._id)).status).toBe(403);
  });

  it('truncated is true when more than 1000 entries exist and caps at 1000', async () => {
    const { drive, round, panel } = await seedPanel();
    const docs = Array.from({ length: 1001 }, (_, i) =>
      buildQueueEntry({
        studentId: new mongoose.Types.ObjectId(),
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: i + 1,
        status: 'NotArrived',
      })
    );
    await QueueEntry.insertMany(docs);
    const res = await driveBoard(admin, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.truncated).toBe(true);
    const totalEntries = res.body.data.rounds.reduce(
      (sum, r) => sum + r.panels.reduce((s, p) => s + p.entries.length, 0),
      0
    );
    expect(totalEntries).toBe(1000);
  });

  it('query count stays small as panel count grows', async () => {
    const { drive, round } = await seedPanel();
    const panels = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        createPanel(round, drive, { name: `P${i}`, room: `R${i}` })
      )
    );
    for (const panel of panels) {
      const student = await createStudent();
      await makeApplication({ student, drive });
      await QueueEntry.create(
        buildQueueEntry({
          studentId: student._id,
          panelId: panel._id,
          roundId: round._id,
          driveId: drive._id,
          position: 1,
        })
      );
    }

    const panelSpy = jest.spyOn(Panel, 'find');
    const entrySpy = jest.spyOn(QueueEntry, 'find');
    const appSpy = jest.spyOn(Application, 'find');
    try {
      const res = await driveBoard(admin, drive._id);
      expect(res.status).toBe(200);
      expect(panelSpy).toHaveBeenCalledTimes(1);
      expect(entrySpy).toHaveBeenCalledTimes(1);
      expect(appSpy).toHaveBeenCalledTimes(1);
    } finally {
      panelSpy.mockRestore();
      entrySpy.mockRestore();
      appSpy.mockRestore();
    }
  });
});

describe('GET /api/interviews/mine', () => {
  it('student sees only own entries with queuePosition rules and no other student data', async () => {
    const { drive, round, panel } = await seedPanel();
    const other = await createStudent(progAX, { name: 'Other Person' });
    const sCompleted = await createStudent();
    const sAbsent = await createStudent();
    const sThird = await createStudent(progAX, { name: 'Myself Third' });
    const sFourth = await createStudent(progAX, { name: 'Myself Fourth' });
    await Promise.all(
      [other, sCompleted, sAbsent, sThird, sFourth].map((student, i) =>
        makeApplication({ student, drive, enrollmentNo: i === 0 ? 'OTHER9' : `ME${i}` })
      )
    );

    await QueueEntry.insertMany([
      buildQueueEntry({
        studentId: sCompleted._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 1,
        status: 'Completed',
      }),
      buildQueueEntry({
        studentId: sAbsent._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 2,
        status: 'Absent',
      }),
      buildQueueEntry({
        studentId: sThird._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 3,
        status: 'NotArrived',
      }),
      buildQueueEntry({
        studentId: sFourth._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 4,
        status: 'NotArrived',
      }),
      buildQueueEntry({
        studentId: other._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 5,
        status: 'NotArrived',
      }),
    ]);

    // Completed/Absent ignored: position 3 → queuePosition 1; position 4 → queuePosition 2
    const thirdRes = await myInterviews(sThird);
    expect(thirdRes.status).toBe(200);
    expect(thirdRes.body.data.items).toHaveLength(1);
    expect(thirdRes.body.data.items[0]).toMatchObject({
      status: 'NotArrived',
      queuePosition: 1,
      round: { name: 'Technical Round', mode: 'offline' },
      panel: { name: 'Panel A', room: 'Lab 1' },
      drive: { id: String(drive._id), companyName: 'Infosys', roleTitle: 'Engineer' },
    });

    const fourthRes = await myInterviews(sFourth);
    expect(fourthRes.body.data.items[0].queuePosition).toBe(2);

    const bodyText = JSON.stringify(thirdRes.body);
    expect(bodyText).not.toContain('Other Person');
    expect(bodyText).not.toContain('OTHER9');
    expect(bodyText).not.toContain('Myself Fourth');

    const doneEntry = await QueueEntry.findOne({ studentId: sThird._id });
    await QueueEntry.findByIdAndUpdate(doneEntry._id, { $set: { status: 'Completed' } });
    expect((await myInterviews(sThird)).body.data.items[0].queuePosition).toBeNull();

    await QueueEntry.findByIdAndUpdate(doneEntry._id, { $set: { status: 'Absent' } });
    expect((await myInterviews(sThird)).body.data.items[0].queuePosition).toBeNull();
  });

  it.each(['admin', 'po', 'coordinator', 'volunteer', 'training'])('%s gets 403', async (role) => {
    const actor = await createUser({ role });
    expect((await myInterviews(actor)).status).toBe(403);
  });
});

describe('QueueEntry unique index', () => {
  it('rejects a direct duplicate insert for the same round and student', async () => {
    const { drive, round, panel } = await seedPanel();
    const student = await createStudent();
    await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        position: 1,
      })
    );
    await expect(
      QueueEntry.create(
        buildQueueEntry({
          studentId: student._id,
          panelId: panel._id,
          roundId: round._id,
          driveId: drive._id,
          position: 2,
        })
      )
    ).rejects.toMatchObject({ code: 11000 });
  });
});
