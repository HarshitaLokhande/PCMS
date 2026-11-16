const request = require('supertest');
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
const Debarment = require('../src/models/Debarment');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const logger = require('../src/utils/logger');
const queuePipelineService = require('../src/services/queuePipelineService');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const {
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
const ROUND_NAME = 'Technical Round';

const patchStatus = (actor, id, body) =>
  request(app).patch(`/api/interviews/entries/${id}/status`).set(authHeader(actor)).send(body);

const recordRound = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/rounds`).set(authHeader(actor)).send(body);

const appAudits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, ...filter }).lean();

const queueAudits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED, ...filter }).lean();

let admin;
let deptA;
let catX;
let progAX;
let session;
let company;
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
      level: 'department',
      ownerDepartmentId: deptA._id,
      roleTitle: 'Engineer',
      packageLpa: 12.5,
      dates: currentDates(),
      targets: [targetFor(progAX)],
      ...overrides,
    })
  );

const createRound = (drive, overrides = {}) =>
  InterviewRound.create({
    driveId: drive._id,
    name: overrides.name || ROUND_NAME,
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

const seedScene = async ({
  appStatus = 'Shortlisted',
  entryStatus = 'CalledToWaitingRoom',
  rounds = [],
  statusHistory,
} = {}) => {
  const drive = await createDrive();
  const round = await createRound(drive);
  const panel = await createPanel(round, drive);
  const student = await createStudent(progAX, { name: 'Pipeline Student' });
  const application = await makeApplication({
    student,
    drive,
    status: appStatus,
    enrollmentNo: 'PL0001',
    rounds,
    ...(statusHistory ? { statusHistory } : {}),
  });
  const entry = await QueueEntry.create(
    buildQueueEntry({
      studentId: student._id,
      panelId: panel._id,
      roundId: round._id,
      driveId: drive._id,
      status: entryStatus,
      position: 1,
      updatedBy: admin._id,
    })
  );
  return { drive, round, panel, student, application, entry };
};

const createCoordinator = async (drive) => {
  const coordinator = await createUser({ role: 'coordinator' });
  await assign(coordinator._id, drive._id, {
    scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    functions: ['interview_rooms', 'movement_attendance', 'results_status'],
  });
  return coordinator;
};

const createVolunteer = async (drive, panel) => {
  const volunteer = await createUser({ role: 'volunteer' });
  await assign(volunteer._id, drive._id);
  await Panel.findByIdAndUpdate(panel._id, { $set: { volunteerIds: [volunteer._id] } });
  return volunteer;
};

const advanceTo = async (actor, entryId, statuses) => {
  for (const status of statuses) {
    const res = await patchStatus(actor, entryId, { status });
    expect(res.status).toBe(200);
  }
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
    Debarment.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  enrollmentSeq = 0;

  deptA = await Department.create(buildDepartment());
  catX = await Category.create(buildCategory());
  progAX = await Programme.create(
    buildProgramme({ departmentId: deptA._id, categoryId: catX._id, name: 'Prog AX' })
  );
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
});

describe('queue pipeline: Ongoing → InRound (D194, D204)', () => {
  it('moves Shortlisted to InRound with history note and audit; queue response stays 200', async () => {
    const { drive, round, application, entry } = await seedScene({ entryStatus: 'CalledToWaitingRoom' });
    const coordinator = await createCoordinator(drive);
    const historyBefore = (await Application.findById(application._id).lean()).statusHistory.length;

    const res = await patchStatus(coordinator, entry._id, { status: 'Ongoing' });
    expect(res.status).toBe(200);
    expect(res.body.data.entry.status).toBe('Ongoing');

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('InRound');
    expect(stored.statusHistory).toHaveLength(historyBefore + 1);
    expect(stored.statusHistory.at(-1)).toMatchObject({
      status: 'InRound',
      note: `Interview started: ${round.name}`,
    });
    expect(String(stored.statusHistory.at(-1).by)).toBe(String(coordinator._id));

    const audits = await appAudits({ entityId: application._id, reason: 'Interview started' });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      entityType: 'Application',
      reason: 'Interview started',
      before: { status: 'Shortlisted' },
      after: { status: 'InRound' },
    });
    expect(String(audits[0].actorId)).toBe(String(coordinator._id));
    expect(String(audits[0].driveId)).toBe(String(drive._id));
  });

  it('does nothing when already InRound, and nothing on Rejected/Selected/Withdrawn/NoShow/Applied', async () => {
    const error = jest.spyOn(logger, 'error');

    try {
      const inRound = await seedScene({
        appStatus: 'InRound',
        entryStatus: 'CalledToWaitingRoom',
        statusHistory: [
          { status: 'Applied', by: admin._id, at: new Date('2026-11-01T05:00:00Z') },
          { status: 'Shortlisted', by: admin._id, at: new Date('2026-11-02T05:00:00Z') },
          { status: 'InRound', by: admin._id, at: new Date('2026-11-03T05:00:00Z') },
        ],
      });
      const historyLen = inRound.application.statusHistory.length;
      const auditsBefore = await appAudits({ entityId: inRound.application._id });
      expect((await patchStatus(admin, inRound.entry._id, { status: 'Ongoing' })).status).toBe(200);
      const afterInRound = await Application.findById(inRound.application._id).lean();
      expect(afterInRound.status).toBe('InRound');
      expect(afterInRound.statusHistory).toHaveLength(historyLen);
      expect(await appAudits({ entityId: inRound.application._id })).toHaveLength(auditsBefore.length);

      for (const status of ['Rejected', 'Selected', 'Withdrawn', 'NoShow', 'Applied']) {
        const scene = await seedScene({ appStatus: status, entryStatus: 'CalledToWaitingRoom' });
        const before = await Application.findById(scene.application._id).lean();
        const appAuditCount = await AuditLog.countDocuments({
          action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
          entityId: scene.application._id,
        });
        expect((await patchStatus(admin, scene.entry._id, { status: 'Ongoing' })).status).toBe(200);
        const after = await Application.findById(scene.application._id).lean();
        expect(after.status).toBe(status);
        expect(after.statusHistory).toHaveLength(before.statusHistory.length);
        expect(after.rounds || []).toEqual(before.rounds || []);
        expect(
          await AuditLog.countDocuments({
            action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
            entityId: scene.application._id,
          })
        ).toBe(appAuditCount);
      }

      expect(error).not.toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});

describe('queue pipeline: Completed → Present (D194, D204)', () => {
  it('records Present after NotArrived → Called → Ongoing → Completed with audit before/after round', async () => {
    const { drive, round, application, entry } = await seedScene({ entryStatus: 'NotArrived' });
    const coordinator = await createCoordinator(drive);

    await advanceTo(coordinator, entry._id, ['CalledToWaitingRoom', 'Ongoing', 'Completed']);

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('InRound');
    expect(stored.rounds).toEqual([
      { name: round.name, attendance: 'Present', result: 'Pending' },
    ]);

    const audits = await appAudits({ entityId: application._id, reason: 'Interview completed' });
    expect(audits).toHaveLength(1);
    expect(audits[0].before).toEqual({ round: null });
    expect(audits[0].after).toEqual({
      round: { name: round.name, attendance: 'Present', result: 'Pending' },
    });
    expect(String(audits[0].actorId)).toBe(String(coordinator._id));
  });

  it('keeps a stored Cleared result, updates attendance in place, and a second complete does not duplicate', async () => {
    const { drive, round, application, entry, student } = await seedScene({
      appStatus: 'InRound',
      entryStatus: 'CalledToWaitingRoom',
      rounds: [{ name: ROUND_NAME, result: 'Cleared', attendance: 'NotRecorded' }],
      statusHistory: [
        { status: 'Applied', by: admin._id, at: new Date('2026-11-01T05:00:00Z') },
        { status: 'Shortlisted', by: admin._id, at: new Date('2026-11-02T05:00:00Z') },
        { status: 'InRound', by: admin._id, at: new Date('2026-11-03T05:00:00Z') },
      ],
    });
    const coordinator = await createCoordinator(drive);

    await advanceTo(coordinator, entry._id, ['Ongoing', 'Completed']);

    let stored = await Application.findById(application._id).lean();
    expect(stored.rounds).toHaveLength(1);
    expect(stored.rounds[0]).toMatchObject({
      name: round.name,
      attendance: 'Present',
      result: 'Cleared',
    });

    const completed = await QueueEntry.findById(entry._id).lean();
    await queuePipelineService.afterQueueChange({
      entry: completed,
      previousStatus: 'Ongoing',
      actor: { id: String(coordinator._id) },
    });

    stored = await Application.findById(application._id).lean();
    expect(stored.rounds).toHaveLength(1);
    expect(stored.rounds[0]).toMatchObject({
      name: round.name,
      attendance: 'Present',
      result: 'Cleared',
    });
    expect(String(stored.studentId)).toBe(String(student._id));
  });

  it('skips Completed on Rejected or Selected: no round entry, queue still 200', async () => {
    for (const status of ['Rejected', 'Selected']) {
      const { application, entry } = await seedScene({
        appStatus: status,
        entryStatus: 'Ongoing',
      });
      const beforeAudits = await appAudits({ entityId: application._id });
      const res = await patchStatus(admin, entry._id, { status: 'Completed' });
      expect(res.status).toBe(200);
      expect((await QueueEntry.findById(entry._id).lean()).status).toBe('Completed');
      const stored = await Application.findById(application._id).lean();
      expect(stored.status).toBe(status);
      expect(stored.rounds || []).toEqual([]);
      expect(await appAudits({ entityId: application._id })).toHaveLength(beforeAudits.length);
    }
  });
});

describe('queue pipeline: non-linking statuses', () => {
  it('Called, Absent, and Absent back to Called change no application or round and write no app audit', async () => {
    const called = await seedScene({ entryStatus: 'NotArrived' });
    const appBefore = await Application.findById(called.application._id).lean();
    const auditsBefore = await appAudits({ entityId: called.application._id });

    expect((await patchStatus(admin, called.entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(200);
    expect((await patchStatus(admin, called.entry._id, { status: 'Absent' })).status).toBe(200);
    expect((await patchStatus(admin, called.entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(200);

    const after = await Application.findById(called.application._id).lean();
    expect(after.status).toBe(appBefore.status);
    expect(after.rounds || []).toEqual(appBefore.rounds || []);
    expect(after.statusHistory).toHaveLength(appBefore.statusHistory.length);
    expect(await appAudits({ entityId: called.application._id })).toHaveLength(auditsBefore.length);
  });
});

describe('queue pipeline: failure isolation', () => {
  it('a throwing afterQueueChange still returns 200, keeps queue status and audit, logs name only', async () => {
    const { entry } = await seedScene({ entryStatus: 'CalledToWaitingRoom' });
    const failure = new Error('pipeline boom secret message');
    failure.name = 'PipelineBoomError';
    const spy = jest.spyOn(queuePipelineService, 'afterQueueChange').mockRejectedValueOnce(failure);
    const error = jest.spyOn(logger, 'error');

    try {
      const res = await patchStatus(admin, entry._id, { status: 'Ongoing' });
      expect(res.status).toBe(200);
      expect((await QueueEntry.findById(entry._id).lean()).status).toBe('Ongoing');

      const audits = await queueAudits({ entityId: entry._id });
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        before: { status: 'CalledToWaitingRoom' },
        after: { status: 'Ongoing' },
      });

      expect(error).toHaveBeenCalled();
      const flat = error.mock.calls.flat().map(String).join(' ');
      expect(flat).toContain('PipelineBoomError');
      expect(flat).not.toContain('pipeline boom secret message');
      for (const args of error.mock.calls) {
        expect(args).toEqual(['PipelineBoomError']);
      }
    } finally {
      spy.mockRestore();
      error.mockRestore();
    }
  });
});

describe('queue pipeline: volunteer actor', () => {
  it('a volunteer status update that triggers the steps audits with the volunteer as actor', async () => {
    const { drive, panel, round, application, entry } = await seedScene({
      entryStatus: 'CalledToWaitingRoom',
    });
    const volunteer = await createVolunteer(drive, panel);

    expect((await patchStatus(volunteer, entry._id, { status: 'Ongoing' })).status).toBe(200);
    const started = await appAudits({ entityId: application._id, reason: 'Interview started' });
    expect(started).toHaveLength(1);
    expect(String(started[0].actorId)).toBe(String(volunteer._id));

    expect((await patchStatus(volunteer, entry._id, { status: 'Completed' })).status).toBe(200);
    const completed = await appAudits({ entityId: application._id, reason: 'Interview completed' });
    expect(completed).toHaveLength(1);
    expect(String(completed[0].actorId)).toBe(String(volunteer._id));
    expect(completed[0].after.round).toMatchObject({
      name: round.name,
      attendance: 'Present',
      result: 'Pending',
    });
  });
});

describe('queue pipeline: Day 6 interaction', () => {
  it('after interview, Day 6 Cleared keeps Present; Day 6 Absent then queue Completed changes nothing', async () => {
    const { drive, round, application, entry } = await seedScene({ entryStatus: 'NotArrived' });
    const coordinator = await createCoordinator(drive);

    await advanceTo(coordinator, entry._id, ['CalledToWaitingRoom', 'Ongoing', 'Completed']);
    const afterInterview = await Application.findById(application._id).lean();
    expect(afterInterview.rounds).toEqual([
      { name: round.name, attendance: 'Present', result: 'Pending' },
    ]);

    const cleared = await recordRound(coordinator, application._id, {
      name: round.name,
      result: 'Cleared',
    });
    expect(cleared.status).toBe(200);
    expect((await Application.findById(application._id).lean()).rounds).toEqual([
      { name: round.name, attendance: 'Present', result: 'Cleared' },
    ]);

    const noShowScene = await seedScene({
      appStatus: 'InRound',
      entryStatus: 'Ongoing',
      statusHistory: [
        { status: 'Applied', by: admin._id, at: new Date('2026-11-01T05:00:00Z') },
        { status: 'Shortlisted', by: admin._id, at: new Date('2026-11-02T05:00:00Z') },
        { status: 'InRound', by: admin._id, at: new Date('2026-11-03T05:00:00Z') },
      ],
    });
    const noShowCoord = await createCoordinator(noShowScene.drive);
    const absent = await recordRound(noShowCoord, noShowScene.application._id, {
      name: noShowScene.round.name,
      attendance: 'Absent',
    });
    expect(absent.status).toBe(200);
    expect((await Application.findById(noShowScene.application._id).lean()).status).toBe('NoShow');

    const beforeComplete = await Application.findById(noShowScene.application._id).lean();
    const appAuditCount = await AuditLog.countDocuments({
      action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
      entityId: noShowScene.application._id,
    });
    expect((await patchStatus(admin, noShowScene.entry._id, { status: 'Completed' })).status).toBe(200);
    const afterComplete = await Application.findById(noShowScene.application._id).lean();
    expect(afterComplete.status).toBe('NoShow');
    expect(afterComplete.rounds).toEqual(beforeComplete.rounds);
    expect(
      await AuditLog.countDocuments({
        action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
        entityId: noShowScene.application._id,
      })
    ).toBe(appAuditCount);
  });
});
