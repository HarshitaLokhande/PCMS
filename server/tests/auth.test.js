const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const config = require('../src/config/env');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');

// Failed login attempts in this file: 5 (wrong password, unknown email, inactive user,
// two operator payloads). Keep it under 10 so the login rate limiter never trips here.

const PASSWORD = 'Password123!';

const validRegistration = (overrides = {}) => ({
  name: 'Asha Patil',
  email: 'asha@college.edu',
  password: PASSWORD,
  ...overrides,
});

const registerUser = (body = validRegistration()) =>
  request(app).post('/api/auth/register').send(body);

const getMe = (token) => {
  const req = request(app).get('/api/auth/me');
  return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
};

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);

beforeAll(async () => {
  await User.init();
});

describe('POST /api/auth/register', () => {
  it('creates a student, returns a token and never exposes the password hash', async () => {
    const res = await registerUser();

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('student');
    expect(res.body.data.user.email).toBe('asha@college.edu');
    expect(typeof res.body.data.token).toBe('string');
    expect(res.body.data.token.length).toBeGreaterThan(0);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);

    const stored = await User.findOne({ email: 'asha@college.edu' }).select('+passwordHash').lean();
    expect(stored.passwordHash.startsWith('$2')).toBe(true);
    expect(stored.active).toBe(true);
  });

  it('writes a USER_CREATED audit entry with the new user as actor and no secrets', async () => {
    const res = await registerUser();
    const userId = res.body.data.user._id;

    const entry = await AuditLog.findOne({ action: 'USER_CREATED' }).lean();
    expect(String(entry.actorId)).toBe(userId);
    expect(String(entry.entityId)).toBe(userId);
    expect(entry.entityType).toBe('User');
    expect(entry.after.email).toBe('asha@college.edu');
    expect(JSON.stringify(entry)).not.toMatch(/passwordHash/);
  });

  it('ignores a role sent in the body and stores the user as a student', async () => {
    const res = await registerUser(validRegistration({ role: 'admin' }));

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('student');
    const stored = await User.findOne({ email: 'asha@college.edu' }).lean();
    expect(stored.role).toBe('student');
  });

  it('returns 409 CONFLICT for a duplicate email in a different case', async () => {
    await registerUser();
    const res = await registerUser(validRegistration({ email: 'ASHA@College.EDU' }));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(await User.countDocuments()).toBe(1);
  });

  it.each([
    ['an invalid email', { email: 'not-an-email' }, 'body.email'],
    ['a short password', { password: 'short' }, 'body.password'],
    ['a password over 72 bytes', { password: 'é'.repeat(37) }, 'body.password'],
    ['a missing name', { name: undefined }, 'body.name'],
  ])('returns 400 VALIDATION_ERROR for %s', async (_label, overrides, path) => {
    const res = await registerUser(validRegistration(overrides));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toContain(path);
    expect(await User.countDocuments()).toBe(0);
  });

  it('returns 400 VALIDATION_ERROR (not 500) when there is no body at all', async () => {
    const res = await request(app).post('/api/auth/register');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toEqual(
      expect.arrayContaining(['body.name', 'body.email', 'body.password'])
    );
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await registerUser();
  });

  it('returns 200 and a token whose payload holds only id and role', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'Asha@College.edu', password: PASSWORD });

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);

    const decoded = jwt.decode(res.body.data.token);
    expect(Object.keys(decoded).sort()).toEqual(['exp', 'iat', 'id', 'role']);
    expect(decoded.id).toBe(res.body.data.user._id);
    expect(decoded.role).toBe('student');
  });

  it('returns the identical 401 body for a wrong password, an unknown email and an inactive user', async () => {
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'asha@college.edu', password: 'WrongPassword1!' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@college.edu', password: PASSWORD });

    await User.updateOne({ email: 'asha@college.edu' }, { active: false });
    const inactive = await request(app)
      .post('/api/auth/login')
      .send({ email: 'asha@college.edu', password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Invalid email or password',
      details: null,
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(inactive.status).toBe(401);
    expect(inactive.body).toEqual(wrongPassword.body);
  });

  it.each([
    ['email', { email: { $gt: '' }, password: 'x' }, 'body.email'],
    ['password', { email: 'asha@college.edu', password: { $gt: '' } }, 'body.password'],
  ])('returns 400 when the %s is a query operator object', async (_label, body, path) => {
    const res = await request(app).post('/api/auth/login').send(body);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toContain(path);
  });
});

describe('GET /api/auth/me', () => {
  let token;
  let userId;

  beforeEach(async () => {
    const res = await registerUser();
    token = res.body.data.token;
    userId = res.body.data.user._id;
  });

  it('returns 200 with the current user for a valid token', async () => {
    const res = await getMe(token);

    expect(res.status).toBe(200);
    expect(res.body.data.user._id).toBe(userId);
    expect(res.body.data.user.email).toBe('asha@college.edu');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);
  });

  it('returns 401 without a token', async () => {
    const res = await getMe();

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for a malformed Authorization header', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', `Token ${token}`);

    expect(res.status).toBe(401);
  });

  it('returns 401 for a tampered token', async () => {
    const [header, , signature] = token.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ id: userId, role: 'admin' })).toString(
      'base64url'
    );
    const res = await getMe(`${header}.${forgedPayload}.${signature}`);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for an expired token', async () => {
    const expired = jwt.sign({ id: userId, role: 'student' }, config.jwtSecret, {
      expiresIn: '-1s',
    });
    const res = await getMe(expired);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for the token of a deactivated user', async () => {
    await User.updateOne({ _id: userId }, { active: false });
    const res = await getMe(token);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('shows the role from the database when it changed after the token was issued', async () => {
    await User.updateOne({ _id: userId }, { role: 'po' });
    const res = await getMe(token);

    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('po');
    expect(jwt.decode(token).role).toBe('student');
  });
});
