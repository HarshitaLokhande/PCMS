const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const {
  generateTempPassword,
  TEMP_PASSWORD_ALPHABET,
  TEMP_PASSWORD_LENGTH,
} = require('../src/utils/tempPassword');
const { createUser, authHeader } = require('./helpers/auth');
const { oid, buildDepartment, buildCategory } = require('./helpers/builders');

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);

const userAudits = (action, entityId) => AuditLog.find({ action, entityId }).lean();

let admin;
let dept;
let otherDept;
let cat;
let po;

const newStaff = (overrides = {}) => ({
  name: 'Ravi Kumar',
  email: 'ravi.kumar@college.edu',
  role: 'coordinator',
  ...overrides,
});

const post = (actor, body) => request(app).post('/api/users').set(authHeader(actor)).send(body);
const list = (actor, query = {}) => request(app).get('/api/users').query(query).set(authHeader(actor));
const patch = (actor, id, body) =>
  request(app).patch(`/api/users/${id}`).set(authHeader(actor)).send(body);

beforeAll(async () => {
  await Promise.all([User.init(), Department.init(), Category.init()]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  dept = await Department.create(buildDepartment({ name: 'Information Technology' }));
  otherDept = await Department.create(buildDepartment({ name: 'Mechanical' }));
  cat = await Category.create(buildCategory({ name: 'Technical' }));
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: dept._id, categoryId: cat._id });
});

describe('authentication and roles', () => {
  it('every route returns 401 without a token', async () => {
    const id = String(oid());
    const responses = [
      await request(app).post('/api/users').send(newStaff()),
      await request(app).get('/api/users'),
      await request(app).patch(`/api/users/${id}`).send({ name: 'New Name' }),
    ];

    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it.each(['student', 'coordinator'])('a %s gets 403 on all three routes', async (role) => {
    const caller = await createUser({ role, departmentId: dept._id });
    const target = await createUser({ role: 'volunteer', departmentId: dept._id });

    const responses = [
      await post(caller, newStaff()),
      await list(caller),
      await patch(caller, target._id, { name: 'New Name' }),
    ];

    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    expect(await User.exists({ email: 'ravi.kumar@college.edu' })).toBeNull();
    expect(await AuditLog.countDocuments()).toBe(0);
  });
});

describe('POST /api/users', () => {
  it.each([
    ['po', { departmentId: 'dept', categoryId: 'cat' }],
    ['coordinator', { departmentId: 'dept' }],
    ['volunteer', {}],
    ['training', {}],
  ])('admin creates a %s account', async (role, ids) => {
    const body = newStaff({ role, email: `${role}@college.edu` });
    if (ids.departmentId) body.departmentId = String(dept._id);
    if (ids.categoryId) body.categoryId = String(cat._id);

    const res = await post(admin, body);

    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ name: 'Ravi Kumar', email: `${role}@college.edu`, role, active: true });
    expect(typeof res.body.data.temporaryPassword).toBe('string');

    const [entry] = await userAudits(AUDIT_ACTIONS.USER_CREATED, res.body.data.user._id);
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(entry.after.role).toBe(role);
  });

  it.each(['admin', 'student'])('admin cannot create a %s account', async (role) => {
    const res = await post(admin, newStaff({ role }));

    expect(res.status).toBe(403);
    expect(await User.exists({ email: 'ravi.kumar@college.edu' })).toBeNull();
  });

  it('a po account needs both departmentId and categoryId', async () => {
    const noCategory = await post(admin, newStaff({ role: 'po', departmentId: String(dept._id) }));
    const noDepartment = await post(admin, newStaff({ role: 'po', categoryId: String(cat._id) }));

    expect(noCategory.status).toBe(400);
    expect(detailPaths(noCategory)).toEqual(['body.categoryId']);
    expect(noDepartment.status).toBe(400);
    expect(detailPaths(noDepartment)).toEqual(['body.departmentId']);
  });

  it('an unknown or inactive department returns 400', async () => {
    const inactive = await Department.create(buildDepartment({ name: 'Closed', active: false }));

    const unknown = await post(admin, newStaff({ departmentId: String(oid()) }));
    const closed = await post(admin, newStaff({ departmentId: String(inactive._id) }));

    expect(unknown.status).toBe(400);
    expect(closed.status).toBe(400);
    expect(detailPaths(closed)).toEqual(['body.departmentId']);
  });

  it('a po creates a coordinator in their own department and category', async () => {
    const res = await post(po, newStaff());

    expect(res.status).toBe(201);
    expect(res.body.data.user.departmentId).toBe(String(dept._id));
    expect(res.body.data.user.categoryId).toBe(String(cat._id));

    const [entry] = await userAudits(AUDIT_ACTIONS.USER_CREATED, res.body.data.user._id);
    expect(String(entry.actorId)).toBe(String(po._id));
  });

  it('a po sending another departmentId gets 403', async () => {
    const res = await post(po, newStaff({ departmentId: String(otherDept._id) }));

    expect(res.status).toBe(403);
    expect(await User.exists({ email: 'ravi.kumar@college.edu' })).toBeNull();
  });

  it.each(['po', 'training'])('a po cannot create a %s account', async (role) => {
    const res = await post(po, newStaff({ role }));

    expect(res.status).toBe(403);
  });

  it('the created user can log in with the temporary password', async () => {
    const created = await post(admin, newStaff());

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ravi.kumar@college.edu', password: created.body.data.temporaryPassword });

    expect(login.status).toBe(200);
    expect(login.body.data.user.role).toBe('coordinator');
  });

  it('neither the response nor the audit entry holds the hash or the plain password', async () => {
    const res = await post(admin, newStaff());
    const { user, temporaryPassword } = res.body.data;

    expect(user.passwordHash).toBeUndefined();
    expect(JSON.stringify(user)).not.toContain(temporaryPassword);

    const [entry] = await userAudits(AUDIT_ACTIONS.USER_CREATED, user._id);
    const stored = JSON.stringify(entry);
    expect(stored).not.toContain('passwordHash');
    expect(stored).not.toContain(temporaryPassword);

    const saved = await User.findById(user._id).select('+passwordHash').lean();
    expect(saved.passwordHash).not.toBe(temporaryPassword);
    expect(await bcrypt.compare(temporaryPassword, saved.passwordHash)).toBe(true);
  });

  it('a duplicate email returns 409', async () => {
    await post(admin, newStaff());
    const res = await post(admin, newStaff({ email: 'RAVI.KUMAR@college.edu' }));

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(await User.countDocuments({ email: 'ravi.kumar@college.edu' })).toBe(1);
  });

  it('server-controlled fields in the body are ignored', async () => {
    const res = await post(admin, newStaff({ active: false, passwordHash: 'x', password: 'chosen-by-client' }));

    expect(res.status).toBe(201);
    expect(res.body.data.user.active).toBe(true);
    expect(res.body.data.temporaryPassword).not.toBe('chosen-by-client');
  });
});

describe('GET /api/users', () => {
  it('paginates and returns meta', async () => {
    for (let i = 0; i < 3; i += 1) {
      await createUser({ role: 'volunteer', name: `Volunteer ${i}` });
    }

    const first = await list(admin, { page: 1, limit: 2 });
    const second = await list(admin, { page: 2, limit: 2 });

    expect(first.status).toBe(200);
    expect(first.body.meta).toEqual({ page: 1, limit: 2, total: 5 });
    expect(first.body.data).toHaveLength(2);
    expect(second.body.data).toHaveLength(2);
    const ids = [...first.body.data, ...second.body.data].map((u) => u._id);
    expect(new Set(ids).size).toBe(4);
  });

  it('uses page 1 and limit 20 by default and rejects a limit over 100', async () => {
    const defaults = await list(admin);
    const tooBig = await list(admin, { limit: 101 });

    expect(defaults.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(tooBig.status).toBe(400);
  });

  it('filters by role, active and q', async () => {
    await createUser({ role: 'coordinator', name: 'Asha Patil', email: 'asha@college.edu' });
    await createUser({ role: 'coordinator', name: 'Bala Rao', email: 'bala@college.edu', active: false });
    await createUser({ role: 'volunteer', name: 'Chitra', email: 'chitra.asha@college.edu' });

    const coordinators = await list(admin, { role: 'coordinator' });
    const inactive = await list(admin, { active: 'false' });
    const byName = await list(admin, { q: 'ash' });
    const byEmail = await list(admin, { q: 'CHITRA' });

    expect(coordinators.body.data.map((u) => u.name).sort()).toEqual(['Asha Patil', 'Bala Rao']);
    expect(inactive.body.data.map((u) => u.name)).toEqual(['Bala Rao']);
    expect(byName.body.data.map((u) => u.name)).toEqual(['Asha Patil']);
    expect(byEmail.body.data.map((u) => u.name)).toEqual(['Chitra']);
  });

  it('a po sees only coordinators and volunteers of their own department', async () => {
    await createUser({ role: 'coordinator', name: 'Own Coordinator', departmentId: dept._id });
    await createUser({ role: 'volunteer', name: 'Own Volunteer', departmentId: dept._id });
    await createUser({ role: 'student', name: 'Own Student', departmentId: dept._id });
    await createUser({ role: 'coordinator', name: 'Other Coordinator', departmentId: otherDept._id });

    const all = await list(po);
    const asPo = await list(po, { role: 'po' });

    expect(all.status).toBe(200);
    expect(all.body.data.map((u) => u.name).sort()).toEqual(['Own Coordinator', 'Own Volunteer']);
    expect(all.body.meta.total).toBe(2);
    expect(asPo.body.data).toEqual([]);
  });

  it('never returns password or reset fields', async () => {
    await User.updateOne({ _id: po._id }, { resetTokenHash: 'h', resetTokenExpires: new Date() });

    const res = await list(admin);

    for (const user of res.body.data) {
      expect(user).not.toHaveProperty('passwordHash');
      expect(user).not.toHaveProperty('resetTokenHash');
      expect(user).not.toHaveProperty('resetTokenExpires');
    }
  });

  it('q with ".*" does not crash and matches literally', async () => {
    await createUser({ role: 'volunteer', name: '.*Dot Star', email: 'dotstar@college.edu' });

    const res = await list(admin, { q: '.*' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((u) => u.name)).toEqual(['.*Dot Star']);
  });
});

describe('PATCH /api/users/:id', () => {
  it('admin updates name and writes USER_UPDATED with before and after', async () => {
    const target = await createUser({ role: 'coordinator', name: 'Old Name', departmentId: dept._id });

    const res = await patch(admin, target._id, { name: 'New Name' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe('New Name');
    const [entry] = await userAudits(AUDIT_ACTIONS.USER_UPDATED, target._id);
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(entry.before.name).toBe('Old Name');
    expect(entry.after.name).toBe('New Name');
    expect(JSON.stringify(entry)).not.toContain('passwordHash');
  });

  it('active false makes that user\'s token fail on GET /api/auth/me', async () => {
    const target = await createUser({ role: 'coordinator', departmentId: dept._id });
    const before = await request(app).get('/api/auth/me').set(authHeader(target));
    expect(before.status).toBe(200);

    const res = await patch(po, target._id, { active: false });
    const after = await request(app).get('/api/auth/me').set(authHeader(target));

    expect(res.status).toBe(200);
    expect(after.status).toBe(401);
  });

  it('a user cannot change their own active flag', async () => {
    const res = await patch(admin, admin._id, { active: false });

    expect(res.status).toBe(403);
    expect((await User.findById(admin._id)).active).toBe(true);
  });

  it('a po patching a coordinator of another department gets 403', async () => {
    const target = await createUser({ role: 'coordinator', departmentId: otherDept._id });

    const res = await patch(po, target._id, { name: 'Changed' });

    expect(res.status).toBe(403);
  });

  it('a po cannot change departmentId or categoryId', async () => {
    const target = await createUser({ role: 'coordinator', departmentId: dept._id });

    const res = await patch(po, target._id, { departmentId: String(dept._id) });

    expect(res.status).toBe(403);
  });

  it('a po cannot edit another po', async () => {
    const otherPo = await createUser({ role: 'po', departmentId: dept._id, categoryId: cat._id });

    const res = await patch(po, otherPo._id, { name: 'Changed' });

    expect(res.status).toBe(403);
  });

  it.each(['admin', 'student'])('admin patching a %s account gets 403', async (role) => {
    const target = await createUser({ role });

    const res = await patch(admin, target._id, { name: 'Changed' });

    expect(res.status).toBe(403);
  });

  it('admin reassigns a coordinator to another department', async () => {
    const target = await createUser({ role: 'coordinator', departmentId: dept._id });

    const res = await patch(admin, target._id, { departmentId: String(otherDept._id) });

    expect(res.status).toBe(200);
    expect(res.body.data.user.departmentId).toBe(String(otherDept._id));
  });

  it('a po account must keep both departmentId and categoryId', async () => {
    const res = await patch(admin, po._id, { categoryId: null });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.categoryId']);
    expect(String((await User.findById(po._id)).categoryId)).toBe(String(cat._id));
  });

  it('unknown fields return 400', async () => {
    const target = await createUser({ role: 'coordinator', departmentId: dept._id });

    const res = await patch(admin, target._id, { role: 'admin' });

    expect(res.status).toBe(400);
    expect((await User.findById(target._id)).role).toBe('coordinator');
  });

  it('a bad id returns 400 and an unknown id returns 404', async () => {
    const bad = await patch(admin, 'not-an-id', { name: 'Changed' });
    const unknown = await patch(admin, oid(), { name: 'Changed' });

    expect(bad.status).toBe(400);
    expect(unknown.status).toBe(404);
  });

  it('a patch with no change writes no audit entry', async () => {
    const target = await createUser({ role: 'coordinator', name: 'Same Name', departmentId: dept._id });

    const res = await patch(admin, target._id, {
      name: 'Same Name',
      active: true,
      departmentId: String(dept._id),
      categoryId: null,
    });

    expect(res.status).toBe(200);
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.USER_UPDATED })).toBe(0);
  });
});

describe('generateTempPassword', () => {
  it('has 14 characters from the allowed alphabet, without look-alikes', () => {
    const password = generateTempPassword();

    expect(password).toHaveLength(TEMP_PASSWORD_LENGTH);
    expect(TEMP_PASSWORD_LENGTH).toBe(14);
    for (const ch of password) expect(TEMP_PASSWORD_ALPHABET).toContain(ch);
    for (const ch of ['0', 'O', 'o', '1', 'l', 'I']) expect(TEMP_PASSWORD_ALPHABET).not.toContain(ch);
  });

  it('two calls give different passwords', () => {
    expect(generateTempPassword()).not.toBe(generateTempPassword());
  });
});
