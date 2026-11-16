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
const { QUEUE_TRANSITIONS } = require('../src/utils/transitions');
const { QUEUE_STATUSES } = require('../src/models/enums');
const notificationService = require('../src/services/notificationService');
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
const NOTE = 'Student called to waiting room';
const OWN_RECORD = 'You cannot change the status of your own record';

const patchStatus = (actor, id, body) =>
  request(app).patch(`/api/interviews/entries/${id}/status`).set(authHeader(actor)).send(body);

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
      eligibilityResult: { status: 'Eligible', reasons: [] },
      review: { status: 'NotRequired' },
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
        verified: true,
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

const seedEntry = async ({
  status = 'NotArrived',
  prog = progAX,
  student,
  driveOverrides = {},
  panelOverrides = {},
  entryOverrides = {},
} = {}) => {
  const drive = await createDeptDrive(deptA, progAX, driveOverrides);
  const round = await createRound(drive);
  const panel = await createPanel(round, drive, panelOverrides);
  const owner = student || (await createStudent(prog, { name: 'Queue Student' }));
  await makeApplication({ student: owner, drive, prog, enrollmentNo: 'QS0001' });
  const entry = await QueueEntry.create(
    buildQueueEntry({
      studentId: owner._id,
      panelId: panel._id,
      roundId: round._id,
      driveId: drive._id,
      status,
      position: 1,
      updatedBy: admin._id,
      ...entryOverrides,
    })
  );
  return { drive, round, panel, student: owner, entry };
};

const staffKeys = ['enrollmentNo', 'id', 'name', 'position', 'programmeName', 'status', 'studentId', 'updatedAt'];
const volunteerKeys = ['enrollmentNo', 'id', 'name', 'position', 'status', 'updatedAt'];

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

describe('QUEUE_TRANSITIONS (state_sequence.md)', () => {
  it('equals the documented map', () => {
    expect(QUEUE_TRANSITIONS).toEqual({
      NotArrived: ['CalledToWaitingRoom', 'Absent'],
      CalledToWaitingRoom: ['Ongoing', 'Absent'],
      Ongoing: ['Completed'],
      Absent: ['CalledToWaitingRoom'],
      Completed: [],
    });
  });
});

describe('PATCH /api/interviews/entries/:id/status happy paths (T-Q1)', () => {
  it('coordinator moves NotArrived → Called → Ongoing → Completed with audits and board fields', async () => {
    const { drive, panel, student, entry } = await seedEntry();
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });

    const steps = [
      { status: 'CalledToWaitingRoom', note: 'Please come in' },
      { status: 'Ongoing', note: 'Interview started' },
      { status: 'Completed', note: 'Interview finished' },
    ];
    let currentId = entry._id;
    for (const body of steps) {
      const res = await patchStatus(coordinator, currentId, body);
      expect(res.status).toBe(200);
      expect(Object.keys(res.body.data.entry).sort()).toEqual(staffKeys.sort());
      expect(res.body.data.entry).toMatchObject({
        status: body.status,
        position: 1,
        name: student.name,
        enrollmentNo: 'QS0001',
        studentId: String(student._id),
        programmeName: 'Prog AX',
      });
      currentId = res.body.data.entry.id;
    }

    const stored = await QueueEntry.findById(entry._id).lean();
    expect(stored.status).toBe('Completed');
    expect(String(stored.updatedBy)).toBe(String(coordinator._id));
    expect(stored).not.toHaveProperty('history');

    const audits = await queueAudits({ entityId: entry._id });
    expect(audits).toHaveLength(3);
    expect(audits.map((a) => a.before.status)).toEqual([
      'NotArrived',
      'CalledToWaitingRoom',
      'Ongoing',
    ]);
    expect(audits.map((a) => a.after.status)).toEqual([
      'CalledToWaitingRoom',
      'Ongoing',
      'Completed',
    ]);
    expect(audits.map((a) => a.reason)).toEqual(steps.map((s) => s.note));
    expect(audits.every((a) => String(a.actorId) === String(coordinator._id))).toBe(true);
    expect(audits.every((a) => a.entityType === 'QueueEntry')).toBe(true);
    expect(audits.every((a) => String(a.driveId) === String(drive._id))).toBe(true);
  });

  it('volunteer moves the same happy path and returns board keys without studentId/programmeName', async () => {
    const { drive, panel, entry } = await seedEntry();
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);
    await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });

    for (const status of ['CalledToWaitingRoom', 'Ongoing', 'Completed']) {
      const res = await patchStatus(volunteer, entry._id, { status, note: NOTE });
      expect(res.status).toBe(200);
      expect(Object.keys(res.body.data.entry).sort()).toEqual(volunteerKeys.sort());
      expect(res.body.data.entry).not.toHaveProperty('studentId');
      expect(res.body.data.entry).not.toHaveProperty('programmeName');
      expect(res.body.data.entry.status).toBe(status);
    }
    expect(String((await QueueEntry.findById(entry._id).lean()).updatedBy)).toBe(String(volunteer._id));
  });

  it('Called → Absent, NotArrived → Absent, and Absent → Called work', async () => {
    const called = await seedEntry({ status: 'CalledToWaitingRoom' });
    expect((await patchStatus(admin, called.entry._id, { status: 'Absent' })).status).toBe(200);
    expect((await QueueEntry.findById(called.entry._id).lean()).status).toBe('Absent');

    const notArrived = await seedEntry({ status: 'NotArrived' });
    expect((await patchStatus(admin, notArrived.entry._id, { status: 'Absent' })).status).toBe(200);

    const absent = await seedEntry({ status: 'Absent' });
    const back = await patchStatus(admin, absent.entry._id, { status: 'CalledToWaitingRoom', note: NOTE });
    expect(back.status).toBe(200);
    expect(back.body.data.entry.status).toBe('CalledToWaitingRoom');
  });
});

describe('PATCH /api/interviews/entries/:id/status transitions (T-Q4)', () => {
  it('every move not on QUEUE_TRANSITIONS gives 409', async () => {
    for (const from of QUEUE_STATUSES) {
      for (const to of QUEUE_STATUSES) {
        if ((QUEUE_TRANSITIONS[from] || []).includes(to)) continue;
        const { entry } = await seedEntry({ status: from });
        const beforeAudits = await queueAudits({ entityId: entry._id });
        const res = await patchStatus(admin, entry._id, { status: to });
        expect(res.status).toBe(409);
        expect((await QueueEntry.findById(entry._id).lean()).status).toBe(from);
        expect(await queueAudits({ entityId: entry._id })).toHaveLength(beforeAudits.length);
      }
    }
  });
});

describe('PATCH /api/interviews/entries/:id/status notifications', () => {
  it('Called notifies once with round, panel and room; other statuses send none', async () => {
    const { round, panel, student, entry } = await seedEntry({ status: 'NotArrived' });

    const called = await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom' });
    expect(called.status).toBe(200);
    const notes = await Notification.find({ userId: student._id, type: 'queue_status' }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain(round.name);
    expect(notes[0].message).toContain(panel.name);
    expect(notes[0].message).toContain(panel.room);
    expect(notes[0].message).toContain('Infosys');

    expect((await patchStatus(admin, entry._id, { status: 'Ongoing' })).status).toBe(200);
    expect((await patchStatus(admin, entry._id, { status: 'Completed' })).status).toBe(200);
    expect(await Notification.countDocuments({ userId: student._id, type: 'queue_status' })).toBe(1);

    const absentSeed = await seedEntry({ status: 'CalledToWaitingRoom' });
    expect((await patchStatus(admin, absentSeed.entry._id, { status: 'Absent' })).status).toBe(200);
    expect(
      await Notification.countDocuments({ userId: absentSeed.student._id, type: 'queue_status' })
    ).toBe(0);
  });

  it('a failing notification still gives 200', async () => {
    const { entry } = await seedEntry({ status: 'NotArrived' });
    const spy = jest
      .spyOn(notificationService, 'notify')
      .mockRejectedValue(Object.assign(new Error('boom'), { name: 'NotifyBoom' }));

    const res = await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom' });
    expect(res.status).toBe(200);
    expect((await QueueEntry.findById(entry._id).lean()).status).toBe('CalledToWaitingRoom');
    spy.mockRestore();
  });
});

describe('PATCH /api/interviews/entries/:id/status access (T-Q2, T-Q5)', () => {
  it('volunteer of another panel, bad assignments, and scope refusals give 403', async () => {
    const { drive, panel, entry } = await seedEntry();
    const otherPanel = await createPanel(await createRound(drive, { name: 'Other Round' }), drive, {
      name: 'Panel B',
      room: 'Lab 2',
    });

    const otherVol = await createUser({ role: 'volunteer' });
    await assign(otherVol._id, drive._id);
    await Panel.findByIdAndUpdate(otherPanel._id, { $set: { volunteerIds: [otherVol._id] } });
    expect((await patchStatus(otherVol, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);

    const listed = await createUser({ role: 'volunteer' });
    await Panel.findByIdAndUpdate(panel._id, { $addToSet: { volunteerIds: listed._id } });

    await assign(listed._id, drive._id, { active: false });
    expect((await patchStatus(listed, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);

    await CoordinatorAssignment.deleteMany({ userId: listed._id });
    await assign(listed._id, drive._id, { functions: ['results_status'] });
    expect((await patchStatus(listed, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);

    await CoordinatorAssignment.deleteMany({ userId: listed._id });
    const otherDrive = await createDeptDrive(deptA, progAX);
    await assign(listed._id, otherDrive._id);
    expect((await patchStatus(listed, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);
  });

  it('coordinator without interview_rooms, unassigned, or out of student scope gives 403', async () => {
    const { drive, entry } = await seedEntry();

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(wrongFn._id, drive._id, {
      functions: ['results_status'],
      scope: { departmentId: deptA._id, categoryId: catX._id },
    });
    expect((await patchStatus(wrongFn, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);

    const unassigned = await createUser({ role: 'coordinator' });
    expect((await patchStatus(unassigned, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);

    const outScope = await createUser({ role: 'coordinator' });
    await assign(outScope._id, drive._id, {
      scope: { departmentId: deptB._id, categoryId: catX._id, programmeIds: [progBX._id] },
    });
    expect((await patchStatus(outScope, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);
  });

  it('PO of another department 403, PO in scope 200, admin 200; student and training 403', async () => {
    const { entry } = await seedEntry();
    expect((await patchStatus(poOther, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);
    expect((await patchStatus(po, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(200);

    const again = await seedEntry({ status: 'NotArrived' });
    expect((await patchStatus(admin, again.entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(200);

    const student = await createUser({ role: 'student' });
    const training = await createUser({ role: 'training' });
    expect((await patchStatus(student, again.entry._id, { status: 'Ongoing' })).status).toBe(403);
    expect((await patchStatus(training, again.entry._id, { status: 'Ongoing' })).status).toBe(403);
  });

  it('missing and forbidden entries share the same 403 for volunteer, coordinator and PO; admin gets 404', async () => {
    const { drive, panel, entry } = await seedEntry();
    const missing = new mongoose.Types.ObjectId();

    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);
    await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });

    const otherVol = await createUser({ role: 'volunteer' });
    await assign(otherVol._id, drive._id);

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });
    const outCoord = await createUser({ role: 'coordinator' });
    await assign(outCoord._id, drive._id, {
      scope: { departmentId: deptB._id, categoryId: catX._id, programmeIds: [progBX._id] },
    });

    for (const [actor, forbiddenEntry] of [
      [volunteer, otherVol],
      [coordinator, outCoord],
      [po, poOther],
    ]) {
      const missingRes = await patchStatus(actor, missing, { status: 'CalledToWaitingRoom' });
      const forbiddenRes = await patchStatus(forbiddenEntry, entry._id, { status: 'CalledToWaitingRoom' });
      expect(missingRes.status).toBe(403);
      expect(forbiddenRes.status).toBe(403);
      expect(missingRes.body.message).toBe(forbiddenRes.body.message);
    }

    expect((await patchStatus(admin, missing, { status: 'CalledToWaitingRoom' })).status).toBe(404);
  });

  it('volunteer or coordinator who is the entry student gets 403 and nothing changes (T-Q5)', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const round = await createRound(drive);
    const panel = await createPanel(round, drive);

    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
      name: 'Self Volunteer',
    });
    await assign(volunteer._id, drive._id);
    await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });
    await makeApplication({ student: volunteer, drive, prog: progAX, enrollmentNo: 'SELFV' });
    const volEntry = await QueueEntry.create(
      buildQueueEntry({
        studentId: volunteer._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        status: 'NotArrived',
        position: 1,
      })
    );
    const volRes = await patchStatus(volunteer, volEntry._id, { status: 'CalledToWaitingRoom', note: NOTE });
    expect(volRes.status).toBe(403);
    expect(volRes.body.message).toMatch(/own record/i);
    expect((await QueueEntry.findById(volEntry._id).lean()).status).toBe('NotArrived');
    expect(await queueAudits({ entityId: volEntry._id })).toHaveLength(0);

    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: catX._id,
      name: 'Self Coord',
    });
    await assign(coordinator._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });
    await makeApplication({ student: coordinator, drive, prog: progAX, enrollmentNo: 'SELFC' });
    const coordEntry = await QueueEntry.create(
      buildQueueEntry({
        studentId: coordinator._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        status: 'NotArrived',
        position: 2,
      })
    );
    const coordRes = await patchStatus(coordinator, coordEntry._id, {
      status: 'CalledToWaitingRoom',
      note: NOTE,
    });
    expect(coordRes.status).toBe(403);
    expect(coordRes.body.message).toBe(OWN_RECORD);
    expect((await QueueEntry.findById(coordEntry._id).lean()).status).toBe('NotArrived');
    expect(await queueAudits({ entityId: coordEntry._id })).toHaveLength(0);
  });
});

describe('PATCH /api/interviews/entries/:id/status drive state', () => {
  it('Open, Closed and Completed drives give 409', async () => {
    for (const status of ['Open', 'Closed', 'Completed']) {
      const { entry } = await seedEntry({
        driveOverrides: { status, ...(status === 'Open' ? {} : { criteriaLocked: true }) },
      });
      const res = await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom' });
      expect(res.status).toBe(409);
      expect((await QueueEntry.findById(entry._id).lean()).status).toBe('NotArrived');
      expect(await queueAudits({ entityId: entry._id })).toHaveLength(0);
    }
  });

  it('an Open drive whose deadline has passed is closed by the lazy check and still gives 409', async () => {
    const now = Date.now();
    const { drive, entry } = await seedEntry({
      driveOverrides: {
        status: 'Open',
        dates: currentDates({
          registrationOpensAt: new Date(now - 3 * DAY),
          registrationClosesAt: new Date(now - HOUR),
        }),
      },
    });
    const res = await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom' });
    expect(res.status).toBe(409);
    expect((await Drive.findById(drive._id).lean()).status).toBe('Closed');
    expect((await QueueEntry.findById(entry._id).lean()).status).toBe('NotArrived');
  });
});

describe('PATCH /api/interviews/entries/:id/status concurrency (T-Q3)', () => {
  it('two simultaneous different updates give one 200 and one 409; stored status matches the 200', async () => {
    const { entry } = await seedEntry({ status: 'CalledToWaitingRoom' });
    const [res1, res2] = await Promise.all([
      patchStatus(admin, entry._id, { status: 'Ongoing', note: NOTE }),
      patchStatus(admin, entry._id, { status: 'Absent', note: NOTE }),
    ]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const winner = res1.status === 200 ? res1 : res2;
    const stored = await QueueEntry.findById(entry._id).lean();
    expect(stored.status).toBe(winner.body.data.entry.status);
    expect(['Ongoing', 'Absent']).toContain(stored.status);
    expect(await queueAudits({ entityId: entry._id })).toHaveLength(1);
  });

  it('two identical simultaneous requests give one 200 and one 409', async () => {
    const { entry } = await seedEntry({ status: 'CalledToWaitingRoom' });
    const results = await Promise.all([
      patchStatus(admin, entry._id, { status: 'Ongoing', note: NOTE }),
      patchStatus(admin, entry._id, { status: 'Ongoing', note: NOTE }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await QueueEntry.findById(entry._id).lean()).status).toBe('Ongoing');
    expect(await queueAudits({ entityId: entry._id })).toHaveLength(1);
  });
});

describe('PATCH /api/interviews/entries/:id/status validation', () => {
  it('rejects unknown status, empty body, unknown field and bad note lengths', async () => {
    const { entry } = await seedEntry();
    expect((await patchStatus(admin, entry._id, { status: 'Waiting' })).status).toBe(400);
    expect((await patchStatus(admin, entry._id, {})).status).toBe(400);
    expect((await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom', extra: true })).status).toBe(
      400
    );
    expect((await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom', note: 'abcd' })).status).toBe(
      400
    );
    expect(
      (await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom', note: 'x'.repeat(501) })).status
    ).toBe(400);
  });

  it('studentId or position in the body is rejected by the strict schema', async () => {
    const { entry } = await seedEntry();
    const withStudent = await patchStatus(admin, entry._id, {
      status: 'CalledToWaitingRoom',
      studentId: String(oid()),
    });
    const withPosition = await patchStatus(admin, entry._id, {
      status: 'CalledToWaitingRoom',
      position: 99,
    });
    expect(withStudent.status).toBe(400);
    expect(withPosition.status).toBe(400);
    expect((await QueueEntry.findById(entry._id).lean()).status).toBe('NotArrived');
  });
});

describe('PATCH /api/interviews/entries/:id/status response shape and audit', () => {
  it('staff response includes studentId and programmeName; volunteer response does not', async () => {
    const { drive, panel, entry } = await seedEntry();
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);
    await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });

    const staff = await patchStatus(po, entry._id, { status: 'CalledToWaitingRoom' });
    expect(staff.status).toBe(200);
    expect(staff.body.data.entry).toHaveProperty('studentId');
    expect(staff.body.data.entry).toHaveProperty('programmeName', 'Prog AX');

    const next = await seedEntry({ status: 'NotArrived' });
    await assign(volunteer._id, next.drive._id);
    await Panel.findByIdAndUpdate(next.panel._id, { $set: { volunteerIds: [volunteer._id] } });
    const vol = await patchStatus(volunteer, next.entry._id, { status: 'CalledToWaitingRoom' });
    expect(vol.status).toBe(200);
    expect(vol.body.data.entry).not.toHaveProperty('studentId');
    expect(vol.body.data.entry).not.toHaveProperty('programmeName');
  });

  it('writes exactly one audit per success and none on failure; entry has no history', async () => {
    const { entry } = await seedEntry({ status: 'Ongoing' });
    const fail = await patchStatus(admin, entry._id, { status: 'Absent' });
    expect(fail.status).toBe(409);
    expect(await queueAudits({ entityId: entry._id })).toHaveLength(0);

    const okRes = await patchStatus(admin, entry._id, { status: 'Completed', note: NOTE });
    expect(okRes.status).toBe(200);
    expect(await queueAudits({ entityId: entry._id })).toHaveLength(1);
    const stored = await QueueEntry.findById(entry._id).lean();
    expect(stored.history).toBeUndefined();
  });
});
