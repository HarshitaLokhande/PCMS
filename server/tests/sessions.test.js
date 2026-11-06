const request = require('supertest');
const app = require('../src/app');
const Session = require('../src/models/Session');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { createUser, authHeader } = require('./helpers/auth');
const { oid, buildSession } = require('./helpers/builders');

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);

const sessionAudits = (entityId) =>
  AuditLog.find({ action: AUDIT_ACTIONS.STRUCTURE_CHANGED, entityType: 'Session', entityId }).sort({ at: 1 }).lean();

const sessionBody = (overrides = {}) => ({
  name: '2026-27',
  eligibleBatches: [2027],
  startDate: '2026-07-01T00:00:00+05:30',
  endDate: '2027-06-30T23:59:00+05:30',
  guidelinesVersion: 'v1',
  ...overrides,
});

beforeAll(async () => {
  await Session.init();
});

let admin;
let po;
let student;

beforeEach(async () => {
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: oid() });
  student = await createUser({ role: 'student' });
});

const postSession = (user, body) => request(app).post('/api/sessions').set(authHeader(user)).send(body);
const patchSession = (user, id, body) => request(app).patch(`/api/sessions/${id}`).set(authHeader(user)).send(body);

describe('authentication and roles', () => {
  it('GET without a token returns 401', async () => {
    const res = await request(app).get('/api/sessions');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('POST and PATCH without a token return 401', async () => {
    const session = await Session.create(buildSession());

    const post = await request(app).post('/api/sessions').send(sessionBody());
    const patch = await request(app).patch(`/api/sessions/${session._id}`).send({ active: false });

    expect(post.status).toBe(401);
    expect(patch.status).toBe(401);
  });

  it.each(['student', 'po'])('a %s can list sessions', async (role) => {
    await Session.create(buildSession());
    const user = role === 'student' ? student : po;

    const res = await request(app).get('/api/sessions').set(authHeader(user));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it.each(['student', 'po'])('a %s cannot create or edit a session', async (role) => {
    const user = role === 'student' ? student : po;
    const session = await Session.create(buildSession());

    const post = await postSession(user, sessionBody());
    const patch = await patchSession(user, session._id, { active: false });

    expect(post.status).toBe(403);
    expect(post.body.code).toBe('FORBIDDEN');
    expect(patch.status).toBe(403);
    expect(await Session.countDocuments()).toBe(1);
    expect((await Session.findById(session._id).lean()).active).toBe(true);
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

describe('POST /api/sessions', () => {
  it('admin creates a session and a STRUCTURE_CHANGED audit entry is written', async () => {
    const res = await postSession(admin, sessionBody());

    expect(res.status).toBe(201);
    expect(res.body.data.session).toMatchObject({
      name: '2026-27',
      eligibleBatches: [2027],
      guidelinesVersion: 'v1',
      active: true,
    });

    const [entry] = await sessionAudits(res.body.data.session._id);
    expect(entry).toMatchObject({ entityType: 'Session', before: null });
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(entry.after.name).toBe('2026-27');
  });

  it('stores IST input as the right UTC instant (DRV-12)', async () => {
    const res = await postSession(
      admin,
      sessionBody({ startDate: '2026-11-10T09:00:00', endDate: '2027-06-30' })
    );

    expect(res.status).toBe(201);
    const stored = await Session.findById(res.body.data.session._id).lean();
    expect(stored.startDate.toISOString()).toBe('2026-11-10T03:30:00.000Z');
    expect(stored.endDate.toISOString()).toBe('2027-06-29T18:30:00.000Z');
    expect(res.body.data.session.startDate).toBe('2026-11-10T03:30:00.000Z');
  });

  it('keeps an explicit UTC value unchanged', async () => {
    const res = await postSession(admin, sessionBody({ startDate: '2026-11-10T09:00:00Z' }));

    expect(res.status).toBe(201);
    expect(res.body.data.session.startDate).toBe('2026-11-10T09:00:00.000Z');
  });

  it('removes duplicate batch years', async () => {
    const res = await postSession(admin, sessionBody({ eligibleBatches: [2027, 2028, 2027] }));

    expect(res.status).toBe(201);
    expect(res.body.data.session.eligibleBatches).toEqual([2027, 2028]);
  });

  it('a duplicate name returns 409', async () => {
    await postSession(admin, sessionBody());
    const res = await postSession(admin, sessionBody());

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(detailPaths(res)).toEqual(['name']);
    expect(await Session.countDocuments()).toBe(1);
  });

  it('an empty eligibleBatches returns 400', async () => {
    const res = await postSession(admin, sessionBody({ eligibleBatches: [] }));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toEqual(['body.eligibleBatches']);
  });

  it.each([[[1999]], [[2101]], [[2027.5]], [['2027']], [2027]])(
    'rejects eligibleBatches %p',
    async (eligibleBatches) => {
      const res = await postSession(admin, sessionBody({ eligibleBatches }));

      expect(res.status).toBe(400);
      expect(detailPaths(res).every((p) => p.startsWith('body.eligibleBatches'))).toBe(true);
    }
  );

  it('an end date before the start date returns 400', async () => {
    const res = await postSession(
      admin,
      sessionBody({ startDate: '2027-06-30', endDate: '2026-07-01' })
    );

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.endDate']);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('an end date equal to the start date returns 400', async () => {
    const res = await postSession(
      admin,
      sessionBody({ startDate: '2026-07-01T09:00:00+05:30', endDate: '2026-07-01T03:30:00Z' })
    );

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.endDate']);
  });

  it('an invalid date returns 400 on that field', async () => {
    const res = await postSession(admin, sessionBody({ startDate: 'banana' }));

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.startDate']);
  });

  it('a missing required field returns 400', async () => {
    const { name, ...withoutName } = sessionBody();

    const res = await postSession(admin, withoutName);

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.name']);
  });
});

describe('PATCH /api/sessions/:id', () => {
  let session;

  beforeEach(async () => {
    const res = await postSession(admin, sessionBody());
    session = res.body.data.session;
  });

  it('updates fields and audits before and after', async () => {
    const res = await patchSession(admin, session._id, {
      guidelinesVersion: 'v2',
      eligibleBatches: [2027, 2028],
      active: false,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.session).toMatchObject({ guidelinesVersion: 'v2', eligibleBatches: [2027, 2028], active: false });

    const entries = await sessionAudits(session._id);
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({
      before: { guidelinesVersion: 'v1', eligibleBatches: [2027], active: true },
      after: { guidelinesVersion: 'v2', eligibleBatches: [2027, 2028], active: false },
    });
  });

  it('converts an IST date on update', async () => {
    const res = await patchSession(admin, session._id, { endDate: '2027-05-31T18:00:00' });

    expect(res.status).toBe(200);
    expect(res.body.data.session.endDate).toBe('2027-05-31T12:30:00.000Z');
  });

  it('rejects an endDate before the stored startDate', async () => {
    const res = await patchSession(admin, session._id, { endDate: '2026-01-01' });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.endDate']);
    const stored = await Session.findById(session._id).lean();
    expect(stored.endDate.toISOString()).toBe(session.endDate);
  });

  it('rejects a startDate after the stored endDate', async () => {
    const res = await patchSession(admin, session._id, { startDate: '2028-01-01' });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.startDate']);
  });

  it('rejects unknown fields with 400', async () => {
    const res = await patchSession(admin, session._id, { active: false, createdBy: String(oid()) });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect((await Session.findById(session._id).lean()).active).toBe(true);
  });

  it('an empty body returns 400', async () => {
    const res = await patchSession(admin, session._id, {});

    expect(res.status).toBe(400);
  });

  it('renaming to an existing name returns 409', async () => {
    await postSession(admin, sessionBody({ name: '2027-28' }));

    const res = await patchSession(admin, session._id, { name: '2027-28' });

    expect(res.status).toBe(409);
  });

  it('a PATCH that changes nothing returns 200 and writes no new audit entry', async () => {
    const res = await patchSession(admin, session._id, {
      name: ' 2026-27 ',
      eligibleBatches: [2027, 2027],
      startDate: '2026-07-01',
      active: true,
    });

    expect(res.status).toBe(200);
    expect(await sessionAudits(session._id)).toHaveLength(1);
  });

  it('a bad id returns 400 and an unknown id returns 404', async () => {
    const bad = await patchSession(admin, 'not-an-id', { active: false });
    const unknown = await patchSession(admin, oid(), { active: false });

    expect(bad.status).toBe(400);
    expect(detailPaths(bad)).toEqual(['params.id']);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('NOT_FOUND');
  });

  it('there is no DELETE route', async () => {
    const res = await request(app).delete(`/api/sessions/${session._id}`).set(authHeader(admin));

    expect(res.status).toBe(404);
    expect(await Session.countDocuments()).toBe(1);
  });
});

describe('GET /api/sessions', () => {
  it('returns a list of sessions, newest start first', async () => {
    await Session.create(buildSession({ name: '2025-26', startDate: new Date('2025-07-01'), endDate: new Date('2026-06-30') }));
    await Session.create(buildSession({ name: '2026-27', startDate: new Date('2026-07-01'), endDate: new Date('2027-06-30') }));

    const res = await request(app).get('/api/sessions').set(authHeader(student));

    expect(res.status).toBe(200);
    expect(res.body.data.map((s) => s.name)).toEqual(['2026-27', '2025-26']);
  });
});
