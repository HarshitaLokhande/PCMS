const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const InterviewRound = require('../src/models/InterviewRound');
const Panel = require('../src/models/Panel');
const QueueEntry = require('../src/models/QueueEntry');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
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
  buildCoordinatorAssignment,
  buildPanel,
  buildQueueEntry,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const postRound = (actor, body) =>
  request(app).post('/api/interviews/rounds').set(authHeader(actor)).send(body);
const patchRound = (actor, id, body) =>
  request(app).patch(`/api/interviews/rounds/${id}`).set(authHeader(actor)).send(body);
const listRounds = (actor, query = {}) =>
  request(app).get('/api/interviews/rounds').query(query).set(authHeader(actor));
const postPanel = (actor, body) =>
  request(app).post('/api/interviews/panels').set(authHeader(actor)).send(body);
const patchPanel = (actor, id, body) =>
  request(app).patch(`/api/interviews/panels/${id}`).set(authHeader(actor)).send(body);
const listPanels = (actor, query = {}) =>
  request(app).get('/api/interviews/panels').query(query).set(authHeader(actor));

const roundAudits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.INTERVIEW_ROUND_CHANGED, ...filter }).lean();
const panelAudits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.PANEL_CHANGED, ...filter }).lean();
const processAudits = (driveId) =>
  AuditLog.find({ action: AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, entityId: driveId }).lean();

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
      status: 'Closed',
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

const roundBody = (driveId, overrides = {}) => ({
  driveId: String(driveId),
  name: 'Technical Round',
  mode: 'offline',
  dateTime: '2026-12-10T10:00',
  ...overrides,
});

const panelBody = (roundId, overrides = {}) => ({
  roundId: String(roundId),
  name: 'Panel A',
  room: 'Lab 1',
  ...overrides,
});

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

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Company.init(),
    Drive.init(),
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
  po = await createUser({ role: 'po', departmentId: deptA._id, categoryId: catX._id });
  poOther = await createUser({ role: 'po', departmentId: deptB._id, categoryId: catX._id });
});

describe('POST /api/interviews/rounds create', () => {
  it('admin creates a round on a Closed drive, audits, and moves the drive to InProgress', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const res = await postRound(admin, roundBody(drive._id));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      driveId: String(drive._id),
      name: 'Technical Round',
      mode: 'offline',
      createdBy: String(admin._id),
    });
    expect(res.body.data.dateTime).toBe('2026-12-10T04:30:00.000Z');

    const [auditEntry] = await roundAudits({ entityId: res.body.data.id });
    expect(auditEntry).toMatchObject({
      actorId: admin._id,
      entityType: 'InterviewRound',
      driveId: drive._id,
      before: null,
    });
    expect(auditEntry.after).toMatchObject({ name: 'Technical Round', mode: 'offline' });

    const updated = await Drive.findById(drive._id).lean();
    expect(updated.status).toBe('InProgress');
    expect(await processAudits(drive._id)).toHaveLength(1);
  });

  it('creating on an InProgress drive does not add a second DRIVE_PROCESS_STARTED entry', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const first = await postRound(admin, roundBody(drive._id, { name: 'Round 1' }));
    expect(first.status).toBe(201);
    expect(await processAudits(drive._id)).toHaveLength(0);

    const second = await postRound(admin, roundBody(drive._id, { name: 'Round 2', dateTime: '2026-12-11T10:00' }));
    expect(second.status).toBe(201);
    expect(await processAudits(drive._id)).toHaveLength(0);
    expect(await InterviewRound.countDocuments({ driveId: drive._id })).toBe(2);
  });

  it('stores IST without offset as UTC and keeps an explicit +00:00 value', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const ist = await postRound(admin, roundBody(drive._id, { name: 'IST', dateTime: '2026-12-10T10:00' }));
    expect(ist.status).toBe(201);
    expect(ist.body.data.dateTime).toBe('2026-12-10T04:30:00.000Z');

    const utc = await postRound(
      admin,
      roundBody(drive._id, { name: 'UTC', dateTime: '2026-12-10T10:00:00+00:00' })
    );
    expect(utc.status).toBe(201);
    expect(utc.body.data.dateTime).toBe('2026-12-10T10:00:00.000Z');
  });
});

describe('POST /api/interviews/rounds create errors', () => {
  it.each(['Open', 'Draft', 'Completed'])('rejects a %s drive with 409', async (status) => {
    const drive = await createDrive({
      status,
      ...(status === 'Draft' ? { publishedAt: undefined, criteriaLocked: false } : {}),
    });
    const res = await postRound(admin, roundBody(drive._id));
    expect(res.status).toBe(409);
    expect(await InterviewRound.countDocuments({ driveId: drive._id })).toBe(0);
  });

  it('closes an Open drive whose deadline has passed and then accepts the round', async () => {
    const now = Date.now();
    const drive = await createDrive({
      status: 'Open',
      dates: currentDates({
        registrationOpensAt: new Date(now - 3 * DAY),
        registrationClosesAt: new Date(now - HOUR),
      }),
    });
    const res = await postRound(admin, roundBody(drive._id));
    expect(res.status).toBe(201);
    const updated = await Drive.findById(drive._id).lean();
    expect(updated.status).toBe('InProgress');
    expect(await processAudits(drive._id)).toHaveLength(1);
  });

  it('rejects duplicate names including different case and surrounding spaces', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    expect((await postRound(admin, roundBody(drive._id, { name: 'HR Round' }))).status).toBe(201);

    const same = await postRound(admin, roundBody(drive._id, { name: 'HR Round' }));
    expect(same.status).toBe(409);

    const differentCase = await postRound(admin, roundBody(drive._id, { name: 'hr round' }));
    expect(differentCase.status).toBe(409);

    const spaced = await postRound(admin, roundBody(drive._id, { name: '  HR Round  ' }));
    expect(spaced.status).toBe(409);
  });

  it('two simultaneous creates with the same name give one 201 and one 409', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const body = roundBody(drive._id, { name: 'Race Round' });
    const results = await Promise.all([postRound(admin, body), postRound(admin, body)]);
    const statuses = results.map((res) => res.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await InterviewRound.countDocuments({ driveId: drive._id, name: 'Race Round' })).toBe(1);
  });

  it('rejects bad mode, empty name, long name, bad date, unknown field and missing driveId', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const driveId = String(drive._id);

    expect((await postRound(admin, roundBody(driveId, { mode: 'onsite' }))).status).toBe(400);
    expect((await postRound(admin, roundBody(driveId, { name: '' }))).status).toBe(400);
    expect((await postRound(admin, roundBody(driveId, { name: 'x'.repeat(101) }))).status).toBe(400);
    expect((await postRound(admin, roundBody(driveId, { dateTime: '2026-12-10' }))).status).toBe(400);
    expect((await postRound(admin, { ...roundBody(driveId), createdBy: String(admin._id) })).status).toBe(400);
    expect((await postRound(admin, { name: 'X', mode: 'online', dateTime: '2026-12-10T10:00' })).status).toBe(400);
  });
});

describe('PATCH /api/interviews/rounds/:id', () => {
  it('updates mode, date and location with before/after audit and can clear location', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const created = await postRound(
      admin,
      roundBody(drive._id, { location: 'Hall A', dateTime: '2026-12-10T10:00' })
    );
    const id = created.body.data.id;

    const res = await patchRound(admin, id, {
      mode: 'hybrid',
      dateTime: '2026-12-11T14:00',
      location: 'Hall B',
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      mode: 'hybrid',
      location: 'Hall B',
      dateTime: '2026-12-11T08:30:00.000Z',
    });

    const entry = await AuditLog.findOne({
      action: AUDIT_ACTIONS.INTERVIEW_ROUND_CHANGED,
      entityId: id,
      before: { $ne: null },
    }).lean();
    expect(entry.before).toMatchObject({
      mode: 'offline',
      location: 'Hall A',
    });
    expect(new Date(entry.before.dateTime).toISOString()).toBe('2026-12-10T04:30:00.000Z');
    expect(entry.after).toMatchObject({ mode: 'hybrid', location: 'Hall B' });

    const cleared = await patchRound(admin, id, { location: '' });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.location).toBeNull();
  });

  it('renames when there are no queue entries and rejects rename when there are', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const created = await postRound(admin, roundBody(drive._id, { name: 'Old Name' }));
    const id = created.body.data.id;

    expect((await patchRound(admin, id, { name: 'New Name' })).status).toBe(200);

    const panel = await Panel.create(
      buildPanel({
        roundId: id,
        driveId: drive._id,
        createdBy: admin._id,
      })
    );
    await QueueEntry.create(
      buildQueueEntry({
        panelId: panel._id,
        roundId: id,
        driveId: drive._id,
        studentId: oid(),
        position: 1,
      })
    );

    const blocked = await patchRound(admin, id, { name: 'Another Name' });
    expect(blocked.status).toBe(409);
  });

  it('rejects rename to an existing name, empty body, Completed drive, and concurrent edits', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const first = await postRound(admin, roundBody(drive._id, { name: 'Alpha' }));
    const second = await postRound(admin, roundBody(drive._id, { name: 'Beta', dateTime: '2026-12-12T10:00' }));

    expect((await patchRound(admin, second.body.data.id, { name: 'alpha' })).status).toBe(409);
    expect((await patchRound(admin, first.body.data.id, {})).status).toBe(400);

    const results = await Promise.all([
      patchRound(admin, first.body.data.id, { mode: 'online' }),
      patchRound(admin, first.body.data.id, { mode: 'hybrid' }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);

    await Drive.updateOne({ _id: drive._id }, { $set: { status: 'Completed' } });
    expect((await patchRound(admin, first.body.data.id, { location: 'X' })).status).toBe(409);
  });
});

describe('access for rounds and panels', () => {
  const allRoutes = async (actor, { drive, round, panel }) => [
    await postRound(actor, roundBody(drive._id, { name: `R-${actor.role}-${Date.now()}` })),
    await listRounds(actor, { driveId: String(drive._id) }),
    await patchRound(actor, round.id, { mode: 'online' }),
    await postPanel(actor, panelBody(round.id, { name: `P-${actor.role}-${Date.now()}` })),
    await listPanels(actor, { driveId: String(drive._id) }),
    await patchPanel(actor, panel.id, { room: 'Room Z' }),
  ];

  it('PO who can see the drive may create; PO who cannot gets 403', async () => {
    const visible = await createDeptDrive(deptA, progAX, { status: 'InProgress' });
    const hidden = await createDeptDrive(deptB, progBX, { status: 'InProgress' });

    expect((await postRound(po, roundBody(visible._id, { name: 'PO Round' }))).status).toBe(201);
    expect((await postRound(po, roundBody(hidden._id, { name: 'Hidden' }))).status).toBe(403);
    expect((await postRound(poOther, roundBody(visible._id, { name: 'Other PO' }))).status).toBe(403);
  });

  it('coordinator with interview_rooms may create; others get 403', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const otherDrive = await createDrive({ status: 'InProgress' });

    const withRooms = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const withoutRooms = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const unassigned = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const otherDriveCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });

    await assign(withRooms._id, drive._id, { functions: ['interview_rooms'] });
    await assign(withoutRooms._id, drive._id, { functions: ['results_status'] });
    await assign(otherDriveCoord._id, otherDrive._id, { functions: ['interview_rooms'] });

    expect((await postRound(withRooms, roundBody(drive._id, { name: 'Coord Round' }))).status).toBe(201);
    expect((await postRound(withoutRooms, roundBody(drive._id, { name: 'No Fn' }))).status).toBe(403);
    expect((await postRound(unassigned, roundBody(drive._id, { name: 'None' }))).status).toBe(403);
    expect((await postRound(otherDriveCoord, roundBody(drive._id, { name: 'Wrong Drive' }))).status).toBe(403);
  });

  it('unassigned coordinator gets the same 403 for missing and existing drive, round and panel', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const roundRes = await postRound(admin, roundBody(drive._id));
    const panelRes = await postPanel(admin, panelBody(roundRes.body.data.id));
    const unassigned = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const missingId = String(oid());

    const missingDrive = await postRound(unassigned, roundBody(missingId));
    const existingDrive = await postRound(unassigned, roundBody(drive._id, { name: 'Blocked' }));
    expect(missingDrive.status).toBe(403);
    expect(existingDrive.status).toBe(403);
    expect(missingDrive.body).toEqual(existingDrive.body);

    const missingRound = await patchRound(unassigned, missingId, { mode: 'online' });
    const existingRound = await patchRound(unassigned, roundRes.body.data.id, { mode: 'online' });
    expect(missingRound.status).toBe(403);
    expect(existingRound.status).toBe(403);
    expect(missingRound.body).toEqual(existingRound.body);

    const missingPanel = await patchPanel(unassigned, missingId, { room: 'X' });
    const existingPanel = await patchPanel(unassigned, panelRes.body.data.id, { room: 'X' });
    expect(missingPanel.status).toBe(403);
    expect(existingPanel.status).toBe(403);
    expect(missingPanel.body).toEqual(existingPanel.body);
  });

  it('admin gets 404 for missing ids', async () => {
    const missingId = String(oid());
    expect((await patchRound(admin, missingId, { mode: 'online' })).status).toBe(404);
    expect((await patchPanel(admin, missingId, { room: 'X' })).status).toBe(404);
    expect((await postRound(admin, roundBody(missingId))).status).toBe(404);
  });

  it('student, volunteer and training get 403 on every route', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const roundRes = await postRound(admin, roundBody(drive._id));
    const panelRes = await postPanel(admin, panelBody(roundRes.body.data.id));
    const round = roundRes.body.data;
    const panel = panelRes.body.data;

    const student = await createUser({ role: 'student', departmentId: deptA._id });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const training = await createUser({ role: 'training' });

    for (const actor of [student, volunteer, training]) {
      const responses = await allRoutes(actor, { drive, round, panel });
      for (const res of responses) expect(res.status).toBe(403);
    }
  });
});

describe('panels', () => {
  it('creates with and without volunteers, audits, notifies, copies driveId and sets createdBy', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const round = (await postRound(admin, roundBody(drive._id))).body.data;
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      name: 'Vol One',
    });
    await assign(volunteer._id, drive._id);

    const withVol = await postPanel(
      admin,
      panelBody(round.id, { volunteerIds: [String(volunteer._id)] })
    );
    expect(withVol.status).toBe(201);
    expect(withVol.body.data).toMatchObject({
      roundId: round.id,
      driveId: String(drive._id),
      name: 'Panel A',
      room: 'Lab 1',
      volunteerIds: [String(volunteer._id)],
    });

    const [auditEntry] = await panelAudits({ entityId: withVol.body.data.id });
    expect(auditEntry.before).toBeNull();
    expect(auditEntry.after).toMatchObject({
      name: 'Panel A',
      room: 'Lab 1',
      volunteerIds: [volunteer._id],
    });

    const notes = await Notification.find({ userId: volunteer._id, type: 'assignment' }).lean();
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain('Panel A');
    expect(notes[0].message).toContain('Lab 1');
    expect(notes[0].message).toContain(round.name);

    const stored = await Panel.findById(withVol.body.data.id).lean();
    expect(String(stored.createdBy)).toBe(String(admin._id));
    expect(String(stored.driveId)).toBe(String(drive._id));

    const without = await postPanel(admin, panelBody(round.id, { name: 'Panel B', room: 'Lab 2' }));
    expect(without.status).toBe(201);
    expect(without.body.data.volunteerIds).toEqual([]);
  });

  it('rejects invalid volunteers and creates nothing', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const otherDrive = await createDrive({ status: 'InProgress' });
    const round = (await postRound(admin, roundBody(drive._id))).body.data;

    const good = await createUser({ role: 'volunteer', departmentId: deptA._id });
    await assign(good._id, drive._id);

    const noAssignment = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const wrongFn = await createUser({ role: 'volunteer', departmentId: deptA._id });
    await assign(wrongFn._id, drive._id, { functions: ['results_status'] });
    const deactivated = await createUser({ role: 'volunteer', departmentId: deptA._id });
    await assign(deactivated._id, drive._id, { active: false });
    const otherDriveVol = await createUser({ role: 'volunteer', departmentId: deptA._id });
    await assign(otherDriveVol._id, otherDrive._id);
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    await assign(coordinator._id, drive._id);
    const inactive = await createUser({ role: 'volunteer', departmentId: deptA._id, active: false });
    await assign(inactive._id, drive._id);

    const cases = [
      [String(noAssignment._id)],
      [String(wrongFn._id)],
      [String(deactivated._id)],
      [String(otherDriveVol._id)],
      [String(coordinator._id)],
      [String(inactive._id)],
      [String(good._id), String(good._id)],
      Array.from({ length: 21 }, () => String(oid())),
    ];

    for (const volunteerIds of cases) {
      const before = await Panel.countDocuments({ roundId: round.id });
      const res = await postPanel(admin, panelBody(round.id, { name: `Bad ${before}`, volunteerIds }));
      expect(res.status).toBe(400);
      expect(await Panel.countDocuments({ roundId: round.id })).toBe(before);
    }
  });

  it('update replaces volunteers, notifies only newly added, and updates name and room', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const round = (await postRound(admin, roundBody(drive._id))).body.data;
    const v1 = await createUser({ role: 'volunteer', departmentId: deptA._id, name: 'First' });
    const v2 = await createUser({ role: 'volunteer', departmentId: deptA._id, name: 'Second' });
    const v3 = await createUser({ role: 'volunteer', departmentId: deptA._id, name: 'Third' });
    await Promise.all([assign(v1._id, drive._id), assign(v2._id, drive._id), assign(v3._id, drive._id)]);

    const created = await postPanel(
      admin,
      panelBody(round.id, { volunteerIds: [String(v1._id), String(v2._id)] })
    );
    const id = created.body.data.id;
    await Notification.deleteMany({});

    const res = await patchPanel(admin, id, {
      name: 'Panel Renamed',
      room: 'Lab 9',
      volunteerIds: [String(v2._id), String(v3._id)],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      name: 'Panel Renamed',
      room: 'Lab 9',
      volunteerIds: [String(v2._id), String(v3._id)],
    });

    expect(await Notification.countDocuments({ userId: v1._id })).toBe(0);
    expect(await Notification.countDocuments({ userId: v2._id })).toBe(0);
    expect(await Notification.countDocuments({ userId: v3._id, type: 'assignment' })).toBe(1);

    const auditEntry = await AuditLog.findOne({
      action: AUDIT_ACTIONS.PANEL_CHANGED,
      entityId: id,
      before: { $ne: null },
    }).lean();
    expect(auditEntry.before).toMatchObject({ name: 'Panel A', room: 'Lab 1' });
    expect(auditEntry.after).toMatchObject({ name: 'Panel Renamed', room: 'Lab 9' });
  });

  it('stale updatedAt gives 409 and Completed drive gives 409', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const round = (await postRound(admin, roundBody(drive._id))).body.data;
    const created = await postPanel(admin, panelBody(round.id));
    const id = created.body.data.id;

    const results = await Promise.all([
      patchPanel(admin, id, { room: 'A' }),
      patchPanel(admin, id, { room: 'B' }),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);

    await Drive.updateOne({ _id: drive._id }, { $set: { status: 'Completed' } });
    expect((await patchPanel(admin, id, { name: 'Nope' })).status).toBe(409);
  });
});

describe('lists', () => {
  it('lists rounds ordered by dateTime with panelCount', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const later = await postRound(admin, roundBody(drive._id, { name: 'Later', dateTime: '2026-12-12T10:00' }));
    const earlier = await postRound(admin, roundBody(drive._id, { name: 'Earlier', dateTime: '2026-12-10T10:00' }));
    await postPanel(admin, panelBody(earlier.body.data.id, { name: 'P1', room: 'R1' }));
    await postPanel(admin, panelBody(earlier.body.data.id, { name: 'P2', room: 'R2' }));

    const res = await listRounds(admin, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((row) => row.name)).toEqual(['Earlier', 'Later']);
    expect(res.body.data.items[0].panelCount).toBe(2);
    expect(res.body.data.items[1].panelCount).toBe(0);
    expect(later.status).toBe(201);
  });

  it('lists panels with volunteers and entryCount, scoped by drive visibility', async () => {
    const drive = await createDeptDrive(deptA, progAX, { status: 'InProgress' });
    const hidden = await createDeptDrive(deptB, progBX, { status: 'InProgress' });
    const round = (await postRound(admin, roundBody(drive._id))).body.data;
    const hiddenRound = (await postRound(admin, roundBody(hidden._id, { name: 'Hidden Round' }))).body.data;

    const vol = await createUser({ role: 'volunteer', departmentId: deptA._id, name: 'Board Vol' });
    await assign(vol._id, drive._id);

    const panelB = await postPanel(admin, panelBody(round.id, { name: 'Beta', room: 'R2' }));
    const panelA = await postPanel(
      admin,
      panelBody(round.id, {
        name: 'Alpha',
        room: 'R1',
        volunteerIds: [String(vol._id)],
      })
    );
    await postPanel(admin, panelBody(hiddenRound.id, { name: 'Other', room: 'X' }));

    await QueueEntry.create(
      buildQueueEntry({
        panelId: panelA.body.data.id,
        roundId: round.id,
        driveId: drive._id,
        studentId: oid(),
        position: 1,
      })
    );
    await QueueEntry.create(
      buildQueueEntry({
        panelId: panelA.body.data.id,
        roundId: round.id,
        driveId: drive._id,
        studentId: oid(),
        position: 2,
      })
    );

    const byRound = await listPanels(admin, { roundId: round.id });
    expect(byRound.status).toBe(200);
    expect(byRound.body.data.items.map((row) => row.name)).toEqual(['Alpha', 'Beta']);
    expect(byRound.body.data.items[0]).toMatchObject({
      entryCount: 2,
      volunteers: [{ id: String(vol._id), name: 'Board Vol' }],
    });
    expect(byRound.body.data.items[1].entryCount).toBe(0);
    expect(panelB.status).toBe(201);

    const byDrive = await listPanels(po, { driveId: String(drive._id) });
    expect(byDrive.status).toBe(200);
    expect(byDrive.body.data.items).toHaveLength(2);

    expect((await listPanels(po, { driveId: String(hidden._id) })).status).toBe(403);
    expect((await listRounds(po, { driveId: String(hidden._id) })).status).toBe(403);
  });

  it('rejects roundId and driveId together or neither for panel list', async () => {
    expect((await listPanels(admin, {})).status).toBe(400);
    expect((await listPanels(admin, { roundId: String(oid()), driveId: String(oid()) })).status).toBe(400);
  });
});

describe('round name index', () => {
  it('allows the same round name on different drives', async () => {
    const a = await createDrive({ status: 'InProgress' });
    const b = await createDrive({ status: 'InProgress' });
    expect((await postRound(admin, roundBody(a._id, { name: 'Shared' }))).status).toBe(201);
    expect((await postRound(admin, roundBody(b._id, { name: 'Shared' }))).status).toBe(201);
  });
});
