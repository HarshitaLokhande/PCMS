const http = require('http');
const { io: ioClient } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const config = require('../src/config/env');
const logger = require('../src/utils/logger');
const { authenticateToken } = require('../src/services/authTokenService');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const InterviewRound = require('../src/models/InterviewRound');
const Panel = require('../src/models/Panel');
const QueueEntry = require('../src/models/QueueEntry');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const { createUser, tokenFor } = require('./helpers/auth');
const { startSocketTestServer } = require('./helpers/socketServer');
const {
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildPanel,
  buildCoordinatorAssignment,
  buildQueueEntry,
  oid,
} = require('./helpers/builders');

const FORBIDDEN_ACK = { ok: false, code: 'FORBIDDEN' };

let harness;
const openClients = [];

beforeEach(() => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
});

afterEach(async () => {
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

afterAll(async () => {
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

async function startHarness() {
  harness = await startSocketTestServer();
  return harness;
}

function track(client) {
  openClients.push(client);
  return client;
}

function connectClient(url, options = {}) {
  return new Promise((resolve, reject) => {
    const socket = track(
      ioClient(url, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        ...options,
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

function expectUnauthorized(promise) {
  return expect(promise).rejects.toMatchObject({ message: 'Unauthorized' });
}

function emitAck(socket, event, payload) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack) => resolve(ack));
  });
}

function roomsOf(serverSocket) {
  return [...serverSocket.rooms];
}

function findServerSocket(io, userId) {
  for (const socket of io.sockets.sockets.values()) {
    if (socket.data.user && socket.data.user.id === String(userId)) return socket;
  }
  return null;
}

async function seedOrg() {
  const admin = await createUser({ role: 'admin' });
  const deptA = await Department.create(buildDepartment({ name: 'Dept A' }));
  const deptB = await Department.create(buildDepartment({ name: 'Dept B' }));
  const catX = await Category.create(buildCategory({ name: 'Cat X' }));
  const progA = await Programme.create(
    buildProgramme({ departmentId: deptA._id, categoryId: catX._id, name: 'Prog A' })
  );
  const session = await Session.create(buildSession());
  const company = await Company.create(buildCompany());
  return { admin, deptA, deptB, catX, progA, session, company };
}

async function createDriveFor(org, overrides = {}) {
  return Drive.create(
    buildDrive({
      companyId: org.company._id,
      sessionId: org.session._id,
      createdBy: org.admin._id,
      status: 'InProgress',
      criteriaLocked: true,
      publishedAt: new Date(),
      targets: [
        {
          departmentId: org.deptA._id,
          programmeId: org.progA._id,
          categoryId: org.catX._id,
          yearOfPassing: 2027,
          minCgpa: 7,
        },
      ],
      ...overrides,
    })
  );
}

async function createPanelFor(org, drive, volunteerIds = []) {
  const round = await InterviewRound.create({
    driveId: drive._id,
    name: `Round ${oid()}`,
    mode: 'offline',
    dateTime: new Date('2026-12-10T04:30:00.000Z'),
    createdBy: org.admin._id,
  });
  return Panel.create(
    buildPanel({
      roundId: round._id,
      driveId: drive._id,
      volunteerIds,
      createdBy: org.admin._id,
    })
  );
}

describe('authenticateToken', () => {
  it('returns the user shape with exp for a valid token', async () => {
    const user = await createUser({ role: 'student' });
    const token = tokenFor(user);
    const result = await authenticateToken(token);
    expect(result).toMatchObject({
      id: String(user._id),
      role: 'student',
      name: user.name,
      email: user.email,
      departmentId: null,
      categoryId: null,
    });
    expect(typeof result.exp).toBe('number');
  });

  it.each([
    ['garbage', () => 'not.a.jwt'],
    [
      'wrong secret',
      (user) =>
        jwt.sign({ id: String(user._id), role: user.role }, 'other-secret-0123456789abcdef0123456789abcdef', {
          expiresIn: '1h',
        }),
    ],
    [
      'expired',
      (user) =>
        jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, { expiresIn: '-1s' }),
    ],
    [
      'alg none',
      (user) => {
        const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
        const payload = Buffer.from(
          JSON.stringify({
            id: String(user._id),
            role: user.role,
            exp: Math.floor(Date.now() / 1000) + 3600,
          })
        ).toString('base64url');
        return `${header}.${payload}.`;
      },
    ],
    [
      'HS512',
      (user) =>
        jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
          algorithm: 'HS512',
          expiresIn: '1h',
        }),
    ],
  ])('rejects %s', async (_label, makeToken) => {
    const user = await createUser({ role: 'student' });
    await expect(authenticateToken(makeToken(user))).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('rejects a deleted user', async () => {
    const user = await createUser({ role: 'student' });
    const token = tokenFor(user);
    await User.deleteOne({ _id: user._id });
    await expect(authenticateToken(token)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('rejects an inactive user', async () => {
    const user = await createUser({ role: 'student', active: false });
    const token = jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
      expiresIn: '1h',
    });
    await expect(authenticateToken(token)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('Socket.io handshake', () => {
  it.each([
    ['no token', { auth: {} }],
    ['empty token', { auth: { token: '' } }],
    ['garbage', { auth: { token: 'not.a.jwt' } }],
  ])('refuses with Unauthorized for %s', async (_label, options) => {
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, options));
  });

  it('refuses a token signed with another secret', async () => {
    const user = await createUser({ role: 'admin' });
    const token = jwt.sign({ id: String(user._id), role: user.role }, 'other-secret-0123456789abcdef0123456789abcdef', {
      expiresIn: '1h',
    });
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { auth: { token } }));
  });

  it('refuses an expired token', async () => {
    const user = await createUser({ role: 'admin' });
    const token = jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
      expiresIn: '-1s',
    });
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { auth: { token } }));
  });

  it('refuses an alg none token', async () => {
    const user = await createUser({ role: 'admin' });
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        id: String(user._id),
        role: 'admin',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    ).toString('base64url');
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { auth: { token: `${header}.${payload}.` } }));
  });

  it('refuses an HS512 token', async () => {
    const user = await createUser({ role: 'admin' });
    const token = jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
      algorithm: 'HS512',
      expiresIn: '1h',
    });
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { auth: { token } }));
  });

  it('refuses a deleted user token', async () => {
    const user = await createUser({ role: 'admin' });
    const token = tokenFor(user);
    await User.deleteOne({ _id: user._id });
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { auth: { token } }));
  });

  it('refuses an inactive user token', async () => {
    const user = await createUser({ role: 'admin', active: false });
    const token = jwt.sign({ id: String(user._id), role: 'admin' }, config.jwtSecret, {
      expiresIn: '1h',
    });
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { auth: { token } }));
  });

  it('refuses a valid token sent only in the query string', async () => {
    const user = await createUser({ role: 'admin' });
    const token = tokenFor(user);
    const { url } = await startHarness();
    await expectUnauthorized(connectClient(url, { query: { token }, auth: {} }));
  });

  it('refuses a valid token sent only in a header', async () => {
    const user = await createUser({ role: 'admin' });
    const token = tokenFor(user);
    const { url } = await startHarness();
    await expectUnauthorized(
      connectClient(url, {
        auth: {},
        extraHeaders: { Authorization: `Bearer ${token}` },
      })
    );
  });

  it.each(['admin', 'po', 'coordinator', 'volunteer', 'student'])(
    'accepts a %s token and joins only user:<id>',
    async (role) => {
      const user = await createUser({ role });
      const { url, io } = await startHarness();
      const client = await connectClient(url, { auth: { token: tokenFor(user) } });
      expect(client.connected).toBe(true);

      const serverSocket = findServerSocket(io, user._id);
      expect(serverSocket).not.toBeNull();
      const extra = roomsOf(serverSocket).filter((r) => r !== serverSocket.id);
      expect(extra).toEqual([`user:${String(user._id)}`]);
    }
  );

  it('disconnects when the token expires', async () => {
    const user = await createUser({ role: 'admin' });
    const token = jwt.sign({ id: String(user._id), role: 'admin' }, config.jwtSecret, {
      expiresIn: 2,
    });
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token } });
    expect(client.connected).toBe(true);

    await new Promise((resolve) => {
      client.once('disconnect', resolve);
      setTimeout(resolve, 4000);
    });
    expect(client.connected).toBe(false);
  }, 10000);
});

describe('Socket.io join and leave', () => {
  async function setupWorld() {
    const org = await seedOrg();
    const drive = await createDriveFor(org);
    const otherDrive = await createDriveFor(org, {
      targets: [
        {
          departmentId: org.deptB._id,
          programmeId: org.progA._id,
          categoryId: org.catX._id,
          yearOfPassing: 2027,
          minCgpa: 7,
        },
      ],
    });
    const volunteer = await createUser({ role: 'volunteer' });
    const panel = await createPanelFor(org, drive, [volunteer._id]);
    const otherPanel = await createPanelFor(org, drive, []);
    const po = await createUser({
      role: 'po',
      departmentId: org.deptA._id,
      categoryId: org.catX._id,
    });
    const poOther = await createUser({
      role: 'po',
      departmentId: org.deptB._id,
      categoryId: org.catX._id,
    });
    const coordinator = await createUser({ role: 'coordinator' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
        active: true,
      })
    );
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteer._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
        active: true,
      })
    );
    return {
      org,
      drive,
      otherDrive,
      panel,
      otherPanel,
      po,
      poOther,
      coordinator,
      volunteer,
    };
  }

  it('admin joins an existing drive and panel room', async () => {
    const { org, drive, panel } = await setupWorld();
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(org.admin) } });
    expect(await emitAck(client, 'join', { room: `drive:${drive._id}` })).toEqual({ ok: true });
    expect(await emitAck(client, 'leave', { room: `drive:${drive._id}` })).toEqual({ ok: true });
    expect(await emitAck(client, 'join', { room: `panel:${panel._id}` })).toEqual({ ok: true });
  });

  it('PO who can see the drive joins; other-department PO is refused', async () => {
    const { drive, panel, po, poOther } = await setupWorld();
    const { url } = await startHarness();
    const okClient = await connectClient(url, { auth: { token: tokenFor(po) } });
    expect(await emitAck(okClient, 'join', { room: `drive:${drive._id}` })).toEqual({ ok: true });
    expect(await emitAck(okClient, 'join', { room: `panel:${panel._id}` })).toEqual({ ok: true });

    const badClient = await connectClient(url, { auth: { token: tokenFor(poOther) } });
    expect(await emitAck(badClient, 'join', { room: `drive:${drive._id}` })).toEqual(FORBIDDEN_ACK);
    expect(await emitAck(badClient, 'join', { room: `panel:${panel._id}` })).toEqual(FORBIDDEN_ACK);
  });

  it('coordinator with interview_rooms joins drive and panel; others are refused', async () => {
    const { org, drive, panel, otherDrive } = await setupWorld();
    const { url } = await startHarness();

    const good = await createUser({ role: 'coordinator' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: good._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
      })
    );

    const noFn = await createUser({ role: 'coordinator' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: noFn._id,
        driveId: drive._id,
        functions: ['registration_verification'],
        assignedBy: org.admin._id,
      })
    );

    const unassigned = await createUser({ role: 'coordinator' });

    const deactivated = await createUser({ role: 'coordinator' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: deactivated._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
        active: false,
      })
    );

    const otherDriveCoord = await createUser({ role: 'coordinator' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: otherDriveCoord._id,
        driveId: otherDrive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
      })
    );

    const goodClient = await connectClient(url, { auth: { token: tokenFor(good) } });
    expect(await emitAck(goodClient, 'join', { room: `drive:${drive._id}` })).toEqual({ ok: true });
    expect(await emitAck(goodClient, 'join', { room: `panel:${panel._id}` })).toEqual({ ok: true });

    for (const user of [noFn, unassigned, deactivated, otherDriveCoord]) {
      const client = await connectClient(url, { auth: { token: tokenFor(user) } });
      expect(await emitAck(client, 'join', { room: `drive:${drive._id}` })).toEqual(FORBIDDEN_ACK);
      expect(await emitAck(client, 'join', { room: `panel:${panel._id}` })).toEqual(FORBIDDEN_ACK);
    }
  });

  it('volunteer joins listed panel only under the right assignment', async () => {
    const { org, drive, panel, otherPanel } = await setupWorld();
    const { url } = await startHarness();

    const listed = await createUser({ role: 'volunteer' });
    await Panel.updateOne({ _id: panel._id }, { $addToSet: { volunteerIds: listed._id } });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: listed._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
      })
    );

    const listedClient = await connectClient(url, { auth: { token: tokenFor(listed) } });
    expect(await emitAck(listedClient, 'join', { room: `panel:${panel._id}` })).toEqual({ ok: true });
    expect(await emitAck(listedClient, 'join', { room: `drive:${drive._id}` })).toEqual(FORBIDDEN_ACK);
    expect(await emitAck(listedClient, 'join', { room: `panel:${otherPanel._id}` })).toEqual(
      FORBIDDEN_ACK
    );

    const noFn = await createUser({ role: 'volunteer' });
    await Panel.updateOne({ _id: panel._id }, { $addToSet: { volunteerIds: noFn._id } });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: noFn._id,
        driveId: drive._id,
        functions: ['registration_verification'],
        assignedBy: org.admin._id,
      })
    );
    const noFnClient = await connectClient(url, { auth: { token: tokenFor(noFn) } });
    expect(await emitAck(noFnClient, 'join', { room: `panel:${panel._id}` })).toEqual(FORBIDDEN_ACK);

    const deactivated = await createUser({ role: 'volunteer' });
    await Panel.updateOne({ _id: panel._id }, { $addToSet: { volunteerIds: deactivated._id } });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: deactivated._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: org.admin._id,
        active: false,
      })
    );
    const deactivatedClient = await connectClient(url, {
      auth: { token: tokenFor(deactivated) },
    });
    expect(await emitAck(deactivatedClient, 'join', { room: `panel:${panel._id}` })).toEqual(
      FORBIDDEN_ACK
    );
  });

  it('student and training are refused everything', async () => {
    const { drive, panel } = await setupWorld();
    const student = await createUser({ role: 'student' });
    const training = await createUser({ role: 'training' });
    const { url } = await startHarness();

    for (const user of [student, training]) {
      const client = await connectClient(url, { auth: { token: tokenFor(user) } });
      expect(await emitAck(client, 'join', { room: `drive:${drive._id}` })).toEqual(FORBIDDEN_ACK);
      expect(await emitAck(client, 'join', { room: `panel:${panel._id}` })).toEqual(FORBIDDEN_ACK);
    }
  });

  it('nobody can join user rooms by request', async () => {
    const user = await createUser({ role: 'admin' });
    const other = await createUser({ role: 'admin' });
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(user) } });
    expect(await emitAck(client, 'join', { room: `user:${other._id}` })).toEqual(FORBIDDEN_ACK);
    expect(await emitAck(client, 'join', { room: `user:${user._id}` })).toEqual(FORBIDDEN_ACK);
  });

  it('refusals are identical for malformed, missing and forbidden rooms', async () => {
    const { org, drive } = await setupWorld();
    const missingId = new mongoose.Types.ObjectId();
    const student = await createUser({ role: 'student' });
    const { url } = await startHarness();
    const adminClient = await connectClient(url, { auth: { token: tokenFor(org.admin) } });
    const studentClient = await connectClient(url, { auth: { token: tokenFor(student) } });

    const cases = [
      { room: 'drive:xyz' },
      { room: '' },
      { room: 'd'.repeat(61) },
      { room: 12 },
      { room: `drive:${drive._id}`, extra: true },
      { room: `drive:${missingId}` },
      { room: 'not-a-room' },
    ];
    for (const payload of cases) {
      expect(await emitAck(adminClient, 'join', payload)).toEqual(FORBIDDEN_ACK);
    }
    expect(await emitAck(studentClient, 'join', { room: `drive:${drive._id}` })).toEqual(
      FORBIDDEN_ACK
    );
  });

  it('a call without an ack function does nothing and does not crash', async () => {
    const { org, drive } = await setupWorld();
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(org.admin) } });
    client.emit('join', { room: `drive:${drive._id}` });
    await new Promise((r) => setTimeout(r, 50));
    expect(client.connected).toBe(true);
    expect(await emitAck(client, 'join', { room: `drive:${drive._id}` })).toEqual({ ok: true });
  });

  it('enforces the 30-room cap', async () => {
    const org = await seedOrg();
    const drives = [];
    for (let i = 0; i < 31; i += 1) {
      drives.push(await createDriveFor(org));
    }
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(org.admin) } });

    // Stay under the 20-call / 10s flood window by pausing between batches.
    for (let i = 0; i < 20; i += 1) {
      expect(await emitAck(client, 'join', { room: `drive:${drives[i]._id}` })).toEqual({
        ok: true,
      });
    }
    await new Promise((r) => setTimeout(r, 10_500));
    for (let i = 20; i < 30; i += 1) {
      expect(await emitAck(client, 'join', { room: `drive:${drives[i]._id}` })).toEqual({
        ok: true,
      });
    }
    expect(await emitAck(client, 'join', { room: `drive:${drives[30]._id}` })).toEqual(FORBIDDEN_ACK);
  }, 30000);

  it('enforces the flood limit', async () => {
    const { org, drive } = await setupWorld();
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(org.admin) } });
    const room = `drive:${drive._id}`;

    for (let i = 0; i < 20; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await emitAck(client, i % 2 === 0 ? 'join' : 'leave', { room });
    }
    expect(await emitAck(client, 'join', { room })).toEqual(FORBIDDEN_ACK);
  });

  it('leave works and a second leave is still ok', async () => {
    const { org, drive } = await setupWorld();
    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(org.admin) } });
    const room = `drive:${drive._id}`;
    expect(await emitAck(client, 'join', { room })).toEqual({ ok: true });
    expect(await emitAck(client, 'leave', { room })).toEqual({ ok: true });
    expect(await emitAck(client, 'leave', { room })).toEqual({ ok: true });
  });
});

describe('Socket.io hardening', () => {
  it('ignores client events that would change shared state', async () => {
    const org = await seedOrg();
    const drive = await createDriveFor(org);
    const panel = await createPanelFor(org, drive);
    const student = await createUser({ role: 'student' });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: panel.roundId,
        driveId: drive._id,
        position: 1,
        status: 'NotArrived',
      })
    );
    const before = await QueueEntry.findById(entry._id).lean();

    const { url } = await startHarness();
    const client = await connectClient(url, { auth: { token: tokenFor(org.admin) } });
    client.emit('updateStatus', { entryId: String(entry._id), status: 'Ongoing' });
    client.emit('queue:updated', { entryId: String(entry._id), status: 'Ongoing' });
    client.emit('queue:update', { entryId: String(entry._id), status: 'Ongoing' });
    await new Promise((r) => setTimeout(r, 100));

    const after = await QueueEntry.findById(entry._id).lean();
    expect(after.status).toBe(before.status);
    expect(String(after.updatedAt)).toBe(String(before.updatedAt));
  });

  it('drops an oversized websocket message without affecting other sockets or the database', async () => {
    const org = await seedOrg();
    const drive = await createDriveFor(org);
    const panel = await createPanelFor(org, drive);
    const student = await createUser({ role: 'student' });
    const entry = await QueueEntry.create(
      buildQueueEntry({
        studentId: student._id,
        panelId: panel._id,
        roundId: panel.roundId,
        driveId: drive._id,
        position: 1,
        status: 'NotArrived',
      })
    );
    const before = await QueueEntry.findById(entry._id).lean();

    const { url } = await startHarness();
    const victim = await connectClient(url, {
      auth: { token: tokenFor(org.admin) },
      transports: ['websocket'],
    });
    const survivor = await connectClient(url, {
      auth: { token: tokenFor(student) },
      transports: ['websocket'],
    });

    const disconnected = new Promise((resolve) => {
      victim.once('disconnect', resolve);
    });
    victim.emit('join', { room: 'x'.repeat(20_000) });
    await disconnected;
    expect(victim.connected).toBe(false);
    expect(survivor.connected).toBe(true);

    const after = await QueueEntry.findById(entry._id).lean();
    expect(after.status).toBe(before.status);
  });

  it('never logs the token or join payload text', async () => {
    const TOKEN_MARKER = 'SECRET_TOKEN_MARKER_XYZ_9f3a';
    const PAYLOAD_MARKER = 'JOIN_PAYLOAD_MARKER_ABC_7c2d';

    const infoSpy = jest.spyOn(logger, 'info');
    const warnSpy = jest.spyOn(logger, 'warn');
    const errorSpy = jest.spyOn(logger, 'error');
    const consoleSpies = ['log', 'info', 'warn', 'error', 'debug'].map((method) =>
      jest.spyOn(console, method).mockImplementation(() => {})
    );

    try {
      const { url } = await startHarness();
      await expectUnauthorized(connectClient(url, { auth: { token: TOKEN_MARKER } }));

      const user = await createUser({ role: 'admin' });
      const client = await connectClient(url, { auth: { token: tokenFor(user) } });
      await emitAck(client, 'join', { room: PAYLOAD_MARKER });

      const logged = [...infoSpy.mock.calls, ...warnSpy.mock.calls, ...errorSpy.mock.calls]
        .concat(consoleSpies.flatMap((spy) => spy.mock.calls))
        .flat()
        .map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg)))
        .join('\n');

      expect(logged).not.toContain(TOKEN_MARKER);
      expect(logged).not.toContain(PAYLOAD_MARKER);
    } finally {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
      consoleSpies.forEach((spy) => spy.mockRestore());
    }
  });

  it('sets CORS Access-Control-Allow-Origin from CLIENT_URL only', async () => {
    const { url } = await startHarness();

    const requestOrigin = (origin) =>
      new Promise((resolve, reject) => {
        const req = http.get(
          `${url}/socket.io/?EIO=4&transport=polling`,
          { headers: { Origin: origin } },
          (res) => {
            const value = res.headers['access-control-allow-origin'];
            res.resume();
            resolve(value);
          }
        );
        req.on('error', reject);
      });

    expect(await requestOrigin(config.clientUrl)).toBe(config.clientUrl);

    const evil = await requestOrigin('https://evil.example');
    expect(evil).not.toBe('*');
    expect(evil).not.toBe('https://evil.example');
  });
});
