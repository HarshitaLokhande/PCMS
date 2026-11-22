const express = require('express');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader, PASSWORD } = require('./helpers/auth');

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
});

describe('error sanitization (NFR-4, blueprint item 8)', () => {
  it('returns a sanitized body for unexpected errors in production', async () => {
    let productionApp;
    jest.isolateModules(() => {
      jest.doMock('../src/config/env', () => {
        const actual = jest.requireActual('../src/config/env');
        return { ...actual, nodeEnv: 'production' };
      });
      const notFound = require('../src/middleware/notFound');
      const errorHandler = require('../src/middleware/errorHandler');
      productionApp = express();
      productionApp.use(express.json());
      productionApp.get('/boom', (req, res, next) => {
        next(new Error('secret mongoose E11000 User.email index failure at /app/src/file.js'));
      });
      productionApp.use(notFound);
      productionApp.use(errorHandler);
    });

    const res = await request(productionApp).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/stack/i);
    expect(raw).not.toMatch(/mongoose/i);
    expect(raw).not.toMatch(/E11000/);
    expect(raw).not.toMatch(/User/);
    expect(raw).not.toMatch(/file\.js/);
    expect(raw).not.toMatch(/secret/);
  });

  it('returns 409 with a generic conflict message for a duplicate registration', async () => {
    const email = 'dup.security@college.edu';
    const first = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Dup One', email, password: PASSWORD });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Dup Two', email, password: PASSWORD });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('CONFLICT');
    const raw = JSON.stringify(second.body);
    expect(raw).not.toMatch(/E11000/);
    expect(raw).not.toMatch(/passwordHash/);
  });

  it('returns 400 or 404 for a bad path id without internals', async () => {
    const admin = await createUser({ role: 'admin' });
    const res = await request(app)
      .get('/api/drives/not-an-id')
      .set(authHeader(admin));

    expect([400, 404]).toContain(res.status);
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/mongoose/i);
    expect(raw).not.toMatch(/CastError/);
    expect(raw).not.toMatch(/stack/);
  });

  it('returns 400 for malformed JSON in the standard format', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: expect.any(String),
      details: null,
    });
    expect(res.body).not.toHaveProperty('stack');
  });

  it('returns 413 for a JSON body over the limit', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ data: 'x'.repeat(150 * 1024) }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      code: 'PAYLOAD_TOO_LARGE',
      message: expect.any(String),
      details: null,
    });
    expect(res.body).not.toHaveProperty('stack');
  });

  it('returns a JSON 404 for an unknown route', async () => {
    const res = await request(app).get('/api/no-such-route');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      code: 'NOT_FOUND',
      message: expect.any(String),
      details: null,
    });
  });

  it('returns 404 or 405 for an unsupported method on a known path', async () => {
    const res = await request(app).put('/api/health');
    expect([404, 405]).toContain(res.status);
    expect(res.body.code).toBeDefined();
    expect(res.body.message).toBeDefined();
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });
});
