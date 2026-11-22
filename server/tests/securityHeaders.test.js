const request = require('supertest');
const app = require('../src/app');
const config = require('../src/config/env');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const { buildDepartment, buildCategory } = require('./helpers/builders');

beforeAll(async () => {
  await Promise.all([User.init(), Department.init(), Category.init()]);
});

beforeEach(() => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
});

describe('security headers and CORS (NFR-3, blueprint items 4 and 6)', () => {
  it('sends helmet headers on /api/health and hides X-Powered-By', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('sends helmet headers on an error response', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('reflects only the configured client origin and never *', async () => {
    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', config.clientUrl);
    expect(allowed.headers['access-control-allow-origin']).toBe(config.clientUrl);
    expect(allowed.headers['access-control-allow-origin']).not.toBe('*');

    const evil = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('omits allow-origin on OPTIONS preflight from a foreign origin', async () => {
    const res = await request(app)
      .options('/api/health')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'GET');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets Cache-Control: no-store on me, staff create and analytics', async () => {
    await seedDefaultPolicy();
    const dept = await Department.create(buildDepartment());
    const cat = await Category.create(buildCategory());
    const admin = await createUser({ role: 'admin' });

    const me = await request(app).get('/api/auth/me').set(authHeader(admin));
    expect(me.status).toBe(200);
    expect(me.headers['cache-control']).toMatch(/no-store/);

    const created = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({
        name: 'Staff Member',
        email: 'staff.cache@college.edu',
        role: 'coordinator',
        departmentId: String(dept._id),
      });
    expect(created.status).toBe(201);
    expect(created.body.data.temporaryPassword).toBeDefined();
    expect(created.headers['cache-control']).toMatch(/no-store/);

    const analytics = await request(app)
      .get('/api/analytics/overview')
      .set(authHeader(admin));
    expect(analytics.status).toBe(200);
    expect(analytics.headers['cache-control']).toMatch(/no-store/);
    expect(analytics.headers['content-type']).toMatch(/application\/json/);
  });
});
