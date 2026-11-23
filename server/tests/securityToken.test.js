/**
 * Day 11 REST token rules (D280, AUTH-4, blueprint item 10).
 * Scheme must be Bearer with exactly one token; role always comes from the database.
 */
const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/app');
const config = require('../src/config/env');
const User = require('../src/models/User');
const authenticate = require('../src/middleware/authenticate');
const requireRole = require('../src/middleware/requireRole');
const asyncHandler = require('../src/utils/asyncHandler');
const { ok } = require('../src/utils/response');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, tokenFor, authHeader, PASSWORD } = require('./helpers/auth');
const { makeTestApp } = require('./helpers/testApp');

const STUDENT_ROUTE = '/api/students/me';
const STAFF_ROUTE = '/api/users';
const WRITE_ROUTE = '/api/auth/change-password';
const ME_ROUTE = '/api/auth/me';

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
});

describe('Authorization header forms (D280)', () => {
  it('accepts Bearer (any scheme case) with exactly one token; refuses other forms with 401', async () => {
    const user = await createUser({ role: 'student' });
    const token = tokenFor(user);

    // D280: scheme case may be ignored — code accepts lowercase "bearer".
    const accepted = [
      { label: 'Bearer <token>', header: `Bearer ${token}` },
      { label: 'bearer <token> (lowercase scheme)', header: `bearer ${token}` },
    ];

    for (const testCase of accepted) {
      const res = await request(app).get(ME_ROUTE).set('Authorization', testCase.header);
      expect(res.status).toBe(200);
      expect(res.status).not.toBe(500);
    }

    const refused = [
      { label: 'Bearer only', header: 'Bearer' },
      { label: 'Bearer with trailing space', header: 'Bearer ' },
      { label: 'token without prefix', header: token },
      { label: 'Basic scheme', header: `Basic ${token}` },
      { label: 'Bearer with extra part', header: `Bearer ${token} extra` },
      { label: 'very long token', header: `Bearer ${'a'.repeat(10000)}` },
    ];

    for (const route of [ME_ROUTE, STUDENT_ROUTE, STAFF_ROUTE]) {
      for (const testCase of refused) {
        const res = await request(app).get(route).set('Authorization', testCase.header);
        expect(res.status).toBe(401);
        expect(res.status).not.toBe(500);
        expect(res.body.code).toBe('UNAUTHORIZED');
      }

      const writeRes = await request(app)
        .post(WRITE_ROUTE)
        .set('Authorization', `Bearer ${token} extra`)
        .send({ currentPassword: PASSWORD, newPassword: 'Password456!' });
      expect(writeRes.status).toBe(401);
      expect(writeRes.status).not.toBe(500);
    }

    // Two Authorization values (as Node joins duplicate headers with ", ") are refused (D280).
    const doubleJoined = await request(app)
      .get(ME_ROUTE)
      .set('Authorization', `Bearer ${token}, Bearer ${token}`);
    expect(doubleJoined.status).toBe(401);
    expect(doubleJoined.status).not.toBe(500);
  });
});

describe('JWT tampering and user state (D280)', () => {
  it('rejects altered payload, signature, alg none, HS512, other secret, expired, deleted and inactive', async () => {
    const user = await createUser({ role: 'student' });
    const token = tokenFor(user);
    const [header, payload, signature] = token.split('.');

    const payloadObj = JSON.parse(Buffer.from(payload, 'base64url').toString());
    payloadObj.role = 'admin';
    const changedPayload = `${header}.${b64url(payloadObj)}.${signature}`;

    const changedSig = `${header}.${payload}.${signature.slice(0, -2)}aa`;

    const algNone = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
      id: String(user._id),
      role: 'admin',
    })}.`;

    const hs512 = jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
      algorithm: 'HS512',
      expiresIn: '1d',
    });

    const otherSecret = jwt.sign({ id: String(user._id), role: user.role }, `${config.jwtSecret}x`, {
      algorithm: 'HS256',
      expiresIn: '1d',
    });

    const expired = jwt.sign({ id: String(user._id), role: user.role }, config.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: '-1s',
    });

    const badTokens = [changedPayload, changedSig, algNone, hs512, otherSecret, expired];

    for (const bad of badTokens) {
      for (const route of [ME_ROUTE, STUDENT_ROUTE, STAFF_ROUTE]) {
        const res = await request(app).get(route).set('Authorization', `Bearer ${bad}`);
        expect(res.status).toBe(401);
        expect(res.status).not.toBe(500);
      }
      const writeRes = await request(app)
        .post(WRITE_ROUTE)
        .set('Authorization', `Bearer ${bad}`)
        .send({ currentPassword: PASSWORD, newPassword: 'Password456!' });
      expect(writeRes.status).toBe(401);
    }

    const deleted = await createUser({ role: 'student' });
    const deletedToken = tokenFor(deleted);
    await User.deleteOne({ _id: deleted._id });
    expect((await request(app).get(ME_ROUTE).set('Authorization', `Bearer ${deletedToken}`)).status).toBe(
      401
    );

    const inactive = await createUser({ role: 'student', active: false });
    const inactiveToken = tokenFor(inactive);
    expect((await request(app).get(ME_ROUTE).set('Authorization', `Bearer ${inactiveToken}`)).status).toBe(
      401
    );
  });

  it('uses the current database role and refuses a user who becomes inactive after login', async () => {
    const admin = await createUser({ role: 'admin' });
    const token = tokenFor(admin);

    await User.updateOne({ _id: admin._id }, { $set: { role: 'student' } });
    const demoted = await request(app).get(STAFF_ROUTE).set('Authorization', `Bearer ${token}`);
    expect(demoted.status).toBe(403);
    expect(demoted.status).not.toBe(500);

    const stillStudent = await createUser({ role: 'student' });
    const liveToken = tokenFor(stillStudent);
    expect((await request(app).get(ME_ROUTE).set(authHeader(stillStudent))).status).toBe(200);

    await User.updateOne({ _id: stillStudent._id }, { $set: { active: false } });
    const next = await request(app).get(ME_ROUTE).set('Authorization', `Bearer ${liveToken}`);
    expect(next.status).toBe(401);
  });
});

describe('req.user never carries passwordHash', () => {
  it('exposes only the public user fields on a test-only route', async () => {
    const user = await createUser({ role: 'student' });
    const probe = makeTestApp((probeApp) => {
      probeApp.get(
        '/probe',
        authenticate,
        requireRole('student'),
        asyncHandler(async (req, res) => {
          ok(res, { user: req.user, keys: Object.keys(req.user).sort() });
        })
      );
    });

    const res = await request(probe).get('/probe').set(authHeader(user));
    expect(res.status).toBe(200);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.keys).not.toContain('passwordHash');
    expect(res.body.data.user).toMatchObject({
      id: String(user._id),
      role: 'student',
      email: user.email,
    });
  });
});
