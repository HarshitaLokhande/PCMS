const app = require('../src/app');
const { listRoutes } = require('./helpers/routeInventory');

describe('route inventory walker', () => {
  it('finds more than 100 routes including known auth and offer paths', () => {
    const routes = listRoutes(app);
    const keys = new Set(routes.map((r) => `${r.method} ${r.path}`));

    expect(routes.length).toBeGreaterThan(100);
    expect(keys.has('POST /api/auth/login')).toBe(true);
    // Offer status is PUT in the live router (state_sequence / Day 6).
    expect(keys.has(`PUT /api/offers/${'a'.repeat(24)}/status`)).toBe(true);
  });
});
