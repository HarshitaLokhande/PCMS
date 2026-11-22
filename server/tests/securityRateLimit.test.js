const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const {
  enableRateLimitsForTests,
  resetRateLimitersForTests,
} = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { PASSWORD } = require('./helpers/auth');

const EMAIL = 'rate.limit@college.edu';
const WRONG = 'WrongPassword1!';

const login = (password, forwardedFor) => {
  const req = request(app).post('/api/auth/login');
  if (forwardedFor) req.set('X-Forwarded-For', forwardedFor);
  return req.send({ email: EMAIL, password });
};

beforeAll(async () => {
  await User.init();
});

beforeEach(async () => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Rate Limit User', email: EMAIL, password: PASSWORD });
  expect(res.status).toBe(201);
});

afterEach(() => {
  resetRateLimitersForTests();
});

describe('API and register rate limits (D276)', () => {
  it('limits the sixth /api request from one IP with the exact 429 body', async () => {
    enableRateLimitsForTests({ api: 5, register: 3 });

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.1.1.1');
      expect(res.status).toBe(401);
    }

    const blocked = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.1.1.1');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please slow down and try again later.',
      details: [],
    });
  });

  it('never limits GET /api/health', async () => {
    enableRateLimitsForTests({ api: 5, register: 3 });

    for (let i = 0; i < 12; i += 1) {
      const res = await request(app).get('/api/health').set('X-Forwarded-For', '10.1.1.2');
      expect(res.status).toBe(200);
    }
  });

  it('keeps separate counters per client IP via X-Forwarded-For', async () => {
    enableRateLimitsForTests({ api: 5, register: 3 });

    for (let i = 0; i < 5; i += 1) {
      await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.1.1.3');
    }
    const blocked = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.1.1.3');
    const other = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.1.1.4');

    expect(blocked.status).toBe(429);
    expect(other.status).toBe(401);
  });

  it('limits the fourth registration from one IP while login limiting still works', async () => {
    enableRateLimitsForTests({ api: 5000, register: 3 });

    for (let i = 0; i < 3; i += 1) {
      const res = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', '10.2.2.2')
        .send({ name: 'Reg User', email: `reg${i}@college.edu`, password: PASSWORD });
      expect([201, 400]).toContain(res.status);
    }

    const fourth = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', '10.2.2.2')
      .send({ name: 'Reg User', email: 'reg3@college.edu', password: PASSWORD });
    expect(fourth.status).toBe(429);
    expect(fourth.body.code).toBe('RATE_LIMITED');

    for (let i = 0; i < 10; i += 1) {
      const res = await login(WRONG, '10.2.2.3');
      expect(res.status).toBe(401);
    }
    const loginBlocked = await login(WRONG, '10.2.2.3');
    expect(loginBlocked.status).toBe(429);
    expect(loginBlocked.body.code).toBe('TOO_MANY_REQUESTS');

    const success = await login(PASSWORD, '10.2.2.4');
    expect(success.status).toBe(200);
  });

  it('turns limits off and clears counters via the reset helper', async () => {
    enableRateLimitsForTests({ api: 5, register: 3 });

    for (let i = 0; i < 5; i += 1) {
      await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.3.3.3');
    }
    expect((await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.3.3.3')).status).toBe(429);

    resetRateLimitersForTests();

    for (let i = 0; i < 200; i += 1) {
      const res = await request(app).get('/api/auth/me').set('X-Forwarded-For', '10.3.3.3');
      expect(res.status).toBe(401);
    }
  });
});
