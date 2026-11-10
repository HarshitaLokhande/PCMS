const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Company = require('../src/models/Company');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { createUser, authHeader } = require('./helpers/auth');
const { oid } = require('./helpers/builders');

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);
const companyAudits = (action, entityId) => AuditLog.find({ action, entityId }).lean();

let admin;
let po;

const newCompany = (overrides = {}) => ({
  name: 'Tata Consultancy Services',
  details: 'IT services and consulting',
  contacts: [{ name: 'Priya Sharma', email: 'priya@tcs.com', phone: '+91 98765-43210' }],
  ...overrides,
});

const post = (actor, body) => request(app).post('/api/companies').set(authHeader(actor)).send(body);
const list = (actor, query = {}) => request(app).get('/api/companies').query(query).set(authHeader(actor));
const getOne = (actor, id) => request(app).get(`/api/companies/${id}`).set(authHeader(actor));
const patch = (actor, id, body) =>
  request(app).patch(`/api/companies/${id}`).set(authHeader(actor)).send(body);

const createCompany = (overrides = {}) => Company.create({ name: `Company ${String(oid())}`, ...overrides });

beforeAll(async () => {
  await Promise.all([User.init(), Company.init()]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: oid(), categoryId: oid() });
});

describe('authentication and roles', () => {
  it('every route returns 401 without a token', async () => {
    const id = String(oid());
    const responses = [
      await request(app).get('/api/companies'),
      await request(app).get(`/api/companies/${id}`),
      await request(app).post('/api/companies').send(newCompany()),
      await request(app).patch(`/api/companies/${id}`).send({ details: 'x' }),
    ];

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it.each(['student', 'coordinator', 'volunteer', 'training'])('a %s gets 403 on every route', async (role) => {
    const caller = await createUser({ role, departmentId: oid() });
    const company = await createCompany();

    const responses = [
      await list(caller),
      await getOne(caller, company._id),
      await post(caller, newCompany()),
      await patch(caller, company._id, { details: 'Changed' }),
    ];

    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    expect(await Company.countDocuments()).toBe(1);
  });
});

describe('POST /api/companies', () => {
  it.each([
    ['admin', () => admin],
    ['po', () => po],
  ])('an %s creates a company (201) and it appears in the list', async (_label, actorOf) => {
    const actor = actorOf();
    const res = await post(actor, newCompany());

    expect(res.status).toBe(201);
    expect(res.body.data.company).toMatchObject({
      name: 'Tata Consultancy Services',
      details: 'IT services and consulting',
      contacts: [{ name: 'Priya Sharma', email: 'priya@tcs.com', phone: '+91 98765-43210' }],
    });

    const listed = await list(actor);
    expect(listed.status).toBe(200);
    expect(listed.body.data.map((c) => c.name)).toEqual(['Tata Consultancy Services']);

    const [entry] = await companyAudits(AUDIT_ACTIONS.COMPANY_CREATED, res.body.data.company._id);
    expect(String(entry.actorId)).toBe(String(actor._id));
    expect(entry.entityType).toBe('Company');
    expect(entry.after.name).toBe('Tata Consultancy Services');
  });

  it('trims the name and collapses inner spaces', async () => {
    const res = await post(admin, newCompany({ name: '  Tata    Consultancy   Services ' }));
    expect(res.status).toBe(201);
    expect(res.body.data.company.name).toBe('Tata Consultancy Services');
  });

  it('a company needs only a name', async () => {
    const res = await post(admin, { name: 'Infosys' });
    expect(res.status).toBe(201);
    expect(res.body.data.company.contacts).toEqual([]);
  });

  it('a duplicate name with another case and extra spaces gives 409', async () => {
    expect((await post(admin, newCompany())).status).toBe(201);

    const res = await post(po, newCompany({ name: '  tata   CONSULTANCY services ' }));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(detailPaths(res)).toEqual(['name']);
    expect(await Company.countDocuments()).toBe(1);
  });

  it.each([
    ['a missing name', { details: 'x' }, 'body.name'],
    ['a one-character name', { name: 'A' }, 'body.name'],
    ['a name over 120 characters', { name: 'A'.repeat(121) }, 'body.name'],
    ['details over 2000 characters', { name: 'Infosys', details: 'x'.repeat(2001) }, 'body.details'],
  ])('rejects %s', async (_label, body, path) => {
    const res = await post(admin, body);
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain(path);
  });

  describe('contacts validation', () => {
    it('rejects a bad email', async () => {
      const res = await post(admin, newCompany({ contacts: [{ name: 'Priya', email: 'not-an-email' }] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.contacts.0.email');
    });

    it('rejects a contact without a name', async () => {
      const res = await post(admin, newCompany({ contacts: [{ email: 'priya@tcs.com' }] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.contacts.0.name');
    });

    it('rejects 11 contacts and accepts 10', async () => {
      const contacts = Array.from({ length: 11 }, (_, i) => ({ name: `Contact ${i + 1}` }));

      const tooMany = await post(admin, newCompany({ contacts }));
      expect(tooMany.status).toBe(400);
      expect(detailPaths(tooMany)).toContain('body.contacts');

      const ten = await post(admin, newCompany({ contacts: contacts.slice(0, 10) }));
      expect(ten.status).toBe(201);
      expect(ten.body.data.company.contacts).toHaveLength(10);
    });

    it.each(['1234', '98765abc43', '1'.repeat(21)])('rejects the phone "%s"', async (phone) => {
      const res = await post(admin, newCompany({ contacts: [{ name: 'Priya', phone }] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.contacts.0.phone');
    });

    it('stores a contact email in lowercase', async () => {
      const res = await post(admin, newCompany({ contacts: [{ name: 'Priya', email: 'Priya@TCS.com' }] }));
      expect(res.status).toBe(201);
      expect(res.body.data.company.contacts[0].email).toBe('priya@tcs.com');
    });
  });
});

describe('GET /api/companies', () => {
  it('sorts by name and returns pagination meta', async () => {
    await Promise.all(['Wipro', 'Accenture', 'Infosys'].map((name) => createCompany({ name })));

    const first = await list(admin, { limit: 2 });
    expect(first.status).toBe(200);
    expect(first.body.data.map((c) => c.name)).toEqual(['Accenture', 'Infosys']);
    expect(first.body.meta).toEqual({ page: 1, limit: 2, total: 3 });

    const second = await list(admin, { limit: 2, page: 2 });
    expect(second.body.data.map((c) => c.name)).toEqual(['Wipro']);
    expect(second.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
  });

  it('filters by a name prefix ignoring case', async () => {
    await Promise.all(['Infosys', 'Infineon', 'Wipro'].map((name) => createCompany({ name })));

    const res = await list(po, { q: 'INF' });
    expect(res.body.data.map((c) => c.name)).toEqual(['Infineon', 'Infosys']);
    expect(res.body.meta.total).toBe(2);
  });

  it('treats q=".*" literally', async () => {
    await Promise.all(['.*Star Labs', 'Infosys', 'Wipro'].map((name) => createCompany({ name })));

    const res = await list(admin, { q: '.*' });
    expect(res.status).toBe(200);
    expect(res.body.data.map((c) => c.name)).toEqual(['.*Star Labs']);
  });

  it('rejects q over 100 characters and a bad limit', async () => {
    expect((await list(admin, { q: 'a'.repeat(101) })).status).toBe(400);
    expect((await list(admin, { limit: 101 })).status).toBe(400);
  });
});

describe('GET /api/companies/:id', () => {
  it('returns the company', async () => {
    const company = await createCompany({ name: 'Infosys' });
    const res = await getOne(po, company._id);
    expect(res.status).toBe(200);
    expect(res.body.data.company).toMatchObject({ _id: String(company._id), name: 'Infosys' });
  });

  it('returns 404 for an unknown id and 400 for a bad id', async () => {
    expect((await getOne(admin, oid())).status).toBe(404);

    const bad = await getOne(admin, 'not-an-id');
    expect(bad.status).toBe(400);
    expect(detailPaths(bad)).toContain('params.id');
  });
});

describe('PATCH /api/companies/:id', () => {
  let company;

  beforeEach(async () => {
    company = (await post(admin, newCompany())).body.data.company;
  });

  it('changes fields and audits before and after', async () => {
    const res = await patch(po, company._id, {
      name: 'TCS  Limited',
      contacts: [{ name: 'Rahul Verma', phone: '(022) 6778 9999' }],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.company).toMatchObject({
      name: 'TCS Limited',
      details: 'IT services and consulting',
      contacts: [{ name: 'Rahul Verma', phone: '(022) 6778 9999' }],
    });

    const entries = await companyAudits(AUDIT_ACTIONS.COMPANY_UPDATED, company._id);
    expect(entries).toHaveLength(1);
    expect(String(entries[0].actorId)).toBe(String(po._id));
    expect(entries[0].before.name).toBe('Tata Consultancy Services');
    expect(entries[0].before.contacts[0].name).toBe('Priya Sharma');
    expect(entries[0].after.name).toBe('TCS Limited');
    expect(entries[0].after.contacts[0].name).toBe('Rahul Verma');
  });

  it('returns 200 without an audit entry when nothing changes', async () => {
    const res = await patch(admin, company._id, {
      name: ' Tata  Consultancy Services ',
      details: 'IT services and consulting',
      contacts: [{ name: 'Priya Sharma', email: 'PRIYA@tcs.com', phone: '+91 98765-43210' }],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.company.name).toBe('Tata Consultancy Services');
    expect(await companyAudits(AUDIT_ACTIONS.COMPANY_UPDATED, company._id)).toHaveLength(0);
  });

  it('a rename to another company name ignoring case gives 409', async () => {
    await createCompany({ name: 'Infosys' });
    const res = await patch(admin, company._id, { name: 'INFOSYS' });
    expect(res.status).toBe(409);
    expect((await Company.findById(company._id)).name).toBe('Tata Consultancy Services');
  });

  it('a change of case in its own name is allowed', async () => {
    const res = await patch(admin, company._id, { name: 'TATA Consultancy Services' });
    expect(res.status).toBe(200);
    expect(res.body.data.company.name).toBe('TATA Consultancy Services');
  });

  it('applies the same rules as create', async () => {
    const res = await patch(admin, company._id, { contacts: [{ name: 'X', email: 'bad' }] });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.contacts.0.email');
  });

  it('rejects an unknown field and an empty body with 400', async () => {
    const unknown = await patch(admin, company._id, { name: 'TCS', active: false });
    expect(unknown.status).toBe(400);

    const empty = await patch(admin, company._id, {});
    expect(empty.status).toBe(400);
    expect(await companyAudits(AUDIT_ACTIONS.COMPANY_UPDATED, company._id)).toHaveLength(0);
  });

  it('returns 404 for an unknown id and 400 for a bad id', async () => {
    expect((await patch(admin, oid(), { details: 'x' })).status).toBe(404);
    expect((await patch(admin, 'not-an-id', { details: 'x' })).status).toBe(400);
  });
});

describe('DELETE', () => {
  it('there is no delete route (404) and the company stays', async () => {
    const company = await createCompany({ name: 'Infosys' });
    const res = await request(app).delete(`/api/companies/${company._id}`).set(authHeader(admin));
    expect(res.status).toBe(404);
    expect(await Company.exists({ _id: company._id })).toBeTruthy();
  });
});
