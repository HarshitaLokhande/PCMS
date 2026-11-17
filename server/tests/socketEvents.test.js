const request = require('supertest');
const { io: ioClient } = require('socket.io-client');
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
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { setIo } = require('../src/sockets/ioRegistry');
const emitter = require('../src/sockets/emitter');
const logger = require('../src/utils/logger');
const userService = require('../src/services/userService');
const { createUser, authHeader, tokenFor } = require('./helpers/auth');
const { startSocketTestServer } = require('./helpers/socketServer');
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
const NOTE = 'Please report to the waiting room now';

const QUEUE_KEYS = ['driveId', 'panelId', 'roundId', 'entryId', 'status', 'action', 'at'];
const PANEL_KEYS = ['driveId', 'roundId', 'panelId', 'kind', 'at'];
const NOTIF_KEYS = ['type', 'at'];

let harness;
let admin;
let deptA;
let catX;
let progAX;
let session;
let company;
let enrollmentSeq = 0;
const openClients = [];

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
  harness = await startSocketTestServer();
  setIo(harness.io);
});

afterAll(async () => {
  setIo(null);
  while (openClients.length > 0) {
    const client = openClients.pop();
    client.removeAllListeners();
    if (client.connected) client.disconnect();
    client.close();
  }
  if (harness) {
    await harness.close();
    harness = null;
  }
});

beforeEach(() => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  enrollmentSeq = 0;
});

afterEach(async () => {
  while (openClients.length > 0) {
    const client = openClients.pop();
    client.removeAllListeners();
    if (client.connected) client.disconnect();
    client.close();
  }
});

function track(client) {
  openClients.push(client);
  return client;
}

function connectClient(user) {
  return new Promise((resolve, reject) => {
    const socket = track(
      ioClient(harness.url, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        auth: { token: tokenFor(user) },
      })
    );
    const onConnect = () => {
      cleanup();
      resolve(socket);
    };
    const onError = (err) => {
      cleanup();
      socket.close();
      reject(err);
    };
    const cleanup = () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    };
    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
  });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack) => resolve(ack));
  });
}

async function joinRoom(socket, room) {
  const ack = await emitAck(socket, 'join', { room });
  expect(ack).toEqual({ ok: true });
}

function waitForEvent(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timeout waiting for ${event}`));
    }, timeoutMs);
    const onEvent = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

function expectNoEvent(socket, event, ms = 300) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      resolve();
    }, ms);
    const onEvent = (payload) => {
      clearTimeout(timer);
      socket.off(event, onEvent);
      reject(new Error(`Unexpected ${event}: ${JSON.stringify(payload)}`));
    };
    socket.on(event, onEvent);
  });
}

function findServerSocket(userId) {
  for (const socket of harness.io.sockets.sockets.values()) {
    if (socket.data.user && socket.data.user.id === String(userId)) return socket;
  }
  return null;
}

function roomsOf(serverSocket) {
  return [...serverSocket.rooms];
}

function assertPayloadKeys(payload, keys) {
  expect(Object.keys(payload).sort()).toEqual([...keys].sort());
}

function assertNoPersonalData(payload, student, note) {
  const raw = JSON.stringify(payload);
  expect(raw).not.toContain(student.name);
  expect(raw).not.toContain(student.email);
  if (student.enrollmentNo) expect(raw).not.toContain(student.enrollmentNo);
  if (note) expect(raw).not.toContain(note);
}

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

async function seedOrg() {
  deptA = await Department.create(buildDepartment({ name: 'Dept A' }));
  catX = await Category.create(buildCategory({ name: 'Cat X' }));
  progAX = await Programme.create(
    buildProgramme({ departmentId: deptA._id, categoryId: catX._id, name: 'Prog AX' })
  );
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Acme Corp' }));
  admin = await createUser({ role: 'admin', name: 'Socket Admin' });
  return { admin, deptA, catX, progAX, session, company };
}

async function createDrive(overrides = {}) {
  return Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'InProgress',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      packageLpa: 12,
      level: 'department',
      ownerDepartmentId: deptA._id,
      dates: currentDates(),
      targets: [targetFor(progAX)],
      ...overrides,
    })
  );
}

async function createRound(drive, overrides = {}) {
  return InterviewRound.create({
    driveId: drive._id,
    name: overrides.name || `Round ${oid()}`,
    mode: 'offline',
    dateTime: ROUND_AT,
    location: 'Hall A',
    createdBy: admin._id,
    ...overrides,
  });
}

async function createPanel(round, drive, overrides = {}) {
  return Panel.create(
    buildPanel({
      roundId: round._id,
      driveId: drive._id,
      name: 'Panel A',
      room: 'Lab 1',
      createdBy: admin._id,
      ...overrides,
    })
  );
}

async function createStudent(overrides = {}) {
  enrollmentSeq += 1;
  return createUser({
    role: 'student',
    name: `Student ${enrollmentSeq}`,
    departmentId: progAX.departmentId,
    categoryId: progAX.categoryId,
    ...overrides,
  });
}

async function makeApplication({ student, drive, enrollmentNo, status = 'Shortlisted' }) {
  const enr = enrollmentNo || `ENR${String(enrollmentSeq).padStart(4, '0')}`;
  return Application.create(
    buildApplication({
      studentId: student._id,
      driveId: drive._id,
      targetIndex: 0,
      status,
      statusHistory: [
        { status: 'Applied', by: student._id, at: new Date('2026-11-01T05:00:00Z'), note: 'Applied' },
      ],
      eligibilityResult: { status: 'Eligible', reasons: [] },
      review: { status: 'NotRequired' },
      profileSnapshot: {
        name: student.name,
        email: student.email,
        enrollmentNo: enr,
        programmeId: progAX._id,
        departmentId: progAX.departmentId,
        categoryId: progAX.categoryId,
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
      },
      appliedAt: new Date('2026-11-01T05:00:00Z'),
    })
  );
}

async function assign(userId, driveId, overrides = {}) {
  return CoordinatorAssignment.create(
    buildCoordinatorAssignment({
      userId,
      driveId,
      functions: ['interview_rooms'],
      assignedBy: admin._id,
      active: true,
      ...overrides,
    })
  );
}

async function seedQueueScenario() {
  await seedOrg();
  const drive = await createDrive();
  const round = await createRound(drive);
  const volunteer = await createUser({ role: 'volunteer', name: 'Panel Volunteer' });
  const otherVolunteer = await createUser({ role: 'volunteer', name: 'Other Volunteer' });
  const coordinator = await createUser({ role: 'coordinator', name: 'Drive Coord' });
  await assign(volunteer._id, drive._id);
  await assign(otherVolunteer._id, drive._id);
  await assign(coordinator._id, drive._id, {
    scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
  });
  const panel = await createPanel(round, drive, { volunteerIds: [volunteer._id] });
  const otherPanel = await createPanel(round, drive, {
    name: 'Panel B',
    room: 'Lab 2',
    volunteerIds: [otherVolunteer._id],
  });
  const student = await createStudent({ name: 'Primary Student' });
  const secondStudent = await createStudent({ name: 'Second Student' });
  await makeApplication({ student, drive, enrollmentNo: 'ENR9001' });
  await makeApplication({ student: secondStudent, drive, enrollmentNo: 'ENR9002' });
  const entry = await QueueEntry.create(
    buildQueueEntry({
      studentId: student._id,
      panelId: panel._id,
      roundId: round._id,
      driveId: drive._id,
      status: 'NotArrived',
      position: 1,
      updatedBy: admin._id,
    })
  );
  student.enrollmentNo = 'ENR9001';
  return {
    drive,
    round,
    panel,
    otherPanel,
    volunteer,
    otherVolunteer,
    coordinator,
    student,
    secondStudent,
    entry,
  };
}

const patchStatus = (actor, id, body) =>
  request(app).patch(`/api/interviews/entries/${id}/status`).set(authHeader(actor)).send(body);

const addEntries = (actor, panelId, body) =>
  request(app).post(`/api/interviews/panels/${panelId}/entries`).set(authHeader(actor)).send(body);

const removeEntry = (actor, id, body) =>
  request(app).post(`/api/interviews/entries/${id}/remove`).set(authHeader(actor)).send(body);

describe('socketEvents Day 8 emit after save (T-Q1)', () => {
  it('volunteer status update reaches drive, panel and student rooms once with exact payload', async () => {
    const ctx = await seedQueueScenario();
    const {
      drive,
      panel,
      otherPanel,
      volunteer,
      otherVolunteer,
      coordinator,
      student,
      secondStudent,
      entry,
    } = ctx;

    const coordClient = await connectClient(coordinator);
    const volClient = await connectClient(volunteer);
    const studentClient = await connectClient(student);
    const otherVolClient = await connectClient(otherVolunteer);
    const secondStudentClient = await connectClient(secondStudent);
    const training = await createUser({ role: 'training' });
    const unauthorized = await connectClient(training);

    await joinRoom(coordClient, `drive:${drive._id}`);
    await joinRoom(volClient, `panel:${panel._id}`);
    await joinRoom(otherVolClient, `panel:${otherPanel._id}`);

    const coordEvent = waitForEvent(coordClient, 'queue:updated');
    const volEvent = waitForEvent(volClient, 'queue:updated');
    const studentEvent = waitForEvent(studentClient, 'queue:updated');
    const noneOtherVol = expectNoEvent(otherVolClient, 'queue:updated');
    const noneSecond = expectNoEvent(secondStudentClient, 'queue:updated');
    const noneUnauthorized = expectNoEvent(unauthorized, 'queue:updated');

    const res = await patchStatus(volunteer, entry._id, {
      status: 'CalledToWaitingRoom',
      note: NOTE,
    });
    expect(res.status).toBe(200);

    const [coordPayload, volPayload, studentPayload] = await Promise.all([
      coordEvent,
      volEvent,
      studentEvent,
    ]);
    await Promise.all([noneOtherVol, noneSecond, noneUnauthorized]);

    for (const payload of [coordPayload, volPayload, studentPayload]) {
      assertPayloadKeys(payload, QUEUE_KEYS);
      expect(payload).toMatchObject({
        driveId: String(drive._id).toLowerCase(),
        panelId: String(panel._id).toLowerCase(),
        roundId: String(entry.roundId).toLowerCase(),
        entryId: String(entry._id).toLowerCase(),
        status: 'CalledToWaitingRoom',
        action: 'status',
      });
      expect(typeof payload.at).toBe('string');
      expect(Number.isNaN(Date.parse(payload.at))).toBe(false);
      assertNoPersonalData(payload, student, NOTE);
    }

    // No second delivery to the same clients.
    await Promise.all([
      expectNoEvent(coordClient, 'queue:updated'),
      expectNoEvent(volClient, 'queue:updated'),
      expectNoEvent(studentClient, 'queue:updated'),
    ]);
  });

  it('database is already updated when the socket event arrives (Called and Ongoing)', async () => {
    const ctx = await seedQueueScenario();
    const { drive, panel, volunteer, coordinator, student, entry } = ctx;

    const coordClient = await connectClient(coordinator);
    await joinRoom(coordClient, `drive:${drive._id}`);

    const calledProbe = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timeout Called probe')), 4000);
      coordClient.once('queue:updated', async (payload) => {
        try {
          const dbEntry = await QueueEntry.findById(payload.entryId).lean();
          const audit = await AuditLog.findOne({
            action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
            entityId: entry._id,
            'after.status': 'CalledToWaitingRoom',
          }).lean();
          clearTimeout(timer);
          resolve({ payload, dbEntry, audit });
        } catch (err) {
          clearTimeout(timer);
          reject(err);
        }
      });
    });

    expect((await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(
      200
    );
    const called = await calledProbe;
    expect(called.dbEntry.status).toBe(called.payload.status);
    expect(called.audit).toBeTruthy();

    const ongoingProbe = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timeout Ongoing probe')), 4000);
      coordClient.once('queue:updated', async (payload) => {
        try {
          const dbEntry = await QueueEntry.findById(payload.entryId).lean();
          const application = await Application.findOne({
            driveId: drive._id,
            studentId: student._id,
          }).lean();
          const audit = await AuditLog.findOne({
            action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
            entityId: entry._id,
            'after.status': 'Ongoing',
          }).lean();
          clearTimeout(timer);
          resolve({ payload, dbEntry, application, audit });
        } catch (err) {
          clearTimeout(timer);
          reject(err);
        }
      });
    });

    expect((await patchStatus(volunteer, entry._id, { status: 'Ongoing' })).status).toBe(200);
    const ongoing = await ongoingProbe;
    expect(ongoing.dbEntry.status).toBe('Ongoing');
    expect(ongoing.application.status).toBe('InRound');
    expect(ongoing.audit).toBeTruthy();

    void panel;
  });

  it('403, 409 and 400 emit nothing', async () => {
    const ctx = await seedQueueScenario();
    const { drive, panel, otherPanel, volunteer, otherVolunteer, coordinator, student, entry } = ctx;

    const coordClient = await connectClient(coordinator);
    await joinRoom(coordClient, `drive:${drive._id}`);

    const none403 = expectNoEvent(coordClient, 'queue:updated');
    expect((await patchStatus(otherVolunteer, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(
      403
    );
    await none403;

    const none409 = expectNoEvent(coordClient, 'queue:updated');
    expect((await patchStatus(volunteer, entry._id, { status: 'Completed' })).status).toBe(409);
    await none409;

    const none400 = expectNoEvent(coordClient, 'queue:updated');
    expect((await patchStatus(volunteer, entry._id, { status: 'NotAStatus' })).status).toBe(400);
    await none400;

    void panel;
    void otherPanel;
    void student;
  });

  it('mixed-case joined room names still receive events', async () => {
    const ctx = await seedQueueScenario();
    const { drive, panel, volunteer, coordinator, entry } = ctx;

    const coordClient = await connectClient(coordinator);
    const volClient = await connectClient(volunteer);
    await joinRoom(coordClient, `DRIVE:${String(drive._id).toUpperCase()}`);
    await joinRoom(volClient, `PANEL:${String(panel._id).toUpperCase()}`);

    const coordEvent = waitForEvent(coordClient, 'queue:updated');
    const volEvent = waitForEvent(volClient, 'queue:updated');
    expect((await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(
      200
    );
    await Promise.all([coordEvent, volEvent]);
  });

  it('addEntries emits one board event and per-student events; removeEntry emits removed', async () => {
    await seedOrg();
    const drive = await createDrive();
    const round = await createRound(drive);
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer._id, drive._id);
    const panel = await createPanel(round, drive, { volunteerIds: [volunteer._id] });
    const okStudent = await createStudent({ name: 'Add Ok' });
    const failStudent = await createStudent({ name: 'Add Fail' });
    await makeApplication({ student: okStudent, drive, enrollmentNo: 'ENRADD1' });
    // failStudent has no shortlisted application

    const coord = await createUser({ role: 'coordinator' });
    await assign(coord._id, drive._id, {
      scope: { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
    });

    const driveClient = await connectClient(coord);
    const panelClient = await connectClient(volunteer);
    const okClient = await connectClient(okStudent);
    const failClient = await connectClient(failStudent);
    await joinRoom(driveClient, `drive:${drive._id}`);
    await joinRoom(panelClient, `panel:${panel._id}`);

    const driveAdded = waitForEvent(driveClient, 'queue:updated');
    const panelAdded = waitForEvent(panelClient, 'queue:updated');
    const okAdded = waitForEvent(okClient, 'queue:updated');
    const noneFail = expectNoEvent(failClient, 'queue:updated');

    const addRes = await addEntries(admin, panel._id, {
      studentIds: [String(okStudent._id), String(failStudent._id)],
    });
    expect([200, 207]).toContain(addRes.status);
    expect(addRes.body.data.succeeded).toBe(1);

    const [dPayload, pPayload, sPayload] = await Promise.all([driveAdded, panelAdded, okAdded]);
    await noneFail;

    for (const payload of [dPayload, pPayload]) {
      assertPayloadKeys(payload, QUEUE_KEYS);
      expect(payload).toMatchObject({
        action: 'added',
        entryId: null,
        status: 'NotArrived',
        driveId: String(drive._id).toLowerCase(),
        panelId: String(panel._id).toLowerCase(),
      });
    }
    assertPayloadKeys(sPayload, QUEUE_KEYS);
    expect(sPayload.action).toBe('added');
    expect(sPayload.entryId).toBeTruthy();
    expect(sPayload.entryId).not.toBeNull();

    const createdId = sPayload.entryId;
    const driveRemoved = waitForEvent(driveClient, 'queue:updated');
    const panelRemoved = waitForEvent(panelClient, 'queue:updated');
    const studentRemoved = waitForEvent(okClient, 'queue:updated');

    const rem = await removeEntry(admin, createdId, { reason: 'Wrong panel list' });
    expect(rem.status).toBe(200);

    const [dr, pr, sr] = await Promise.all([driveRemoved, panelRemoved, studentRemoved]);
    for (const payload of [dr, pr, sr]) {
      expect(payload.action).toBe('removed');
      expect(payload.entryId).toBe(String(createdId).toLowerCase());
      expect(payload.status).toBe('NotArrived');
    }
  });

  it('rounds and panels emit panel:updated; removed volunteer loses panel room', async () => {
    await seedOrg();
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', name: 'Round Vol' });
    const otherVol = await createUser({ role: 'volunteer', name: 'Keep Vol' });
    await assign(volunteer._id, drive._id);
    await assign(otherVol._id, drive._id);

    const driveClient = await connectClient(admin);
    await joinRoom(driveClient, `drive:${drive._id}`);

    const roundCreate = waitForEvent(driveClient, 'panel:updated');
    const createRoundRes = await request(app)
      .post('/api/interviews/rounds')
      .set(authHeader(admin))
      .send({
        driveId: String(drive._id),
        name: 'Technical',
        mode: 'offline',
        dateTime: '2026-12-10T10:00',
      });
    expect(createRoundRes.status).toBe(201);
    const roundPayload = await roundCreate;
    assertPayloadKeys(roundPayload, PANEL_KEYS);
    expect(roundPayload.kind).toBe('round');
    expect(roundPayload.panelId).toBeNull();
    expect(roundPayload.roundId).toBe(String(createRoundRes.body.data.id).toLowerCase());

    const roundId = createRoundRes.body.data.id;

    const roundEdit = waitForEvent(driveClient, 'panel:updated');
    expect(
      (
        await request(app)
          .patch(`/api/interviews/rounds/${roundId}`)
          .set(authHeader(admin))
          .send({ location: 'Block B' })
      ).status
    ).toBe(200);
    expect((await roundEdit).kind).toBe('round');

    const volClient = await connectClient(volunteer);
    const panelCreateEvent = waitForEvent(driveClient, 'panel:updated');
    const volAddedEvent = waitForEvent(volClient, 'panel:updated');
    const createPanelRes = await request(app)
      .post('/api/interviews/panels')
      .set(authHeader(admin))
      .send({
        roundId: String(roundId),
        name: 'Panel A',
        room: 'R1',
        volunteerIds: [String(volunteer._id), String(otherVol._id)],
      });
    expect(createPanelRes.status).toBe(201);
    const panelId = createPanelRes.body.data.id;
    const createdPanelPayload = await panelCreateEvent;
    expect(createdPanelPayload.kind).toBe('panel');
    expect(createdPanelPayload.panelId).toBe(String(panelId).toLowerCase());
    expect((await volAddedEvent).kind).toBe('panel');

    await joinRoom(volClient, `panel:${panelId}`);
    expect(roomsOf(findServerSocket(volunteer._id))).toEqual(
      expect.arrayContaining([`panel:${String(panelId).toLowerCase()}`])
    );

    const panelRoomClient = await connectClient(otherVol);
    await joinRoom(panelRoomClient, `panel:${panelId}`);

    const removedUserEvent = waitForEvent(volClient, 'panel:updated');
    const panelEditEvent = waitForEvent(driveClient, 'panel:updated');
    expect(
      (
        await request(app)
          .patch(`/api/interviews/panels/${panelId}`)
          .set(authHeader(admin))
          .send({ volunteerIds: [String(otherVol._id)] })
      ).status
    ).toBe(200);
    expect((await removedUserEvent).kind).toBe('panel');
    expect((await panelEditEvent).kind).toBe('panel');

    const serverSocket = findServerSocket(volunteer._id);
    expect(serverSocket).not.toBeNull();
    expect(roomsOf(serverSocket)).not.toEqual(
      expect.arrayContaining([`panel:${String(panelId).toLowerCase()}`])
    );

    const student = await createStudent();
    await makeApplication({ student, drive, enrollmentNo: 'ENRRMV1' });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId,
        roundId,
        driveId: drive._id,
        status: 'NotArrived',
        position: 1,
        updatedBy: admin._id,
      })
    );

    const noneAfterRemove = expectNoEvent(volClient, 'queue:updated');
    expect((await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(200);
    await noneAfterRemove;
  });

  it('assignments emit to assignee; revoke on deactivate or lose interview_rooms', async () => {
    await seedOrg();
    const drive = await createDrive();
    const round = await createRound(drive);
    const volunteer = await createUser({ role: 'volunteer' });
    const panel = await createPanel(round, drive, { volunteerIds: [volunteer._id] });

    // First create the interview_rooms assignment via REST so emit fires.
    const volClient = await connectClient(volunteer);
    const assignEvent = waitForEvent(volClient, 'panel:updated');
    const createRes = await request(app)
      .post('/api/assignments')
      .set(authHeader(admin))
      .send({
        userId: String(volunteer._id),
        driveId: String(drive._id),
        functions: ['interview_rooms'],
      });
    expect(createRes.status).toBe(201);
    const assignPayload = await assignEvent;
    assertPayloadKeys(assignPayload, PANEL_KEYS);
    expect(assignPayload.kind).toBe('assignment');
    expect(assignPayload.panelId).toBeNull();
    expect(assignPayload.roundId).toBeNull();

    await joinRoom(volClient, `panel:${panel._id}`);
    // Volunteers cannot join drive rooms; admin joins for later emits.
    expect(roomsOf(findServerSocket(volunteer._id))).toEqual(
      expect.arrayContaining([`panel:${String(panel._id).toLowerCase()}`])
    );

    const assignmentId = createRes.body.data.id;

    // Scope-only edit keeps rooms.
    expect(
      (
        await request(app)
          .patch(`/api/assignments/${assignmentId}`)
          .set(authHeader(admin))
          .send({ functions: ['interview_rooms', 'assessment'] })
      ).status
    ).toBe(200);
    expect(roomsOf(findServerSocket(volunteer._id))).toEqual(
      expect.arrayContaining([`panel:${String(panel._id).toLowerCase()}`])
    );

    // Remove interview_rooms → revoke.
    expect(
      (
        await request(app)
          .patch(`/api/assignments/${assignmentId}`)
          .set(authHeader(admin))
          .send({ functions: ['assessment'] })
      ).status
    ).toBe(200);
    expect(roomsOf(findServerSocket(volunteer._id))).not.toEqual(
      expect.arrayContaining([`panel:${String(panel._id).toLowerCase()}`])
    );

    // Restore assignment for deactivate path.
    expect(
      (
        await request(app)
          .patch(`/api/assignments/${assignmentId}`)
          .set(authHeader(admin))
          .send({ functions: ['interview_rooms'], active: true })
      ).status
    ).toBe(200);
    // Re-join after restore.
    await joinRoom(volClient, `panel:${panel._id}`);

    expect(
      (
        await request(app)
          .patch(`/api/assignments/${assignmentId}`)
          .set(authHeader(admin))
          .send({ active: false })
      ).status
    ).toBe(200);
    expect(roomsOf(findServerSocket(volunteer._id))).not.toEqual(
      expect.arrayContaining([`panel:${String(panel._id).toLowerCase()}`])
    );

    const student = await createStudent();
    await makeApplication({ student, drive, enrollmentNo: 'ENRASG1' });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: round._id,
        driveId: drive._id,
        status: 'NotArrived',
        position: 1,
        updatedBy: admin._id,
      })
    );
    const noneQueue = expectNoEvent(volClient, 'queue:updated');
    expect((await patchStatus(admin, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(200);
    await noneQueue;
  });

  it('accounts deactivate and role change disconnect sockets; name-only does not', async () => {
    await seedOrg();
    const target = await createUser({ role: 'volunteer', name: 'Account Target' });
    const client = await connectClient(target);
    expect(client.connected).toBe(true);

    const nameOnly = await request(app)
      .patch(`/api/users/${target._id}`)
      .set(authHeader(admin))
      .send({ name: 'Renamed Volunteer' });
    expect(nameOnly.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    expect(client.connected).toBe(true);

    const disconnectPromise = new Promise((resolve) => {
      client.once('disconnect', () => resolve());
    });
    const deact = await request(app)
      .patch(`/api/users/${target._id}`)
      .set(authHeader(admin))
      .send({ active: false });
    expect(deact.status).toBe(200);
    await disconnectPromise;
    expect(client.connected).toBe(false);

    // Role change: PATCH body rejects role (D39), so exercise userService.updateUser directly.
    const target2 = await createUser({ role: 'volunteer', name: 'Role Target' });
    const client2 = await connectClient(target2);
    const disconnect2 = new Promise((resolve) => {
      client2.once('disconnect', () => resolve());
    });
    await userService.updateUser(
      String(target2._id),
      { role: 'training' },
      { id: String(admin._id), role: 'admin' }
    );
    await disconnect2;
    expect(client2.connected).toBe(false);
  });

  it('notification:new on CalledToWaitingRoom has only type and at; failed notify emits nothing', async () => {
    const ctx = await seedQueueScenario();
    const { volunteer, student, entry } = ctx;

    const studentClient = await connectClient(student);
    const notifEvent = waitForEvent(studentClient, 'notification:new');
    expect((await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(
      200
    );
    const payload = await notifEvent;
    assertPayloadKeys(payload, NOTIF_KEYS);
    expect(payload.type).toBe('queue_status');
    expect(typeof payload.at).toBe('string');
    assertNoPersonalData(payload, student, NOTE);

    // Move back path: Absent then call again with insertMany failing.
    expect((await patchStatus(volunteer, entry._id, { status: 'Absent' })).status).toBe(200);

    const insertSpy = jest.spyOn(Notification, 'insertMany').mockRejectedValueOnce(new Error('fail'));
    const noneNotif = expectNoEvent(studentClient, 'notification:new');
    expect((await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(
      200
    );
    await noneNotif;
    insertSpy.mockRestore();
  });

  it('emit failure does not change REST outcome and logs only the error name', async () => {
    const ctx = await seedQueueScenario();
    const { volunteer, entry } = ctx;

    const original = emitter.emitQueueUpdated;
    const logSpy = jest.spyOn(logger, 'error');
    emitter.emitQueueUpdated = () => {
      throw new Error('secret-emit-failure');
    };

    try {
      const res = await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' });
      expect(res.status).toBe(200);
      const dbEntry = await QueueEntry.findById(entry._id).lean();
      expect(dbEntry.status).toBe('CalledToWaitingRoom');
      const audit = await AuditLog.findOne({
        action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
        entityId: entry._id,
        'after.status': 'CalledToWaitingRoom',
      }).lean();
      expect(audit).toBeTruthy();

      expect(logSpy).toHaveBeenCalled();
      const flat = logSpy.mock.calls.flat();
      expect(flat).toContain('Error');
      expect(flat.join(' ')).not.toContain('secret-emit-failure');
    } finally {
      emitter.emitQueueUpdated = original;
      logSpy.mockRestore();
    }
  });

  it('with setIo(null) REST still works and nothing is emitted', async () => {
    const ctx = await seedQueueScenario();
    const { drive, volunteer, coordinator, entry } = ctx;
    const coordClient = await connectClient(coordinator);
    await joinRoom(coordClient, `drive:${drive._id}`);

    setIo(null);
    try {
      const none = expectNoEvent(coordClient, 'queue:updated');
      const res = await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' });
      expect(res.status).toBe(200);
      await none;
      const dbEntry = await QueueEntry.findById(entry._id).lean();
      expect(dbEntry.status).toBe('CalledToWaitingRoom');
    } finally {
      setIo(harness.io);
    }
  });

  it('a socket in both drive and panel rooms receives queue:updated only once', async () => {
    const ctx = await seedQueueScenario();
    const { drive, panel, volunteer, entry } = ctx;

    // Admin may join both rooms.
    const adminClient = await connectClient(admin);
    await joinRoom(adminClient, `drive:${drive._id}`);
    await joinRoom(adminClient, `panel:${panel._id}`);

    let count = 0;
    adminClient.on('queue:updated', () => {
      count += 1;
    });

    expect((await patchStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' })).status).toBe(
      200
    );
    await new Promise((r) => setTimeout(r, 400));
    expect(count).toBe(1);
  });
});
