const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const mailService = require('../src/services/mailService');
const {
  resetLoginLimiterForTests,
  resetPasswordResetLimiterForTests,
} = require('../src/middleware/rateLimiters');
const { PASSWORD, createUser, authHeader } = require('./helpers/auth');

const NEW_PASSWORD = 'BrandNewPass456!';
const FORGOT_MESSAGE = 'If the account exists, a reset link has been sent.';
const HEX_64 = /^[0-9a-f]{64}$/;

let transport;

const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email });
const reset = (token, password = NEW_PASSWORD) =>
  request(app).post('/api/auth/reset-password').send({ token, password });
const login = (email, password) => request(app).post('/api/auth/login').send({ email, password });
const changePassword = (user, body) => {
  const req = request(app).post('/api/auth/change-password');
  if (user) req.set(authHeader(user));
  return req.send(body);
};

const sentMails = async () => {
  await mailService.flushMailQueueForTests();
  return transport.sendMail.mock.calls.map((call) => call[0]);
};
const tokenFromMail = (mail) => /\/reset-password#token=([0-9a-f]{64})/.exec(mail.text)[1];

async function requestToken(user) {
  const res = await forgot(user.email);
  expect(res.status).toBe(200);
  const mails = await sentMails();
  expect(mails.length).toBeGreaterThan(0);
  return tokenFromMail(mails.at(-1));
}

const loadWithResetHash = (id) => User.findById(id).select('+resetTokenHash');

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  resetLoginLimiterForTests();
  resetPasswordResetLimiterForTests();
  // D239: the reset mail goes through the mail queue; a mock transport captures it (no network).
  mailService.resetMailForTests();
  mailService.setSendGapMsForTests(0);
  transport = { sendMail: jest.fn().mockResolvedValue({}) };
  mailService.setTransportForTests(transport);
});

afterEach(() => {
  mailService.resetMailForTests();
});

describe('POST /api/auth/forgot-password', () => {
  it('returns the identical 200 body for a real and an unknown email', async () => {
    const user = await createUser();

    const known = await forgot(user.email);
    const unknown = await forgot('nobody@college.edu');

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual({ data: { message: FORGOT_MESSAGE } });
    expect(unknown.body).toEqual(known.body);
    const mails = await sentMails();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(user.email);
  });

  it('never returns the token and stores only a different 64-hex SHA-256 hash', async () => {
    const user = await createUser();

    const res = await forgot(user.email);
    const token = tokenFromMail((await sentMails())[0]);

    expect(token).toMatch(HEX_64);
    expect(JSON.stringify(res.body)).not.toContain(token);
    expect(JSON.stringify(res.headers)).not.toContain(token);

    const stored = await loadWithResetHash(user._id);
    expect(stored.resetTokenHash).toMatch(HEX_64);
    expect(stored.resetTokenHash).not.toBe(token);
    expect(stored.resetTokenHash).toBe(crypto.createHash('sha256').update(token).digest('hex'));

    const ttlMs = stored.resetTokenExpires.getTime() - Date.now();
    expect(ttlMs).toBeGreaterThan(29 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(30 * 60 * 1000);
  });

  it('does not create a token for an inactive user', async () => {
    const user = await createUser({ active: false });

    const res = await forgot(user.email);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { message: FORGOT_MESSAGE } });
    expect(await sentMails()).toHaveLength(0);
    expect((await loadWithResetHash(user._id)).resetTokenHash).toBeUndefined();
  });

  it('returns 429 in the standard format on the 6th request from one IP', async () => {
    for (let i = 0; i < 5; i += 1) {
      const res = await forgot(`someone${i}@college.edu`);
      expect(res.status).toBe(200);
    }

    const res = await forgot('someone5@college.edu');

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many password reset requests. Try again later.',
      details: null,
    });
    expect(res.headers['ratelimit-limit']).toBe('5');
  });
});

describe('POST /api/auth/reset-password', () => {
  it('resets with the captured token; old password fails and new one logs in', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    const res = await reset(token);

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(NEW_PASSWORD);

    const stored = await loadWithResetHash(user._id);
    expect(stored.resetTokenHash).toBeUndefined();
    expect(stored.resetTokenExpires).toBeUndefined();

    expect((await login(user.email, PASSWORD)).status).toBe(401);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('rejects the same token a second time', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    expect((await reset(token)).status).toBe(200);
    const second = await reset(token, 'AnotherPass789!');

    expect(second.status).toBe(400);
    expect(second.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid or expired reset token',
      details: null,
    });
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('rejects an expired token', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    const stored = await User.findById(user._id);
    stored.resetTokenExpires = new Date(Date.now() - 1000);
    await stored.save();

    const res = await reset(token);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid or expired reset token');
    expect((await login(user.email, PASSWORD)).status).toBe(200);
  });

  it('rejects the token of a user who became inactive', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    const stored = await User.findById(user._id);
    stored.active = false;
    await stored.save();

    const res = await reset(token);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid or expired reset token');
  });

  it('rejects a well-formed token that was never issued', async () => {
    await createUser();

    const res = await reset(crypto.randomBytes(32).toString('hex'));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid or expired reset token');
  });

  it('rejects a malformed token with a validation error', async () => {
    const res = await reset('not-a-real-token');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.details.map((d) => d.path)).toContain('body.token');
  });

  it('rejects a weak password and leaves the token usable', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    const weak = await reset(token, 'short');

    expect(weak.status).toBe(400);
    expect(weak.body.code).toBe('VALIDATION_ERROR');
    expect(weak.body.details.map((d) => d.path)).toContain('body.password');
    expect((await reset(token)).status).toBe(200);
  });

  it('rejects a password over 72 bytes', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    const res = await reset(token, 'é'.repeat(37));

    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.path)).toContain('body.password');
  });
});

describe('POST /api/auth/change-password', () => {
  it('changes the password with the right current password', async () => {
    const user = await createUser();

    const res = await changePassword(user, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.message).toBeDefined();
    expect((await login(user.email, PASSWORD)).status).toBe(401);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('returns 401 when the current password is wrong', async () => {
    const user = await createUser();

    const res = await changePassword(user, {
      currentPassword: 'WrongPassword1!',
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Current password is incorrect',
      details: null,
    });
    expect((await login(user.email, PASSWORD)).status).toBe(200);
  });

  it('returns 400 when the new password equals the current one', async () => {
    const user = await createUser();

    const res = await changePassword(user, { currentPassword: PASSWORD, newPassword: PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 401 without a token', async () => {
    const res = await changePassword(null, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('rejects a weak new password', async () => {
    const user = await createUser();

    const res = await changePassword(user, { currentPassword: PASSWORD, newPassword: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.details.map((d) => d.path)).toContain('body.newPassword');
  });

  it('invalidates an outstanding reset token', async () => {
    const user = await createUser();
    const token = await requestToken(user);

    const changed = await changePassword(user, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(changed.status).toBe(200);

    const res = await reset(token, 'AnotherPass789!');
    expect(res.status).toBe(400);
    expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
  });
});

describe('audit (D32)', () => {
  it('writes no audit entry for forgot, reset or change password', async () => {
    const user = await createUser();
    const token = await requestToken(user);
    await forgot('nobody@college.edu');
    await reset(token, 'short');
    expect((await reset(token)).status).toBe(200);
    expect((await reset(token)).status).toBe(400);

    await changePassword(user, { currentPassword: 'WrongPassword1!', newPassword: PASSWORD });
    const changed = await changePassword(user, {
      currentPassword: NEW_PASSWORD,
      newPassword: 'ThirdPassword789!',
    });
    expect(changed.status).toBe(200);

    expect(await AuditLog.countDocuments()).toBe(0);
  });
});
