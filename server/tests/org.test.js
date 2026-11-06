const request = require('supertest');
const app = require('../src/app');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { createUser, authHeader } = require('./helpers/auth');
const { oid, buildDepartment, buildCategory, buildProgramme } = require('./helpers/builders');

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);

const structureAudits = (entityId) =>
  AuditLog.find({ action: AUDIT_ACTIONS.STRUCTURE_CHANGED, entityId }).sort({ at: 1 }).lean();

beforeAll(async () => {
  await Promise.all([Department.init(), Category.init(), Programme.init()]);
});

let admin;
let student;

beforeEach(async () => {
  admin = await createUser({ role: 'admin' });
  student = await createUser({ role: 'student' });
});

describe('authentication and roles', () => {
  it.each(['/api/org/departments', '/api/org/categories', '/api/org/programmes'])(
    'GET %s without a token returns 401',
    async (path) => {
      const res = await request(app).get(path);

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  );

  it('POST without a token returns 401', async () => {
    const res = await request(app).post('/api/org/departments').send({ name: 'Computer Science' });

    expect(res.status).toBe(401);
  });

  it('a student can read all three lists', async () => {
    await Department.create(buildDepartment());
    await Category.create(buildCategory());

    for (const path of ['/api/org/departments', '/api/org/categories', '/api/org/programmes']) {
      const res = await request(app).get(path).set(authHeader(student));
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    }
  });

  it('a student gets 403 on every POST', async () => {
    const dept = await Department.create(buildDepartment());
    const cat = await Category.create(buildCategory());
    const bodies = {
      '/api/org/departments': { name: 'Mechanical' },
      '/api/org/categories': { name: 'Technical' },
      '/api/org/programmes': {
        name: 'MTech IT',
        departmentId: String(dept._id),
        categoryId: String(cat._id),
        durationSemesters: 4,
      },
    };

    for (const [path, body] of Object.entries(bodies)) {
      const res = await request(app).post(path).set(authHeader(student)).send(body);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('a po cannot create a department or a category', async () => {
    const po = await createUser({ role: 'po', departmentId: oid() });

    const dept = await request(app).post('/api/org/departments').set(authHeader(po)).send({ name: 'Civil' });
    const cat = await request(app).post('/api/org/categories').set(authHeader(po)).send({ name: 'Management' });

    expect(dept.status).toBe(403);
    expect(cat.status).toBe(403);
    expect(await Department.countDocuments()).toBe(0);
  });
});

describe('departments and categories', () => {
  it.each([
    ['departments', 'department', Department, 'Department'],
    ['categories', 'category', Category, 'Category'],
  ])('admin creates a %s entry and writes a STRUCTURE_CHANGED audit', async (path, key, Model, entityType) => {
    const res = await request(app)
      .post(`/api/org/${path}`)
      .set(authHeader(admin))
      .send({ name: '  Information Technology  ' });

    expect(res.status).toBe(201);
    expect(res.body.data[key]).toMatchObject({ name: 'Information Technology', active: true });

    const [entry] = await structureAudits(res.body.data[key]._id);
    expect(entry).toMatchObject({ entityType, before: null });
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(entry.after.name).toBe('Information Technology');
    expect(await Model.countDocuments()).toBe(1);
  });

  it.each(['departments', 'categories'])('a duplicate %s name returns 409', async (path) => {
    await request(app).post(`/api/org/${path}`).set(authHeader(admin)).send({ name: 'Technical' });
    const res = await request(app).post(`/api/org/${path}`).set(authHeader(admin)).send({ name: 'Technical' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CONFLICT');
    expect(detailPaths(res)).toEqual(['name']);
  });

  it('renaming to an existing name returns 409', async () => {
    await Department.create({ name: 'Physics' });
    const dept = await Department.create({ name: 'Chemistry' });

    const res = await request(app)
      .patch(`/api/org/departments/${dept._id}`)
      .set(authHeader(admin))
      .send({ name: 'Physics' });

    expect(res.status).toBe(409);
  });

  it('rename and deactivate each write an audit entry with before and after', async () => {
    const dept = await Department.create({ name: 'Electronics' });

    const renamed = await request(app)
      .patch(`/api/org/departments/${dept._id}`)
      .set(authHeader(admin))
      .send({ name: 'Electronics and Telecom' });
    const deactivated = await request(app)
      .patch(`/api/org/departments/${dept._id}`)
      .set(authHeader(admin))
      .send({ active: false });

    expect(renamed.status).toBe(200);
    expect(renamed.body.data.department.name).toBe('Electronics and Telecom');
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.data.department.active).toBe(false);

    const entries = await structureAudits(dept._id);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      entityType: 'Department',
      before: { name: 'Electronics', active: true },
      after: { name: 'Electronics and Telecom', active: true },
    });
    expect(entries[1]).toMatchObject({
      before: { name: 'Electronics and Telecom', active: true },
      after: { name: 'Electronics and Telecom', active: false },
    });
  });

  it('a category can be deactivated and the change is audited', async () => {
    const cat = await Category.create({ name: 'Management' });

    const res = await request(app)
      .patch(`/api/org/categories/${cat._id}`)
      .set(authHeader(admin))
      .send({ active: false });

    expect(res.status).toBe(200);
    const [entry] = await structureAudits(cat._id);
    expect(entry).toMatchObject({ entityType: 'Category', before: { active: true }, after: { active: false } });
  });

  it('a PATCH that changes nothing returns 200 and writes no audit entry', async () => {
    const dept = await Department.create({ name: 'Mathematics' });

    const res = await request(app)
      .patch(`/api/org/departments/${dept._id}`)
      .set(authHeader(admin))
      .send({ name: ' Mathematics ', active: true });

    expect(res.status).toBe(200);
    expect(res.body.data.department.name).toBe('Mathematics');
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('lists are sorted by name and the active filter works', async () => {
    await Department.create({ name: 'Zoology' });
    await Department.create({ name: 'Botany', active: false });
    await Department.create({ name: 'Anthropology' });

    const all = await request(app).get('/api/org/departments').set(authHeader(student));
    const active = await request(app).get('/api/org/departments?active=true').set(authHeader(student));
    const inactive = await request(app).get('/api/org/departments?active=false').set(authHeader(student));

    expect(all.body.data.map((d) => d.name)).toEqual(['Anthropology', 'Botany', 'Zoology']);
    expect(active.body.data.map((d) => d.name)).toEqual(['Anthropology', 'Zoology']);
    expect(inactive.body.data.map((d) => d.name)).toEqual(['Botany']);
  });

  it('an invalid active filter returns 400', async () => {
    const res = await request(app).get('/api/org/categories?active=yes').set(authHeader(student));

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['query.active']);
  });
});

describe('programmes', () => {
  let dept;
  let otherDept;
  let cat;
  let po;

  beforeEach(async () => {
    dept = await Department.create({ name: 'Information Technology' });
    otherDept = await Department.create({ name: 'Mechanical' });
    cat = await Category.create({ name: 'Technical' });
    po = await createUser({ role: 'po', departmentId: dept._id, categoryId: cat._id });
  });

  const programmeBody = (overrides = {}) => ({
    name: 'Integrated MTech IT',
    departmentId: String(dept._id),
    categoryId: String(cat._id),
    durationSemesters: 10,
    ...overrides,
  });

  const postProgramme = (user, body) =>
    request(app).post('/api/org/programmes').set(authHeader(user)).send(body);

  it('admin creates a 10-semester programme and placement starts after semester 8 by default', async () => {
    const res = await postProgramme(admin, programmeBody());

    expect(res.status).toBe(201);
    expect(res.body.data.programme).toMatchObject({
      name: 'Integrated MTech IT',
      durationSemesters: 10,
      placementStartsAfterSemester: 8,
      active: true,
    });
    const [entry] = await structureAudits(res.body.data.programme._id);
    expect(entry).toMatchObject({ entityType: 'Programme', before: null });
    expect(entry.after.placementStartsAfterSemester).toBe(8);
  });

  it('keeps an explicit placementStartsAfterSemester', async () => {
    const res = await postProgramme(admin, programmeBody({ placementStartsAfterSemester: 6 }));

    expect(res.status).toBe(201);
    expect(res.body.data.programme.placementStartsAfterSemester).toBe(6);
  });

  it('rejects a placement start larger than the duration on create', async () => {
    const res = await postProgramme(admin, programmeBody({ durationSemesters: 4, placementStartsAfterSemester: 5 }));

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.placementStartsAfterSemester');
  });

  it('a po creates a programme in their own department', async () => {
    const res = await postProgramme(po, programmeBody());

    expect(res.status).toBe(201);
    expect(res.body.data.programme.departmentId).toBe(String(dept._id));
  });

  it('a po gets 403 creating a programme in another department', async () => {
    const res = await postProgramme(po, programmeBody({ departmentId: String(otherDept._id) }));

    expect(res.status).toBe(403);
    expect(await Programme.countDocuments()).toBe(0);
  });

  it('a po without a department cannot create programmes', async () => {
    const poWithoutDept = await createUser({ role: 'po' });

    const res = await postProgramme(poWithoutDept, programmeBody());

    expect(res.status).toBe(403);
  });

  it('a po gets 403 patching a programme in another department', async () => {
    const other = await Programme.create(buildProgramme({ departmentId: otherDept._id, categoryId: cat._id }));

    const res = await request(app)
      .patch(`/api/org/programmes/${other._id}`)
      .set(authHeader(po))
      .send({ name: 'Renamed' });

    expect(res.status).toBe(403);
    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('a po can patch a programme in their own department', async () => {
    const own = await Programme.create(buildProgramme({ departmentId: dept._id, categoryId: cat._id }));

    const res = await request(app)
      .patch(`/api/org/programmes/${own._id}`)
      .set(authHeader(po))
      .send({ active: false });

    expect(res.status).toBe(200);
    expect(res.body.data.programme.active).toBe(false);
  });

  it('returns 400 when the department is inactive', async () => {
    await Department.findById(dept._id).then((d) => d.set({ active: false }).save());

    const res = await postProgramme(admin, programmeBody());

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.departmentId']);
  });

  it('returns 400 when the department or category does not exist', async () => {
    const noDept = await postProgramme(admin, programmeBody({ departmentId: String(oid()) }));
    const noCat = await postProgramme(admin, programmeBody({ categoryId: String(oid()) }));

    expect(noDept.status).toBe(400);
    expect(noCat.status).toBe(400);
    expect(detailPaths(noCat)).toEqual(['body.categoryId']);
  });

  it('returns 400 when the category is inactive', async () => {
    await Category.findById(cat._id).then((c) => c.set({ active: false }).save());

    const res = await postProgramme(admin, programmeBody());

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.categoryId']);
  });

  it('allows the same programme name in another department but not in the same one', async () => {
    const first = await postProgramme(admin, programmeBody({ name: 'MBA' }));
    const otherDeptSameName = await postProgramme(admin, programmeBody({ name: 'MBA', departmentId: String(otherDept._id) }));
    const sameDeptSameName = await postProgramme(admin, programmeBody({ name: 'MBA' }));

    expect(first.status).toBe(201);
    expect(otherDeptSameName.status).toBe(201);
    expect(sameDeptSameName.status).toBe(409);
    expect(sameDeptSameName.body.code).toBe('CONFLICT');
  });

  it('returns 400 when shrinking durationSemesters below the stored start semester', async () => {
    const created = await postProgramme(admin, programmeBody());
    const id = created.body.data.programme._id;

    const res = await request(app)
      .patch(`/api/org/programmes/${id}`)
      .set(authHeader(admin))
      .send({ durationSemesters: 6 });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    const stored = await Programme.findById(id).lean();
    expect(stored.durationSemesters).toBe(10);
  });

  it('keeps the stored start semester when durationSemesters changes and still fits', async () => {
    const created = await postProgramme(admin, programmeBody());
    const id = created.body.data.programme._id;

    const res = await request(app)
      .patch(`/api/org/programmes/${id}`)
      .set(authHeader(admin))
      .send({ durationSemesters: 9 });

    expect(res.status).toBe(200);
    expect(res.body.data.programme).toMatchObject({ durationSemesters: 9, placementStartsAfterSemester: 8 });
    const entries = await structureAudits(id);
    expect(entries[1]).toMatchObject({
      before: { durationSemesters: 10 },
      after: { durationSemesters: 9, placementStartsAfterSemester: 8 },
    });
  });

  it('rejects departmentId in a programme PATCH', async () => {
    const created = await postProgramme(admin, programmeBody());

    const res = await request(app)
      .patch(`/api/org/programmes/${created.body.data.programme._id}`)
      .set(authHeader(admin))
      .send({ departmentId: String(otherDept._id) });

    expect(res.status).toBe(400);
    const stored = await Programme.findById(created.body.data.programme._id).lean();
    expect(String(stored.departmentId)).toBe(String(dept._id));
  });

  it('filters programmes by department, category and active', async () => {
    const otherCat = await Category.create({ name: 'Management' });
    await Programme.create(buildProgramme({ name: 'BTech', departmentId: dept._id, categoryId: cat._id }));
    await Programme.create(buildProgramme({ name: 'MBA', departmentId: otherDept._id, categoryId: otherCat._id }));
    await Programme.create(
      buildProgramme({ name: 'Archived', departmentId: dept._id, categoryId: cat._id, active: false })
    );

    const get = (query) => request(app).get(`/api/org/programmes${query}`).set(authHeader(student));
    const names = (res) => res.body.data.map((p) => p.name);

    expect(names(await get(''))).toEqual(['Archived', 'BTech', 'MBA']);
    expect(names(await get(`?departmentId=${dept._id}`))).toEqual(['Archived', 'BTech']);
    expect(names(await get(`?categoryId=${otherCat._id}`))).toEqual(['MBA']);
    expect(names(await get(`?departmentId=${dept._id}&active=true`))).toEqual(['BTech']);
    expect(names(await get('?active=false'))).toEqual(['Archived']);
  });
});

describe('ids, missing records and DELETE', () => {
  it.each(['departments', 'categories', 'programmes'])('PATCH /api/org/%s/:id with a bad id returns 400', async (path) => {
    const res = await request(app).patch(`/api/org/${path}/not-an-id`).set(authHeader(admin)).send({ active: false });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['params.id']);
  });

  it.each(['departments', 'categories', 'programmes'])('PATCH /api/org/%s/:id with an unknown id returns 404', async (path) => {
    const res = await request(app).patch(`/api/org/${path}/${oid()}`).set(authHeader(admin)).send({ active: false });

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('a bad departmentId filter on the programme list returns 400', async () => {
    const res = await request(app).get('/api/org/programmes?departmentId=abc').set(authHeader(student));

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['query.departmentId']);
  });

  it('DELETE on any org path returns 404 and removes nothing', async () => {
    const dept = await Department.create(buildDepartment());
    const cat = await Category.create(buildCategory());
    const prog = await Programme.create(buildProgramme({ departmentId: dept._id, categoryId: cat._id }));

    const paths = [
      '/api/org/departments',
      `/api/org/departments/${dept._id}`,
      `/api/org/categories/${cat._id}`,
      `/api/org/programmes/${prog._id}`,
    ];
    for (const path of paths) {
      const res = await request(app).delete(path).set(authHeader(admin));
      expect(res.status).toBe(404);
    }
    expect(await Department.countDocuments()).toBe(1);
    expect(await Category.countDocuments()).toBe(1);
    expect(await Programme.countDocuments()).toBe(1);
  });
});

describe('validation errors use the standard format', () => {
  it('a short name returns 400 with code, message and details', async () => {
    const res = await request(app).post('/api/org/departments').set(authHeader(admin)).send({ name: ' a ' });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: [expect.objectContaining({ path: 'body.name' })],
    });
  });

  it('an empty PATCH body returns 400', async () => {
    const dept = await Department.create(buildDepartment());

    const res = await request(app).patch(`/api/org/departments/${dept._id}`).set(authHeader(admin)).send({});

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a non-integer or out-of-range durationSemesters', async () => {
    const dept = await Department.create(buildDepartment());
    const cat = await Category.create(buildCategory());
    const base = { name: 'MSc', departmentId: String(dept._id), categoryId: String(cat._id) };

    for (const durationSemesters of [0, 21, 4.5, '4']) {
      const res = await request(app)
        .post('/api/org/programmes')
        .set(authHeader(admin))
        .send({ ...base, durationSemesters });
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.durationSemesters');
    }
  });
});
