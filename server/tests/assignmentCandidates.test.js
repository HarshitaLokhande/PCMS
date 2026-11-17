const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PASSWORD_HASH = bcrypt.hashSync('Password123!', 4);

const candidates = (actor, query = {}) =>
  request(app).get('/api/assignments/candidates').query(query).set(authHeader(actor));
const post = (actor, body) =>
  request(app).post('/api/assignments').set(authHeader(actor)).send(body);

let admin;
let deptA;
let deptB;
let catX;
let catY;
let progAX;
let progBX;
let session;
let company;
let po;

const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const targetFor = (prog, overrides = {}) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      packageLpa: 12.5,
      dates: currentDates(),
      targets: [targetFor(progAX)],
      ...overrides,
    })
  );

const createDeptDrive = (dept, prog, overrides = {}) =>
  createDrive({
    level: 'department',
    ownerDepartmentId: dept._id,
    targets: [targetFor(prog)],
    ...overrides,
  });

const createBody = (userId, driveId, overrides = {}) => ({
  userId: String(userId),
  driveId: String(driveId),
  functions: ['interview_rooms'],
  ...overrides,
});

const itemKeys = (item) => Object.keys(item).sort();

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Company.init(),
    Drive.init(),
    CoordinatorAssignment.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [catX, catY] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progAX, progBX] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: catX._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: deptA._id, categoryId: catX._id });
});

describe('GET /api/assignments/candidates admin', () => {
  it('sees active coordinators and volunteers, not other roles, inactive, self or already assigned', async () => {
    const drive = await createDrive();
    const otherDrive = await createDrive();

    const coordinator = await createUser({
      role: 'coordinator',
      name: 'Coord Active',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const volunteer = await createUser({
      role: 'volunteer',
      name: 'Vol Active',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const assignedActive = await createUser({
      role: 'volunteer',
      name: 'Already Active',
      departmentId: deptA._id,
    });
    const assignedInactive = await createUser({
      role: 'coordinator',
      name: 'Already Inactive',
      departmentId: deptA._id,
    });
    const inactive = await createUser({
      role: 'volunteer',
      name: 'Inactive Vol',
      departmentId: deptA._id,
      active: false,
    });
    const otherAdmin = await createUser({ role: 'admin', name: 'Other Admin' });
    const otherPo = await createUser({
      role: 'po',
      name: 'Other PO',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const student = await createUser({ role: 'student', name: 'Student User', departmentId: deptA._id });
    const training = await createUser({
      role: 'training',
      name: 'Training User',
      departmentId: deptA._id,
    });

    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: assignedActive._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
        active: true,
      })
    );
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: assignedInactive._id,
        driveId: drive._id,
        functions: ['assessment'],
        assignedBy: admin._id,
        active: false,
      })
    );

    const res = await candidates(admin, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/no-store/i);
    expect(res.body.data).toEqual({
      items: expect.any(Array),
    });

    const ids = res.body.data.items.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining([String(coordinator._id), String(volunteer._id)]));
    expect(ids).not.toContain(String(admin._id));
    expect(ids).not.toContain(String(assignedActive._id));
    expect(ids).not.toContain(String(assignedInactive._id));
    expect(ids).not.toContain(String(inactive._id));
    expect(ids).not.toContain(String(otherAdmin._id));
    expect(ids).not.toContain(String(otherPo._id));
    expect(ids).not.toContain(String(student._id));
    expect(ids).not.toContain(String(training._id));

    const again = await candidates(admin, { driveId: String(otherDrive._id) });
    expect(again.status).toBe(200);
    const againIds = again.body.data.items.map((row) => row.id);
    expect(againIds).toEqual(
      expect.arrayContaining([
        String(coordinator._id),
        String(volunteer._id),
        String(assignedActive._id),
        String(assignedInactive._id),
      ])
    );
  });
});

describe('GET /api/assignments/candidates PO', () => {
  // D206: PO without a department gets the normal 403 (not an empty list).
  it('sees only own department and category; no department and unseen drive give 403', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const foreignDrive = await createDeptDrive(deptB, progBX);

    const inScope = await createUser({
      role: 'volunteer',
      name: 'In Scope',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const wrongDept = await createUser({
      role: 'volunteer',
      name: 'Wrong Dept',
      departmentId: deptB._id,
      categoryId: catX._id,
    });
    const wrongCat = await createUser({
      role: 'coordinator',
      name: 'Wrong Cat',
      departmentId: deptA._id,
      categoryId: catY._id,
    });

    const res = await candidates(po, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((row) => row.id);
    expect(ids).toContain(String(inScope._id));
    expect(ids).not.toContain(String(wrongDept._id));
    expect(ids).not.toContain(String(wrongCat._id));

    const poNoDept = await createUser({ role: 'po' });
    const noDeptRes = await candidates(poNoDept, { driveId: String(drive._id) });
    expect(noDeptRes.status).toBe(403);
    expect(noDeptRes.body.message).toMatch(/outside your scope/i);

    const missing = String(oid());
    const noDeptMissing = await candidates(poNoDept, { driveId: missing });
    expect(noDeptMissing.status).toBe(403);
    expect(noDeptMissing.body.message).toMatch(/outside your scope/i);

    const unseen = await candidates(po, { driveId: String(foreignDrive._id) });
    expect(unseen.status).toBe(403);
    expect(unseen.body.message).toMatch(/outside your scope/i);
  });

  it('PO without a category matches department only', async () => {
    const poNoCat = await createUser({ role: 'po', departmentId: deptA._id });
    const drive = await createDeptDrive(deptA, progAX);
    const catXUser = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const catYUser = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catY._id,
    });

    const res = await candidates(poNoCat, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining([String(catXUser._id), String(catYUser._id)]));
  });
});

describe('GET /api/assignments/candidates coordinator', () => {
  it('with interview_rooms sees volunteers only, scoped by own department when set', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['interview_rooms', 'assessment'],
        scope: { departmentId: deptA._id },
        assignedBy: admin._id,
      })
    );

    const localVol = await createUser({ role: 'volunteer', name: 'Local Vol', departmentId: deptA._id });
    const foreignVol = await createUser({ role: 'volunteer', name: 'Foreign Vol', departmentId: deptB._id });
    const otherCoord = await createUser({
      role: 'coordinator',
      name: 'Other Coord',
      departmentId: deptA._id,
    });

    const res = await candidates(coordinator, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((row) => row.id);
    expect(ids).toContain(String(localVol._id));
    expect(ids).not.toContain(String(foreignVol._id));
    expect(ids).not.toContain(String(otherCoord._id));
    expect(res.body.data.items.every((row) => row.role === 'volunteer')).toBe(true);
  });

  it('with no department sees all volunteers', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({ role: 'coordinator' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );
    const localVol = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const foreignVol = await createUser({ role: 'volunteer', departmentId: deptB._id });

    const res = await candidates(coordinator, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    const ids = res.body.data.items.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining([String(localVol._id), String(foreignVol._id)]));
  });

  it('without interview_rooms, unassigned or other-drive coordinator get 403; same 403 for missing drive', async () => {
    const drive = await createDrive();
    const otherDrive = await createDrive();
    const missing = String(oid());

    const noRooms = await createUser({ role: 'coordinator', departmentId: deptA._id });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: noRooms._id,
        driveId: drive._id,
        functions: ['assessment'],
        assignedBy: admin._id,
      })
    );

    const unassigned = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const otherDriveCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: otherDriveCoord._id,
        driveId: otherDrive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );

    for (const caller of [noRooms, unassigned, otherDriveCoord]) {
      const res = await candidates(caller, { driveId: String(drive._id) });
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/outside your scope/i);
    }

    const missingRes = await candidates(noRooms, { driveId: missing });
    expect(missingRes.status).toBe(403);
    expect(missingRes.body.message).toMatch(/outside your scope/i);

    expect((await candidates(admin, { driveId: missing })).status).toBe(404);
    expect((await candidates(admin, { driveId: 'not-an-id' })).status).toBe(404);
  });
});

describe('GET /api/assignments/candidates completed and roles', () => {
  it('Completed drive gives 409', async () => {
    const drive = await createDrive({ status: 'Completed' });
    const res = await candidates(admin, { driveId: String(drive._id) });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/completed/i);
  });

  // D206: mayManageDrive before Completed — out-of-scope callers get 403, not 409.
  it('out-of-scope PO and unassigned coordinator get 403 on Completed; managing PO still 409', async () => {
    const foreignCompleted = await createDeptDrive(deptB, progBX, { status: 'Completed' });
    const managedCompleted = await createDeptDrive(deptA, progAX, { status: 'Completed' });

    const unassignedCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });

    const foreignRes = await candidates(po, { driveId: String(foreignCompleted._id) });
    expect(foreignRes.status).toBe(403);
    expect(foreignRes.body.message).toMatch(/outside your scope/i);

    const coordRes = await candidates(unassignedCoord, { driveId: String(foreignCompleted._id) });
    expect(coordRes.status).toBe(403);
    expect(coordRes.body.message).toMatch(/outside your scope/i);

    const managedRes = await candidates(po, { driveId: String(managedCompleted._id) });
    expect(managedRes.status).toBe(409);
    expect(managedRes.body.message).toMatch(/completed/i);
  });

  it.each(['student', 'volunteer', 'training'])('%s gets 403', async (role) => {
    const drive = await createDrive();
    const caller = await createUser({ role, departmentId: deptA._id });
    expect((await candidates(caller, { driveId: String(drive._id) })).status).toBe(403);
  });
});

describe('GET /api/assignments/candidates query validation', () => {
  it('q matches case-insensitively; regex chars are literal; bad q and query give 400', async () => {
    const drive = await createDrive();
    await createUser({ role: 'volunteer', name: 'Ada Lovelace', departmentId: deptA._id });
    await createUser({ role: 'volunteer', name: '.*Star Labs', departmentId: deptA._id });
    await createUser({ role: 'volunteer', name: 'Grace Hopper', departmentId: deptA._id });

    const match = await candidates(admin, { driveId: String(drive._id), q: 'lovelace' });
    expect(match.status).toBe(200);
    expect(match.body.data.items.map((row) => row.name)).toEqual(['Ada Lovelace']);

    const literal = await candidates(admin, { driveId: String(drive._id), q: '.*' });
    expect(literal.status).toBe(200);
    expect(literal.body.data.items.map((row) => row.name)).toEqual(['.*Star Labs']);

    expect((await candidates(admin, { driveId: String(drive._id), q: 'a' })).status).toBe(400);
    expect((await candidates(admin, { driveId: String(drive._id), q: 'x'.repeat(51) })).status).toBe(
      400
    );
    expect((await candidates(admin, {})).status).toBe(400);
    expect(
      (await candidates(admin, { driveId: String(drive._id), extra: '1' })).status
    ).toBe(400);
  });
});

describe('GET /api/assignments/candidates shape, cap and assignability', () => {
  it('items have exactly id, name, email, role; caps at 50 sorted by name then _id', async () => {
    const drive = await createDrive();
    const docs = Array.from({ length: 60 }, (_, index) => ({
      name: `Candidate ${String(index).padStart(2, '0')}`,
      email: `candidate${index}@college.edu`,
      passwordHash: PASSWORD_HASH,
      role: 'volunteer',
      active: true,
      departmentId: deptA._id,
      categoryId: catX._id,
    }));
    const inserted = await User.insertMany(docs);

    const res = await candidates(admin, { driveId: String(drive._id) });
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(50);
    expect(res.body.data.items.every((row) => itemKeys(row).join(',') === 'email,id,name,role')).toBe(
      true
    );

    const expectedNames = inserted
      .map((row) => row.name)
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 50);
    expect(res.body.data.items.map((row) => row.name)).toEqual(expectedNames);
  });

  it('returned candidates can be assigned by the same caller; /candidates is not an id', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptA._id },
        assignedBy: admin._id,
      })
    );
    const volunteer = await createUser({
      role: 'volunteer',
      name: 'Assignable Vol',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const listRes = await candidates(coordinator, { driveId: String(drive._id) });
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items.some((row) => row.id === String(volunteer._id))).toBe(true);

    const sample = listRes.body.data.items.find((row) => row.id === String(volunteer._id));
    const created = await post(coordinator, createBody(sample.id, drive._id));
    expect(created.status).toBe(201);

    // Fixed path is registered; a GET to /candidates must not be treated as /:id.
    const route = await candidates(admin, { driveId: String(drive._id) });
    expect(route.status).toBe(200);
    expect(route.body.code).toBeUndefined();
  });
});
