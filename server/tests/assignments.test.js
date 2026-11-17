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
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const authenticate = require('../src/middleware/authenticate');
const requireAssignment = require('../src/middleware/requireAssignment');
const { findActiveAssignment, hasFunction } = require('../src/services/scopeService');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { ok } = require('../src/utils/response');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { makeTestApp } = require('./helpers/testApp');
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

const ALL_FUNCTIONS = [
  'registration_verification',
  'assessment',
  'interview_rooms',
  'movement_attendance',
  'results_status',
  'company_communication',
];

const post = (actor, body) =>
  request(app).post('/api/assignments').set(authHeader(actor)).send(body);
const patch = (actor, id, body) =>
  request(app).patch(`/api/assignments/${id}`).set(authHeader(actor)).send(body);
const list = (actor, query = {}) =>
  request(app).get('/api/assignments').query(query).set(authHeader(actor));
const listMine = (actor) => request(app).get('/api/assignments/mine').set(authHeader(actor));
const audits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.ASSIGNMENT_CHANGED, ...filter }).lean();
const notificationsOf = (user, filter = {}) =>
  Notification.find({ userId: user._id, ...filter }).lean();

const fromParam = (name) => (req) => req.params[name];
const guardApp = makeTestApp((testApp) => {
  testApp.get(
    '/drives/:driveId/rooms',
    authenticate,
    requireAssignment({ driveId: fromParam('driveId'), functions: ['interview_rooms'] }),
    (req, res) => ok(res, { scope: req.scope })
  );
});

let admin;
let deptA;
let deptB;
let catX;
let catY;
let progAX;
let progBX;
let progAY;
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
    AuditLog.init(),
    Notification.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [catX, catY] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progAX, progBX, progAY] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catY._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: deptA._id, categoryId: catX._id });
});

describe('POST /api/assignments create', () => {
  it('admin creates a coordinator and a volunteer assignment with audit and notification', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const coordRes = await post(
      admin,
      createBody(coordinator._id, drive._id, {
        functions: ['registration_verification', 'interview_rooms'],
        scope: { departmentId: String(deptA._id) },
      })
    );
    expect(coordRes.status).toBe(201);
    expect(coordRes.body.data).toMatchObject({
      userId: String(coordinator._id),
      driveId: String(drive._id),
      functions: ['registration_verification', 'interview_rooms'],
      assignedBy: String(admin._id),
      active: true,
    });
    expect(coordRes.body.data.scope.departmentId).toBe(String(deptA._id));

    const volRes = await post(admin, createBody(volunteer._id, drive._id));
    expect(volRes.status).toBe(201);
    expect(volRes.body.data.assignedBy).toBe(String(admin._id));
    expect(volRes.body.data.scope).toEqual({
      departmentId: null,
      categoryId: null,
      programmeIds: [],
    });

    const entries = await audits({ entityId: coordRes.body.data.id });
    expect(entries).toHaveLength(1);
    expect(entries[0].before).toBeNull();
    expect(entries[0].after).toMatchObject({
      functions: ['registration_verification', 'interview_rooms'],
      active: true,
    });
    expect(String(entries[0].actorId)).toBe(String(admin._id));
    expect(String(entries[0].driveId)).toBe(String(drive._id));

    const notes = await notificationsOf(coordinator, { type: 'assignment' });
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain('Infosys');
    expect(notes[0].message).toContain('Engineer');
    expect(notes[0].message).toMatch(/registration and verification/i);
  });

  it('strict body rejects assignedBy, role or active', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });

    const res = await post(
      admin,
      createBody(volunteer._id, drive._id, {
        assignedBy: String(oid()),
        role: 'admin',
        active: false,
      })
    );
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/assignments validation', () => {
  it('rejects missing, unknown, duplicate and too many functions, unknown fields and bad ids', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const base = { userId: String(volunteer._id), driveId: String(drive._id) };

    const cases = [
      { ...base },
      { ...base, functions: ['not_a_function'] },
      { ...base, functions: ['interview_rooms', 'interview_rooms'] },
      { ...base, functions: [...ALL_FUNCTIONS, 'interview_rooms'] },
      { ...base, functions: ['interview_rooms'], extra: true },
      { ...base, functions: ['interview_rooms'], userId: 'bad' },
      { ...base, functions: ['interview_rooms'], scope: { departmentId: 'bad' } },
    ];

    for (const body of cases) {
      const res = await post(admin, body);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('coordinator assignee needs a scope part; empty scope object is 400; volunteer without scope is 201', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });

    const noScope = await post(admin, createBody(coordinator._id, drive._id));
    expect(noScope.status).toBe(400);

    const emptyScope = await post(
      admin,
      createBody(coordinator._id, drive._id, { scope: {} })
    );
    expect(emptyScope.status).toBe(400);

    const volunteerOk = await post(admin, createBody(volunteer._id, drive._id));
    expect(volunteerOk.status).toBe(201);
  });
});

describe('POST /api/assignments assignee rules', () => {
  it('rejects admin, po, student and training assignees, inactive users and self', async () => {
    const drive = await createDrive();
    const otherAdmin = await createUser({ role: 'admin' });
    const student = await createUser({ role: 'student', departmentId: deptA._id });
    const training = await createUser({ role: 'training', departmentId: deptA._id });
    const inactive = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      active: false,
    });
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });

    for (const assignee of [otherAdmin, po, student, training]) {
      const res = await post(admin, createBody(assignee._id, drive._id));
      expect(res.status).toBe(400);
    }

    const inactiveRes = await post(admin, createBody(inactive._id, drive._id));
    expect(inactiveRes.status).toBe(400);

    const selfRes = await post(coordinator, createBody(coordinator._id, drive._id));
    expect(selfRes.status).toBe(403);
  });

  it('missing user or drive is 404 for admin and 403 for PO', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const missing = String(oid());

    expect((await post(admin, createBody(missing, drive._id))).status).toBe(404);
    expect((await post(admin, createBody(volunteer._id, missing))).status).toBe(404);
    expect((await post(po, createBody(missing, drive._id))).status).toBe(403);
    expect((await post(po, createBody(volunteer._id, missing))).status).toBe(403);
  });
});

describe('POST /api/assignments duplicates', () => {
  it('duplicate same user and drive gives 409 and creates nothing extra', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const first = await post(admin, createBody(volunteer._id, drive._id));
    expect(first.status).toBe(201);

    const second = await post(admin, createBody(volunteer._id, drive._id));
    expect(second.status).toBe(409);
    expect(second.body.message).toMatch(/already assigned/i);
    expect(await CoordinatorAssignment.countDocuments({ userId: volunteer._id, driveId: drive._id })).toBe(1);
  });

  it('two simultaneous creates for the same pair give one 201 and one 409', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const body = createBody(volunteer._id, drive._id);

    const results = await Promise.all([post(admin, body), post(admin, body)]);
    const statuses = results.map((res) => res.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await CoordinatorAssignment.countDocuments({ userId: volunteer._id, driveId: drive._id })).toBe(1);
  });
});

describe('POST /api/assignments PO rules', () => {
  it('allows an in-scope drive and assignee and fills a missing scope', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const res = await post(po, createBody(volunteer._id, drive._id));
    expect(res.status).toBe(201);
    expect(res.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catX._id),
    });
  });

  it('rejects another department assignee, unseen drive, foreign scope and programmes, and wrong category', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const foreignDrive = await createDeptDrive(deptB, progBX);
    const local = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const foreign = await createUser({
      role: 'volunteer',
      departmentId: deptB._id,
      categoryId: catX._id,
    });
    const wrongCat = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catY._id,
    });

    expect((await post(po, createBody(foreign._id, drive._id))).status).toBe(403);
    expect((await post(po, createBody(local._id, foreignDrive._id))).status).toBe(403);
    expect(
      (
        await post(
          po,
          createBody(local._id, drive._id, { scope: { departmentId: String(deptB._id) } })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await post(
          po,
          createBody(local._id, drive._id, { scope: { programmeIds: [String(progBX._id)] } })
        )
      ).status
    ).toBe(403);
    expect(
      (
        await post(
          po,
          createBody(local._id, drive._id, { scope: { categoryId: String(catY._id) } })
        )
      ).status
    ).toBe(403);
    expect((await post(po, createBody(wrongCat._id, drive._id))).status).toBe(403);
  });

  // D197: PO scope is filled from the PO's own department and category.
  it('PO with a category fills department when only categoryId is sent', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const res = await post(
      po,
      createBody(volunteer._id, drive._id, { scope: { categoryId: String(catX._id) } })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catX._id),
    });
  });

  it('PO with a category fills category when only departmentId is sent', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const res = await post(
      po,
      createBody(volunteer._id, drive._id, { scope: { departmentId: String(deptA._id) } })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catX._id),
    });
  });

  it('PO with a category rejects other-category programmes and accepts matching ones', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    expect(
      (
        await post(
          po,
          createBody(volunteer._id, drive._id, { scope: { programmeIds: [String(progAY._id)] } })
        )
      ).status
    ).toBe(403);

    const ok = await post(
      po,
      createBody(volunteer._id, drive._id, { scope: { programmeIds: [String(progAX._id)] } })
    );
    expect(ok.status).toBe(201);
    expect(ok.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catX._id),
      programmeIds: [String(progAX._id)],
    });
  });

  it('PO with a category fills department and category when only programmeIds are sent', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const res = await post(
      po,
      createBody(volunteer._id, drive._id, { scope: { programmeIds: [String(progAX._id)] } })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catX._id),
      programmeIds: [String(progAX._id)],
    });
  });

  it('PO without a category fills department from programmes and accepts a sent category', async () => {
    const poNoCat = await createUser({ role: 'po', departmentId: deptA._id });
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const other = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catY._id,
    });

    const byProgramme = await post(
      poNoCat,
      createBody(volunteer._id, drive._id, { scope: { programmeIds: [String(progAX._id)] } })
    );
    expect(byProgramme.status).toBe(201);
    expect(byProgramme.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: null,
      programmeIds: [String(progAX._id)],
    });

    const withCategory = await post(
      poNoCat,
      createBody(other._id, drive._id, {
        scope: { categoryId: String(catY._id), programmeIds: [String(progAY._id)] },
      })
    );
    expect(withCategory.status).toBe(201);
    expect(withCategory.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catY._id),
      programmeIds: [String(progAY._id)],
    });
  });
});

describe('POST /api/assignments coordinator rules', () => {
  it('can assign a volunteer with a subset of functions and a scope inside theirs', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['interview_rooms', 'movement_attendance', 'assessment'],
        scope: { departmentId: deptA._id, programmeIds: [progAX._id] },
        assignedBy: admin._id,
      })
    );

    const res = await post(
      coordinator,
      createBody(volunteer._id, drive._id, {
        functions: ['interview_rooms', 'movement_attendance'],
        scope: { departmentId: String(deptA._id), programmeIds: [String(progAX._id)] },
      })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.assignedBy).toBe(String(coordinator._id));
  });

  it('rejects missing interview_rooms, extra functions, scope outside, coordinator assignee, foreign drive and other-department volunteer', async () => {
    const drive = await createDrive();
    const otherDrive = await createDrive();
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const otherCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const foreignVol = await createUser({ role: 'volunteer', departmentId: deptB._id });

    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['assessment'],
        scope: { departmentId: deptA._id },
        assignedBy: admin._id,
      })
    );

    expect((await post(coordinator, createBody(volunteer._id, drive._id))).status).toBe(403);

    await CoordinatorAssignment.findOneAndUpdate(
      { userId: coordinator._id, driveId: drive._id },
      { $set: { functions: ['interview_rooms', 'assessment'] } }
    );

    expect(
      (
        await post(
          coordinator,
          createBody(volunteer._id, drive._id, { functions: ['results_status'] })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await post(
          coordinator,
          createBody(volunteer._id, drive._id, {
            scope: { departmentId: String(deptB._id) },
          })
        )
      ).status
    ).toBe(403);

    expect(
      (
        await post(
          coordinator,
          createBody(otherCoord._id, drive._id, {
            scope: { departmentId: String(deptA._id) },
          })
        )
      ).status
    ).toBe(403);

    expect((await post(coordinator, createBody(volunteer._id, otherDrive._id))).status).toBe(403);
    expect((await post(coordinator, createBody(volunteer._id, String(oid())))).status).toBe(403);
    expect((await post(coordinator, createBody(foreignVol._id, drive._id))).status).toBe(403);
  });
});

describe('POST /api/assignments completed drive and forbidden roles', () => {
  it('Completed drive gives 409', async () => {
    const drive = await createDrive({ status: 'Completed' });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const res = await post(admin, createBody(volunteer._id, drive._id));
    expect(res.status).toBe(409);
  });

  // D206: mayManageDrive before Completed — out-of-scope callers get 403, not 409.
  it('out-of-scope PO and unassigned coordinator get 403 on Completed create; managing PO still 409', async () => {
    const foreignCompleted = await createDeptDrive(deptB, progBX, { status: 'Completed' });
    const managedCompleted = await createDeptDrive(deptA, progAX, { status: 'Completed' });
    const volunteerLocal = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const volunteerForeign = await createUser({
      role: 'volunteer',
      departmentId: deptB._id,
      categoryId: catX._id,
    });
    const unassignedCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });

    const foreignRes = await post(po, createBody(volunteerForeign._id, foreignCompleted._id));
    expect(foreignRes.status).toBe(403);
    expect(foreignRes.body.message).toMatch(/outside your scope/i);

    const coordRes = await post(unassignedCoord, createBody(volunteerLocal._id, foreignCompleted._id));
    expect(coordRes.status).toBe(403);
    expect(coordRes.body.message).toMatch(/outside your scope/i);

    const managedRes = await post(po, createBody(volunteerLocal._id, managedCompleted._id));
    expect(managedRes.status).toBe(409);
    expect(managedRes.body.message).toMatch(/completed/i);
  });

  it.each(['student', 'volunteer', 'training'])('%s gets 403 on every route', async (role) => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const caller = await createUser({ role, departmentId: deptA._id });
    const existing = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteer._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );

    const responses = [
      await post(caller, createBody(volunteer._id, drive._id)),
      await list(caller),
      await patch(caller, existing._id, { active: false }),
    ];
    if (role !== 'volunteer') {
      responses.push(await listMine(caller));
    }

    for (const res of responses) {
      expect(res.status).toBe(403);
    }
  });
});

describe('PATCH /api/assignments/:id', () => {
  it('changes functions and scope with before/after audit and notifies', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const created = await post(
      admin,
      createBody(volunteer._id, drive._id, {
        functions: ['interview_rooms'],
        scope: { departmentId: String(deptA._id) },
      })
    );

    const res = await patch(admin, created.body.data.id, {
      functions: ['interview_rooms', 'movement_attendance'],
      scope: { departmentId: String(deptA._id), categoryId: String(catX._id) },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.functions).toEqual(['interview_rooms', 'movement_attendance']);

    const entries = await audits({ entityId: created.body.data.id });
    expect(entries.length).toBeGreaterThanOrEqual(2);
    const updateEntry = entries.find((entry) => entry.before && entry.before.functions);
    expect(updateEntry.before.functions).toEqual(['interview_rooms']);
    expect(updateEntry.after.functions).toEqual(['interview_rooms', 'movement_attendance']);

    const notes = await notificationsOf(volunteer, { type: 'assignment' });
    expect(notes.length).toBeGreaterThanOrEqual(2);
  });

  it('deactivates and reactivates', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const created = await post(admin, createBody(volunteer._id, drive._id));

    const off = await patch(admin, created.body.data.id, { active: false });
    expect(off.status).toBe(200);
    expect(off.body.data.active).toBe(false);

    const on = await patch(admin, created.body.data.id, { active: true });
    expect(on.status).toBe(200);
    expect(on.body.data.active).toBe(true);
  });

  it('empty body and unknown field are 400', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const created = await post(admin, createBody(volunteer._id, drive._id));

    expect((await patch(admin, created.body.data.id, {})).status).toBe(400);
    expect((await patch(admin, created.body.data.id, { assignedBy: String(oid()) })).status).toBe(400);
  });

  it('two simultaneous edits give one 200 and one 409', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const created = await post(admin, createBody(volunteer._id, drive._id));
    const id = created.body.data.id;

    const results = await Promise.all([
      patch(admin, id, { functions: ['interview_rooms', 'assessment'] }),
      patch(admin, id, { functions: ['interview_rooms', 'results_status'] }),
    ]);
    const statuses = results.map((res) => res.status).sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('nobody edits their own assignment; coordinator cannot edit another coordinator; PO cannot edit other department', async () => {
    const drive = await createDrive();
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const otherCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const foreignVol = await createUser({
      role: 'volunteer',
      departmentId: deptB._id,
      categoryId: catX._id,
    });

    const own = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptA._id },
        assignedBy: admin._id,
      })
    );
    const other = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: otherCoord._id,
        driveId: drive._id,
        functions: ['assessment'],
        scope: { departmentId: deptA._id },
        assignedBy: admin._id,
      })
    );
    const foreign = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: foreignVol._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );

    expect((await patch(coordinator, own._id, { active: false })).status).toBe(403);
    expect((await patch(coordinator, other._id, { active: false })).status).toBe(403);
    expect((await patch(po, foreign._id, { active: false })).status).toBe(403);
  });

  it('missing id is 404 for admin and 403 for coordinator and PO', async () => {
    const missing = String(oid());
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });
    expect((await patch(admin, missing, { active: false })).status).toBe(404);
    expect((await patch(po, missing, { active: false })).status).toBe(403);
    expect((await patch(coordinator, missing, { active: false })).status).toBe(403);
  });

  // D206: mayManageDrive before Completed — out-of-scope callers get 403, not 409.
  it('out-of-scope PO and unassigned coordinator get 403 on Completed update; admin and managing PO get 409', async () => {
    const foreignCompleted = await createDeptDrive(deptB, progBX, { status: 'Completed' });
    const managedCompleted = await createDeptDrive(deptA, progAX, { status: 'Completed' });
    const volunteerForeign = await createUser({
      role: 'volunteer',
      departmentId: deptB._id,
      categoryId: catX._id,
    });
    const volunteerLocal = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const unassignedCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });

    const foreignAssignment = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteerForeign._id,
        driveId: foreignCompleted._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );
    const managedAssignment = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteerLocal._id,
        driveId: managedCompleted._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptA._id, categoryId: catX._id },
        assignedBy: admin._id,
      })
    );

    const foreignRes = await patch(po, foreignAssignment._id, { active: false });
    expect(foreignRes.status).toBe(403);
    expect(foreignRes.body.message).toMatch(/outside your scope/i);

    const coordRes = await patch(unassignedCoord, foreignAssignment._id, { active: false });
    expect(coordRes.status).toBe(403);
    expect(coordRes.body.message).toMatch(/outside your scope/i);

    const adminRes = await patch(admin, managedAssignment._id, { active: false });
    expect(adminRes.status).toBe(409);
    expect(adminRes.body.message).toMatch(/completed/i);

    const managedRes = await patch(po, managedAssignment._id, { active: false });
    expect(managedRes.status).toBe(409);
    expect(managedRes.body.message).toMatch(/completed/i);
  });

  // D197: PO may manage only assignments whose stored scope sits in the PO's department (and category).
  it('PO cannot update an admin assignment in another department or with no department', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const local = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const otherDept = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: local._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptB._id, categoryId: catX._id },
        assignedBy: admin._id,
      })
    );
    expect((await patch(po, otherDept._id, { active: false })).status).toBe(403);

    const noDept = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: (
          await createUser({
            role: 'volunteer',
            departmentId: deptA._id,
            categoryId: catX._id,
          })
        )._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        scope: { categoryId: catX._id },
        assignedBy: admin._id,
      })
    );
    expect((await patch(po, noDept._id, { active: false })).status).toBe(403);
  });

  it('PO update with body.scope categoryId only keeps the PO department', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const created = await post(po, createBody(volunteer._id, drive._id));
    expect(created.status).toBe(201);

    const res = await patch(po, created.body.data.id, {
      scope: { categoryId: String(catX._id) },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.scope).toMatchObject({
      departmentId: String(deptA._id),
      categoryId: String(catX._id),
    });
  });

  // D210: manage/ownership before assignee state — forbidden callers get 403, not 400, for inactive assignees.
  it('out-of-scope PO and unassigned coordinator get 403 (not 400) when the assignee is inactive', async () => {
    const foreignDrive = await createDeptDrive(deptB, progBX);
    const inactiveVol = await createUser({
      role: 'volunteer',
      departmentId: deptB._id,
      categoryId: catX._id,
      active: false,
    });
    const unassignedCoord = await createUser({ role: 'coordinator', departmentId: deptA._id });
    const assignment = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: inactiveVol._id,
        driveId: foreignDrive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );

    const poRes = await patch(po, assignment._id, { functions: ['assessment'] });
    expect(poRes.status).toBe(403);

    const coordRes = await patch(unassignedCoord, assignment._id, { active: false });
    expect(coordRes.status).toBe(403);
  });

  // D210: { active: false } alone may switch off a stale assignment; other changes stay 400.
  it('admin and managing PO may deactivate an inactive assignee; other changes are 400', async () => {
    const drive = await createDeptDrive(deptA, progAX);
    const inactiveVol = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
      active: false,
    });
    const adminRow = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: inactiveVol._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptA._id, categoryId: catX._id },
        assignedBy: admin._id,
      })
    );
    const poInactive = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
      active: false,
    });
    const poRow = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: poInactive._id,
        driveId: drive._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptA._id, categoryId: catX._id },
        assignedBy: admin._id,
      })
    );

    const adminOff = await patch(admin, adminRow._id, { active: false });
    expect(adminOff.status).toBe(200);
    expect(adminOff.body.data.active).toBe(false);
    expect((await patch(admin, adminRow._id, { active: true })).status).toBe(400);
    expect((await patch(admin, adminRow._id, { functions: ['assessment'] })).status).toBe(400);

    const poOff = await patch(po, poRow._id, { active: false });
    expect(poOff.status).toBe(200);
    expect(poOff.body.data.active).toBe(false);
    expect((await patch(po, poRow._id, { active: true })).status).toBe(400);
    expect((await patch(po, poRow._id, { functions: ['assessment'] })).status).toBe(400);
  });

  // D210: role no longer coordinator/volunteer — deactivate still works; other edits are 400.
  it('deactivates when the assignee became a student; other changes are 400', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const created = await post(admin, createBody(volunteer._id, drive._id));
    expect(created.status).toBe(201);

    volunteer.role = 'student';
    await volunteer.save();

    const off = await patch(admin, created.body.data.id, { active: false });
    expect(off.status).toBe(200);
    expect(off.body.data.active).toBe(false);
    expect((await patch(admin, created.body.data.id, { active: true })).status).toBe(400);
    expect((await patch(admin, created.body.data.id, { functions: ['assessment'] })).status).toBe(400);
  });
});

describe('assignment notification text', () => {
  it('assignee notification message is the full expected sentence', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });

    const res = await post(
      admin,
      createBody(volunteer._id, drive._id, {
        functions: ['interview_rooms', 'registration_verification'],
      })
    );
    expect(res.status).toBe(201);

    const notes = await notificationsOf(volunteer, { type: 'assignment' });
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toBe(
      'You were assigned to Infosys, Engineer: interview and rooms, registration and verification'
    );
  });
});

describe('assignment guards', () => {
  it('an active interview_rooms volunteer passes requireAssignment; a deactivated one does not', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });
    const created = await post(
      admin,
      createBody(volunteer._id, drive._id, { functions: ['interview_rooms'] })
    );

    const active = await findActiveAssignment(volunteer._id, drive._id);
    expect(active).toBeTruthy();
    expect(hasFunction(active, ['interview_rooms'])).toBe(true);

    const okRes = await request(guardApp)
      .get(`/drives/${drive._id}/rooms`)
      .set(authHeader(volunteer));
    expect(okRes.status).toBe(200);

    await patch(admin, created.body.data.id, { active: false });

    expect(await findActiveAssignment(volunteer._id, drive._id)).toBeNull();
    const denied = await request(guardApp)
      .get(`/drives/${drive._id}/rooms`)
      .set(authHeader(volunteer));
    expect(denied.status).toBe(403);
  });
});

describe('GET /api/assignments lists', () => {
  it('supports pagination meta and driveId, userId, active filters with bulk user and drive', async () => {
    const drive = await createDrive();
    const otherDrive = await createDrive({ roleTitle: 'Analyst' });
    const v1 = await createUser({ role: 'volunteer', departmentId: deptA._id, name: 'Vol One' });
    const v2 = await createUser({ role: 'volunteer', departmentId: deptA._id, name: 'Vol Two' });

    await post(admin, createBody(v1._id, drive._id));
    const second = await post(admin, createBody(v2._id, drive._id, { functions: ['assessment'] }));
    await post(admin, createBody(v1._id, otherDrive._id));
    await patch(admin, second.body.data.id, { active: false });

    const page = await list(admin, { page: 1, limit: 2 });
    expect(page.status).toBe(200);
    expect(page.body.meta).toEqual({ page: 1, limit: 2, total: 3 });
    expect(page.body.data).toHaveLength(2);
    expect(page.body.data[0].user).toEqual(expect.objectContaining({ name: expect.any(String), role: 'volunteer' }));
    expect(page.body.data[0].drive).toEqual(
      expect.objectContaining({ companyName: 'Infosys', roleTitle: expect.any(String) })
    );

    const byDrive = await list(admin, { driveId: String(drive._id) });
    expect(byDrive.body.meta.total).toBe(2);

    const byUser = await list(admin, { userId: String(v1._id) });
    expect(byUser.body.meta.total).toBe(2);

    const activeOnly = await list(admin, { active: 'true' });
    expect(activeOnly.body.meta.total).toBe(2);
  });

  it('PO and coordinator lists are scoped', async () => {
    const driveA = await createDeptDrive(deptA, progAX);
    const driveB = await createDeptDrive(deptB, progBX);
    const localVol = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const foreignVol = await createUser({
      role: 'volunteer',
      departmentId: deptB._id,
      categoryId: catX._id,
    });
    const coordinator = await createUser({ role: 'coordinator', departmentId: deptA._id });

    await post(admin, createBody(localVol._id, driveA._id));
    await post(admin, createBody(foreignVol._id, driveB._id));
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: driveA._id,
        functions: ['interview_rooms'],
        scope: { departmentId: deptA._id },
        assignedBy: admin._id,
      })
    );
    await post(
      admin,
      createBody(localVol._id, driveB._id, { functions: ['assessment'] })
    );

    const poList = await list(po);
    expect(poList.status).toBe(200);
    expect(poList.body.data.every((row) => String(row.driveId) === String(driveA._id))).toBe(true);
    expect(poList.body.data.every((row) => String(row.userId) === String(localVol._id) || String(row.userId) === String(coordinator._id))).toBe(true);

    const coordList = await list(coordinator);
    expect(coordList.status).toBe(200);
    expect(coordList.body.data.every((row) => String(row.driveId) === String(driveA._id))).toBe(true);
    expect(
      coordList.body.data.every(
        (row) => String(row.userId) === String(coordinator._id) || row.user.role === 'volunteer'
      )
    ).toBe(true);
  });

  it('/mine returns only the caller active assignments on non-Completed drives and is not read as an id', async () => {
    const open = await createDrive();
    const completed = await createDrive({ status: 'Completed', roleTitle: 'Done' });
    const volunteer = await createUser({ role: 'volunteer', departmentId: deptA._id });

    const active = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteer._id,
        driveId: open._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteer._id,
        driveId: completed._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );
    const inactiveDrive = await createDrive({ roleTitle: 'Quiet' });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteer._id,
        driveId: inactiveDrive._id,
        functions: ['assessment'],
        assignedBy: admin._id,
        active: false,
      })
    );

    const res = await listMine(volunteer);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(String(active._id));
    expect(res.body.data[0].drive).toEqual(
      expect.objectContaining({
        companyName: 'Infosys',
        roleTitle: 'Engineer',
        status: 'Open',
      })
    );

    // /mine must not be treated as an ObjectId param route.
    expect((await request(app).get('/api/assignments/mine').set(authHeader(volunteer))).status).toBe(200);
  });
});

// D209: ownership of volunteer assignments and assignedBy { id, name } on list items.
describe('assignment ownership and assignedBy (D209)', () => {
  const seedTwoCoordsAndVolunteer = async () => {
    const drive = await createDrive();
    const [coord1, coord2, volunteer] = await Promise.all([
      createUser({ role: 'coordinator', departmentId: deptA._id, name: 'Coord One' }),
      createUser({ role: 'coordinator', departmentId: deptA._id, name: 'Coord Two' }),
      createUser({
        role: 'volunteer',
        departmentId: deptA._id,
        categoryId: catX._id,
        name: 'Vol Owned',
      }),
    ]);
    await Promise.all([
      CoordinatorAssignment.create(
        buildCoordinatorAssignment({
          userId: coord1._id,
          driveId: drive._id,
          functions: ['interview_rooms', 'assessment'],
          scope: { departmentId: deptA._id, categoryId: catX._id },
          assignedBy: admin._id,
        })
      ),
      CoordinatorAssignment.create(
        buildCoordinatorAssignment({
          userId: coord2._id,
          driveId: drive._id,
          functions: ['interview_rooms', 'assessment'],
          scope: { departmentId: deptA._id, categoryId: catX._id },
          assignedBy: admin._id,
        })
      ),
    ]);
    return { drive, coord1, coord2, volunteer };
  };

  it('coord2 cannot edit or deactivate coord1 volunteer assignment; coord1 can edit, deactivate and reactivate', async () => {
    const { drive, coord1, coord2, volunteer } = await seedTwoCoordsAndVolunteer();
    const created = await post(
      coord1,
      createBody(volunteer._id, drive._id, {
        functions: ['interview_rooms'],
        scope: { departmentId: String(deptA._id), categoryId: String(catX._id) },
      })
    );
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const editDenied = await patch(coord2, id, { functions: ['interview_rooms', 'assessment'] });
    expect(editDenied.status).toBe(403);
    expect(editDenied.body.message).toBe('You can change only assignments you made');

    const deactivateDenied = await patch(coord2, id, { active: false });
    expect(deactivateDenied.status).toBe(403);
    expect(deactivateDenied.body.message).toBe('You can change only assignments you made');

    const edited = await patch(coord1, id, { functions: ['interview_rooms', 'assessment'] });
    expect(edited.status).toBe(200);
    expect(edited.body.data.functions).toEqual(['interview_rooms', 'assessment']);
    expect(typeof edited.body.data.assignedBy).toBe('string');

    const off = await patch(coord1, id, { active: false });
    expect(off.status).toBe(200);
    expect(off.body.data.active).toBe(false);

    const on = await patch(coord1, id, { active: true });
    expect(on.status).toBe(200);
    expect(on.body.data.active).toBe(true);
  });

  it('admin and a PO who can manage the volunteer may edit coord1 volunteer assignment', async () => {
    const { drive, coord1, volunteer } = await seedTwoCoordsAndVolunteer();
    const created = await post(
      coord1,
      createBody(volunteer._id, drive._id, {
        functions: ['interview_rooms'],
        scope: { departmentId: String(deptA._id), categoryId: String(catX._id) },
      })
    );
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const adminEdit = await patch(admin, id, { functions: ['interview_rooms', 'assessment'] });
    expect(adminEdit.status).toBe(200);

    const poEdit = await patch(po, id, { functions: ['interview_rooms'] });
    expect(poEdit.status).toBe(200);
    expect(typeof poEdit.body.data.assignedBy).toBe('string');
  });

  it('coord2 create for the same volunteer is 409 and the volunteer is absent from candidates', async () => {
    const { drive, coord1, coord2, volunteer } = await seedTwoCoordsAndVolunteer();
    const created = await post(
      coord1,
      createBody(volunteer._id, drive._id, { functions: ['interview_rooms'] })
    );
    expect(created.status).toBe(201);

    const duplicate = await post(
      coord2,
      createBody(volunteer._id, drive._id, { functions: ['assessment'] })
    );
    expect(duplicate.status).toBe(409);

    const candidates = await request(app)
      .get('/api/assignments/candidates')
      .query({ driveId: String(drive._id) })
      .set(authHeader(coord2));
    expect(candidates.status).toBe(200);
    expect(candidates.body.data.items.every((row) => String(row.id) !== String(volunteer._id))).toBe(
      true
    );
  });

  it('a coordinator whose own assignment was deactivated cannot edit the volunteer they assigned', async () => {
    const { drive, coord1, volunteer } = await seedTwoCoordsAndVolunteer();
    const created = await post(
      coord1,
      createBody(volunteer._id, drive._id, {
        functions: ['interview_rooms'],
        scope: { departmentId: String(deptA._id), categoryId: String(catX._id) },
      })
    );
    expect(created.status).toBe(201);

    const own = await CoordinatorAssignment.findOne({ userId: coord1._id, driveId: drive._id });
    const deactivated = await patch(admin, own._id, { active: false });
    expect(deactivated.status).toBe(200);

    const denied = await patch(coord1, created.body.data.id, { functions: ['assessment'] });
    expect(denied.status).toBe(403);
    expect(denied.body.message).toMatch(/outside your scope/i);
  });

  it('list items carry assignedBy { id, name }; deleted assigner gives name null; User.find count does not grow with rows', async () => {
    const drive = await createDrive();
    const [coord1, coord2, volunteer, otherVol] = await Promise.all([
      createUser({ role: 'coordinator', departmentId: deptA._id, name: 'Assigner Coord' }),
      createUser({ role: 'coordinator', departmentId: deptA._id, name: 'Viewer Coord' }),
      createUser({
        role: 'volunteer',
        departmentId: deptA._id,
        categoryId: catX._id,
        name: 'Vol By Coord',
      }),
      createUser({
        role: 'volunteer',
        departmentId: deptA._id,
        categoryId: catX._id,
        name: 'Vol By Admin',
      }),
    ]);
    await Promise.all([
      CoordinatorAssignment.create(
        buildCoordinatorAssignment({
          userId: coord1._id,
          driveId: drive._id,
          functions: ['interview_rooms', 'assessment'],
          scope: { departmentId: deptA._id, categoryId: catX._id },
          assignedBy: admin._id,
        })
      ),
      CoordinatorAssignment.create(
        buildCoordinatorAssignment({
          userId: coord2._id,
          driveId: drive._id,
          functions: ['interview_rooms'],
          scope: { departmentId: deptA._id, categoryId: catX._id },
          assignedBy: admin._id,
        })
      ),
    ]);

    const byCoord = await post(
      coord1,
      createBody(volunteer._id, drive._id, { functions: ['interview_rooms'] })
    );
    expect(byCoord.status).toBe(201);
    const byAdmin = await post(admin, createBody(otherVol._id, drive._id, { functions: ['assessment'] }));
    expect(byAdmin.status).toBe(201);

    const listed = await list(admin, { driveId: String(drive._id), limit: 50 });
    expect(listed.status).toBe(200);
    const adminMade = listed.body.data.find((row) => String(row.id) === byAdmin.body.data.id);
    const coordMade = listed.body.data.find((row) => String(row.id) === byCoord.body.data.id);
    expect(adminMade.assignedBy).toEqual({ id: String(admin._id), name: admin.name });
    expect(coordMade.assignedBy).toEqual({ id: String(coord1._id), name: 'Assigner Coord' });

    const coord2List = await list(coord2, { driveId: String(drive._id) });
    expect(coord2List.status).toBe(200);
    const seen = coord2List.body.data.find((row) => String(row.id) === byCoord.body.data.id);
    expect(seen).toBeTruthy();
    expect(seen.assignedBy).toEqual({ id: String(coord1._id), name: 'Assigner Coord' });

    const goneAssigner = await createUser({
      role: 'admin',
      name: 'Gone Assigner',
    });
    const orphanVol = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
      name: 'Orphan Vol',
    });
    const orphan = await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: orphanVol._id,
        driveId: drive._id,
        functions: ['movement_attendance'],
        assignedBy: goneAssigner._id,
      })
    );
    await User.deleteOne({ _id: goneAssigner._id });

    const afterDelete = await list(admin, { driveId: String(drive._id), userId: String(orphanVol._id) });
    expect(afterDelete.status).toBe(200);
    expect(afterDelete.body.data).toHaveLength(1);
    expect(afterDelete.body.data[0].assignedBy).toEqual({
      id: String(goneAssigner._id),
      name: null,
    });
    expect(String(afterDelete.body.data[0].id)).toBe(String(orphan._id));

    const manyDrive = await createDrive({ roleTitle: 'Bulk List' });
    const volunteers = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        createUser({
          role: 'volunteer',
          departmentId: deptA._id,
          categoryId: catX._id,
          name: `Bulk Vol ${i}`,
        })
      )
    );
    await CoordinatorAssignment.insertMany(
      volunteers.map((vol) =>
        buildCoordinatorAssignment({
          userId: vol._id,
          driveId: manyDrive._id,
          functions: ['interview_rooms'],
          assignedBy: admin._id,
        })
      )
    );

    const countUserFinds = async () => {
      const spy = jest.spyOn(User, 'find');
      try {
        const res = await list(admin, { driveId: String(manyDrive._id), limit: 50 });
        expect(res.status).toBe(200);
        expect(res.body.data).toHaveLength(20);
        return spy.mock.calls.length;
      } finally {
        spy.mockRestore();
      }
    };
    const forTwenty = await countUserFinds();

    await CoordinatorAssignment.deleteMany({ driveId: manyDrive._id });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: volunteers[0]._id,
        driveId: manyDrive._id,
        functions: ['interview_rooms'],
        assignedBy: admin._id,
      })
    );
    const spyOne = jest.spyOn(User, 'find');
    let forOne;
    try {
      const res = await list(admin, { driveId: String(manyDrive._id), limit: 50 });
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      forOne = spyOne.mock.calls.length;
    } finally {
      spyOne.mockRestore();
    }
    expect(forTwenty).toBe(forOne);
  });

  it('/mine, create and update answers keep assignedBy as the raw id', async () => {
    const drive = await createDrive();
    const volunteer = await createUser({
      role: 'volunteer',
      departmentId: deptA._id,
      categoryId: catX._id,
    });
    const created = await post(admin, createBody(volunteer._id, drive._id));
    expect(created.status).toBe(201);
    expect(created.body.data.assignedBy).toBe(String(admin._id));
    expect(typeof created.body.data.assignedBy).toBe('string');

    const updated = await patch(admin, created.body.data.id, { functions: ['assessment'] });
    expect(updated.status).toBe(200);
    expect(updated.body.data.assignedBy).toBe(String(admin._id));

    const mine = await listMine(volunteer);
    expect(mine.status).toBe(200);
    expect(mine.body.data[0].assignedBy).toBe(String(admin._id));
    expect(mine.body.data[0].assignedBy).not.toEqual(expect.objectContaining({ id: expect.anything() }));
  });
});
