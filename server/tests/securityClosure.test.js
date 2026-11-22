const jwt = require('jsonwebtoken');
const request = require('supertest');
const app = require('../src/app');
const config = require('../src/config/env');
const User = require('../src/models/User');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, tokenFor } = require('./helpers/auth');
const { listRoutes } = require('./helpers/routeInventory');

// Explicit allow-list (D277). A new public route must be added here or this suite fails.
const PUBLIC_ROUTES = Object.freeze([
  'GET /api/health',
  'POST /api/auth/register',
  'POST /api/auth/login',
  'POST /api/auth/forgot-password',
  'POST /api/auth/reset-password',
]);

const routeKey = (route) => `${route.method} ${route.path}`;

beforeAll(async () => {
  await User.init();
});

beforeEach(() => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
});

describe('API route closure (D277)', () => {
  it('lists every public route and no extras remain public', async () => {
    const inventory = listRoutes(app);
    const keys = new Set(inventory.map(routeKey));

    for (const publicKey of PUBLIC_ROUTES) {
      expect(keys.has(publicKey)).toBe(true);
    }

    const protectedRoutes = inventory.filter((route) => !PUBLIC_ROUTES.includes(routeKey(route)));
    expect(protectedRoutes.length).toBeGreaterThan(50);
  });

  it('rejects missing, garbage, deactivated, wrong-secret and expired tokens on every protected route', async () => {
    const active = await createUser({ role: 'admin' });
    const deactivated = await createUser({ role: 'admin', active: false });
    const deactivatedToken = tokenFor(deactivated);
    const wrongSecretToken = jwt.sign(
      { id: String(active._id), role: active.role },
      'other-secret-0123456789abcdef0123456789abcdef',
      { expiresIn: '1d', algorithm: 'HS256' }
    );
    const expiredToken = jwt.sign(
      { id: String(active._id), role: active.role },
      config.jwtSecret,
      { expiresIn: '-1s', algorithm: 'HS256' }
    );

    const protectedRoutes = listRoutes(app).filter((route) => !PUBLIC_ROUTES.includes(routeKey(route)));

    const cases = [
      { label: 'no Authorization', header: undefined },
      { label: 'garbage token', header: 'Bearer abc' },
      { label: 'deactivated user', header: `Bearer ${deactivatedToken}` },
      { label: 'wrong secret', header: `Bearer ${wrongSecretToken}` },
      { label: 'expired token', header: `Bearer ${expiredToken}` },
    ];

    for (const route of protectedRoutes) {
      for (const testCase of cases) {
        let req = request(app)[route.method.toLowerCase()](route.path);
        if (testCase.header) req = req.set('Authorization', testCase.header);
        if (route.method !== 'GET' && route.method !== 'HEAD' && route.method !== 'DELETE') {
          req = req.set('Content-Type', 'application/json').send({});
        }

        const res = await req;
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
        expect(res.status).not.toBe(500);
        expect(res.body).not.toHaveProperty('stack');
      }
    }
  });
});
