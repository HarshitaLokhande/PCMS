const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const logger = require('../src/utils/logger');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { PASSWORD } = require('./helpers/auth');

const MARKER_PASSWORD = 'SecretPass99!';
const MARKER_TOKEN = 'marker-token-value-should-never-appear';

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
  jest.spyOn(logger, 'info');
  jest.spyOn(logger, 'warn');
  jest.spyOn(logger, 'error');
  jest.spyOn(console, 'log');
  jest.spyOn(console, 'info');
  jest.spyOn(console, 'warn');
  jest.spyOn(console, 'error');
});

afterEach(() => {
  jest.restoreAllMocks();
});

function capturedText() {
  const buckets = [
    logger.info.mock.calls,
    logger.warn.mock.calls,
    logger.error.mock.calls,
    console.log.mock.calls,
    console.info.mock.calls,
    console.warn.mock.calls,
    console.error.mock.calls,
  ];
  return JSON.stringify(buckets);
}

describe('log hygiene (D277)', () => {
  it('never logs passwords, tokens or Authorization header text', async () => {
    const register = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Log User', email: 'log.user@college.edu', password: MARKER_PASSWORD });
    expect(register.status).toBe(201);
    const token = register.body.data.token;

    const failed = await request(app)
      .post('/api/auth/login')
      .send({ email: 'log.user@college.edu', password: MARKER_PASSWORD + 'x' });
    expect(failed.status).toBe(401);

    const success = await request(app)
      .post('/api/auth/login')
      .send({ email: 'log.user@college.edu', password: MARKER_PASSWORD });
    expect(success.status).toBe(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);

    const marked = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${MARKER_TOKEN}`);
    expect(marked.status).toBe(401);

    const dump = capturedText();
    expect(dump).not.toContain(MARKER_PASSWORD);
    expect(dump).not.toContain(token);
    expect(dump).not.toContain(MARKER_TOKEN);
    expect(dump).not.toContain(`Bearer ${token}`);
    expect(dump).not.toContain(`Bearer ${MARKER_TOKEN}`);
  });
});
