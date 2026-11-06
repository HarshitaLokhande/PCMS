const request = require('supertest');
const mongoose = require('mongoose');
const authenticate = require('../src/middleware/authenticate');
const requireRole = require('../src/middleware/requireRole');
const forbidSelfStatusChange = require('../src/middleware/forbidSelfStatusChange');
const { ok } = require('../src/utils/response');
const { makeTestApp } = require('./helpers/testApp');
const { createUser, authHeader } = require('./helpers/auth');

const STAFF_ROLES = ['admin', 'po', 'coordinator', 'volunteer'];

// The resolver returns an ObjectId, as a record loaded from MongoDB would, or null for 'missing'.
const resolveOwner = async (req) =>
  req.params.ownerId === 'missing' ? null : new mongoose.Types.ObjectId(req.params.ownerId);

const app = makeTestApp((testApp) => {
  testApp.get('/admin-only', authenticate, requireRole('admin'), (req, res) =>
    ok(res, { reached: true })
  );
  testApp.get('/role-without-auth', requireRole('admin'), (req, res) => ok(res, { reached: true }));
  testApp.patch(
    '/records/:ownerId/status',
    authenticate,
    requireRole(...STAFF_ROLES),
    forbidSelfStatusChange(resolveOwner),
    (req, res) => ok(res, { updated: true })
  );
});

describe('requireRole', () => {
  it('returns 401 when no token is sent', async () => {
    const res = await request(app).get('/admin-only');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 when it runs without authenticate (no req.user)', async () => {
    const res = await request(app).get('/role-without-auth');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it.each(['student', 'coordinator'])('returns 403 FORBIDDEN for a %s token', async (role) => {
    const user = await createUser({ role });
    const res = await request(app).get('/admin-only').set(authHeader(user));

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      code: 'FORBIDDEN',
      message: 'You do not have permission to do this',
      details: null,
    });
  });

  it('returns 200 for an admin token', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app).get('/admin-only').set(authHeader(admin));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { reached: true } });
  });

  it('throws when the route is defined with no roles', () => {
    expect(() => requireRole()).toThrow();
  });

  it('throws when the route is defined with a role not in ROLES', () => {
    expect(() => requireRole('wizard')).toThrow(/wizard/);
    expect(() => requireRole('admin', 'wizard')).toThrow(/wizard/);
  });
});

describe('forbidSelfStatusChange', () => {
  let coordinator;

  beforeEach(async () => {
    coordinator = await createUser({ role: 'coordinator' });
  });

  it('returns 403 when the record belongs to the caller', async () => {
    const res = await request(app)
      .patch(`/records/${coordinator._id}/status`)
      .set(authHeader(coordinator));

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      code: 'FORBIDDEN',
      message: 'You cannot change the status of your own record',
      details: null,
    });
  });

  it('returns 200 when the record belongs to another user', async () => {
    const student = await createUser({ role: 'student' });
    const res = await request(app)
      .patch(`/records/${student._id}/status`)
      .set(authHeader(coordinator));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { updated: true } });
  });

  it('calls next when the resolver returns null (the controller handles a missing record)', async () => {
    const res = await request(app).patch('/records/missing/status').set(authHeader(coordinator));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { updated: true } });
  });

  it('throws when the route is defined without a resolver function', () => {
    expect(() => forbidSelfStatusChange()).toThrow();
  });
});
