const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');

const EMAIL = 'asha@college.edu';
const PASSWORD = 'Password123!';
const WRONG_PASSWORD = 'WrongPassword1!';

const login = (password, forwardedFor) => {
  const req = request(app).post('/api/auth/login');
  if (forwardedFor) req.set('X-Forwarded-For', forwardedFor);
  return req.send({ email: EMAIL, password });
};

const failLogins = async (count, forwardedFor) => {
  for (let i = 0; i < count; i += 1) {
    const res = await login(WRONG_PASSWORD, forwardedFor);
    expect(res.status).toBe(401);
  }
};

beforeAll(async () => {
  await User.init();
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Asha Patil', email: EMAIL, password: PASSWORD });
  expect(res.status).toBe(201);
});

describe('POST /api/auth/login rate limit', () => {
  it('returns 429 in the standard format on the 11th failed attempt from one IP', async () => {
    await failLogins(10);

    const res = await login(WRONG_PASSWORD);

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many login attempts. Try again later.',
      details: null,
    });
    expect(res.headers['ratelimit-limit']).toBe('10');
    expect(res.headers['ratelimit-remaining']).toBe('0');
    expect(res.headers['ratelimit-reset']).toBeDefined();
    expect(res.headers['x-ratelimit-limit']).toBeUndefined();
  });

  it('counts attempts per client IP taken from X-Forwarded-For (trust proxy)', async () => {
    await failLogins(10, '10.0.0.5');

    const blocked = await login(WRONG_PASSWORD, '10.0.0.5');
    const otherIp = await login(WRONG_PASSWORD, '10.0.0.6');

    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');
    expect(otherIp.status).toBe(401);
    expect(otherIp.body.code).toBe('UNAUTHORIZED');
  });

  it('does not count a successful login', async () => {
    await failLogins(9);

    const success = await login(PASSWORD);
    expect(success.status).toBe(200);

    const res = await login(WRONG_PASSWORD);
    expect(res.status).toBe(401);
  });
});
