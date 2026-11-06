const request = require('supertest');
const authenticate = require('../src/middleware/authenticate');
const requireAssignment = require('../src/middleware/requireAssignment');
const requirePanelAccess = require('../src/middleware/requirePanelAccess');
const Drive = require('../src/models/Drive');
const Panel = require('../src/models/Panel');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const {
  isPoInDriveScope,
  findActiveAssignment,
  hasFunction,
} = require('../src/services/scopeService');
const { ok } = require('../src/utils/response');
const { makeTestApp } = require('./helpers/testApp');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDrive,
  buildTarget,
  buildPanel,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const fromParam = (name) => (req) => req.params[name];

const app = makeTestApp((testApp) => {
  testApp.get(
    '/drives/:driveId/verification',
    authenticate,
    requireAssignment({ driveId: fromParam('driveId'), functions: ['registration_verification'] }),
    (req, res) => ok(res, { scope: req.scope })
  );
  testApp.get(
    '/drives/:driveId/rooms',
    authenticate,
    requireAssignment({ driveId: fromParam('driveId'), functions: ['interview_rooms'] }),
    (req, res) => ok(res, { scope: req.scope })
  );
  testApp.get(
    '/no-auth/drives/:driveId',
    requireAssignment({ driveId: fromParam('driveId') }),
    (req, res) => ok(res, { scope: req.scope })
  );
  testApp.get(
    '/panels/:panelId',
    authenticate,
    requirePanelAccess({ panelId: fromParam('panelId'), functions: ['interview_rooms'] }),
    (req, res) => ok(res, { panel: req.panel })
  );
  testApp.get(
    '/no-auth/panels/:panelId',
    requirePanelAccess({ panelId: fromParam('panelId') }),
    (req, res) => ok(res, { panel: req.panel })
  );
});

const createDrive = (overrides) => Drive.create(buildDrive(overrides));
const createPanel = (overrides) => Panel.create(buildPanel(overrides));
const assign = (user, drive, overrides = {}) =>
  CoordinatorAssignment.create(
    buildCoordinatorAssignment({ userId: user._id, driveId: drive._id, ...overrides })
  );

const expectForbidden = (res) => {
  expect(res.status).toBe(403);
  expect(res.body.code).toBe('FORBIDDEN');
};

const expectNotFound = (res) => {
  expect(res.status).toBe(404);
  expect(res.body.code).toBe('NOT_FOUND');
};

describe('scopeService', () => {
  describe('isPoInDriveScope', () => {
    const deptA = oid();
    const deptB = oid();
    const catX = oid();
    const catY = oid();

    it('is true when ownerDepartmentId matches (ids compared as strings)', () => {
      const po = { departmentId: String(deptA), categoryId: null };
      expect(isPoInDriveScope(po, { ownerDepartmentId: deptA, targets: [] })).toBe(true);
    });

    it('is true when a target matches the department and the PO has no category', () => {
      const po = { departmentId: String(deptA), categoryId: null };
      const drive = { targets: [{ departmentId: deptB }, { departmentId: deptA, categoryId: catY }] };
      expect(isPoInDriveScope(po, drive)).toBe(true);
    });

    it('is true when a target matches the department and category', () => {
      const po = { departmentId: String(deptA), categoryId: String(catX) };
      const drive = { targets: [{ departmentId: deptA, categoryId: catX }] };
      expect(isPoInDriveScope(po, drive)).toBe(true);
    });

    it('is false when the department matches but the category does not', () => {
      const po = { departmentId: String(deptA), categoryId: String(catX) };
      const drive = { targets: [{ departmentId: deptA, categoryId: catY }] };
      expect(isPoInDriveScope(po, drive)).toBe(false);
    });

    it('is false for a drive with no link to the PO department', () => {
      const po = { departmentId: String(deptA), categoryId: null };
      const drive = { ownerDepartmentId: deptB, targets: [{ departmentId: deptB, categoryId: catX }] };
      expect(isPoInDriveScope(po, drive)).toBe(false);
    });

    it('is false for a PO with no department', () => {
      const po = { departmentId: null, categoryId: null };
      expect(isPoInDriveScope(po, { ownerDepartmentId: undefined, targets: [] })).toBe(false);
    });
  });

  describe('hasFunction', () => {
    const assignment = { functions: ['registration_verification', 'assessment'] };

    it('is true when no functions are required', () => {
      expect(hasFunction(assignment, [])).toBe(true);
      expect(hasFunction(assignment, undefined)).toBe(true);
    });

    it('is true when the assignment has at least one required function', () => {
      expect(hasFunction(assignment, ['interview_rooms', 'assessment'])).toBe(true);
    });

    it('is false when the assignment has none of the required functions', () => {
      expect(hasFunction(assignment, ['interview_rooms'])).toBe(false);
      expect(hasFunction(null, ['interview_rooms'])).toBe(false);
    });
  });

  describe('findActiveAssignment', () => {
    it('returns the active assignment and ignores inactive ones', async () => {
      const coordinator = await createUser({ role: 'coordinator' });
      const driveA = await createDrive();
      const driveB = await createDrive();
      await assign(coordinator, driveA);
      await assign(coordinator, driveB, { active: false });

      const found = await findActiveAssignment(String(coordinator._id), String(driveA._id));
      expect(String(found.driveId)).toBe(String(driveA._id));
      expect(await findActiveAssignment(String(coordinator._id), String(driveB._id))).toBeNull();
    });

    it('returns null for ids that are not ObjectIds', async () => {
      expect(await findActiveAssignment('nope', 'nope')).toBeNull();
      expect(await findActiveAssignment(undefined, null)).toBeNull();
    });
  });
});

describe('requireAssignment', () => {
  let driveA;
  let driveB;

  beforeEach(async () => {
    driveA = await createDrive();
    driveB = await createDrive();
  });

  it('returns 401 when it runs without authenticate (no req.user)', async () => {
    const res = await request(app).get(`/no-auth/drives/${driveA._id}`);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  describe('admin and roles without drive access', () => {
    it('lets an admin through on any drive, even one that does not exist', async () => {
      const admin = await createUser({ role: 'admin' });

      const onDrive = await request(app)
        .get(`/drives/${driveA._id}/verification`)
        .set(authHeader(admin));
      const onMissing = await request(app).get(`/drives/${oid()}/rooms`).set(authHeader(admin));

      expect(onDrive.status).toBe(200);
      expect(onDrive.body).toEqual({
        data: { scope: { driveId: String(driveA._id), assignment: null } },
      });
      expect(onMissing.status).toBe(200);
    });

    it.each(['student', 'training'])('returns 403 for a %s', async (role) => {
      const user = await createUser({ role });
      const res = await request(app)
        .get(`/drives/${driveA._id}/verification`)
        .set(authHeader(user));

      expectForbidden(res);
    });
  });

  describe('coordinator', () => {
    let coordinator;

    beforeEach(async () => {
      coordinator = await createUser({ role: 'coordinator' });
    });

    it('returns 200 on the assigned drive and sets req.scope', async () => {
      const assignment = await assign(coordinator, driveA, {
        functions: ['registration_verification'],
      });
      const res = await request(app)
        .get(`/drives/${driveA._id}/verification`)
        .set(authHeader(coordinator));

      expect(res.status).toBe(200);
      expect(res.body.data.scope.driveId).toBe(String(driveA._id));
      expect(res.body.data.scope.assignment).toMatchObject({
        _id: String(assignment._id),
        userId: String(coordinator._id),
        driveId: String(driveA._id),
        functions: ['registration_verification'],
        active: true,
      });
    });

    it('returns 403 on a drive they are not assigned to', async () => {
      await assign(coordinator, driveA);
      const res = await request(app)
        .get(`/drives/${driveB._id}/verification`)
        .set(authHeader(coordinator));

      expectForbidden(res);
    });

    it('returns 403 when the assignment lacks the required function', async () => {
      await assign(coordinator, driveA, { functions: ['registration_verification'] });
      const res = await request(app).get(`/drives/${driveA._id}/rooms`).set(authHeader(coordinator));

      expectForbidden(res);
    });

    it('returns 403 when the assignment is inactive', async () => {
      await assign(coordinator, driveA, { active: false });
      const res = await request(app)
        .get(`/drives/${driveA._id}/verification`)
        .set(authHeader(coordinator));

      expectForbidden(res);
    });

    it('returns 403 (not 404) for a drive id that does not exist', async () => {
      await assign(coordinator, driveA);
      const missing = await request(app)
        .get(`/drives/${oid()}/verification`)
        .set(authHeader(coordinator));
      const malformed = await request(app)
        .get('/drives/not-an-id/verification')
        .set(authHeader(coordinator));

      expectForbidden(missing);
      expectForbidden(malformed);
    });
  });

  describe('volunteer', () => {
    it('returns 200 with a matching assignment and 403 without one', async () => {
      const volunteer = await createUser({ role: 'volunteer' });
      await assign(volunteer, driveA, { functions: ['interview_rooms'] });

      const allowed = await request(app).get(`/drives/${driveA._id}/rooms`).set(authHeader(volunteer));
      const denied = await request(app).get(`/drives/${driveB._id}/rooms`).set(authHeader(volunteer));

      expect(allowed.status).toBe(200);
      expectForbidden(denied);
    });
  });

  describe('po', () => {
    const deptA = oid();
    const deptB = oid();
    const catX = oid();

    it('returns 200 when ownerDepartmentId matches', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA });
      const drive = await createDrive({ level: 'department', ownerDepartmentId: deptA });
      const res = await request(app)
        .get(`/drives/${drive._id}/verification`)
        .set(authHeader(po));

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { scope: { driveId: String(drive._id), assignment: null } } });
    });

    it('returns 200 when a target matches the department and category', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA, categoryId: catX });
      const drive = await createDrive({
        targets: [buildTarget({ departmentId: deptB }), buildTarget({ departmentId: deptA, categoryId: catX })],
      });
      const res = await request(app)
        .get(`/drives/${drive._id}/verification`)
        .set(authHeader(po));

      expect(res.status).toBe(200);
    });

    it('returns 403 when the target department matches but the category does not', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA, categoryId: catX });
      const drive = await createDrive({ targets: [buildTarget({ departmentId: deptA })] });
      const res = await request(app)
        .get(`/drives/${drive._id}/verification`)
        .set(authHeader(po));

      expectForbidden(res);
    });

    it('returns 403 for a drive of another department', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA });
      const drive = await createDrive({
        level: 'department',
        ownerDepartmentId: deptB,
        targets: [buildTarget({ departmentId: deptB })],
      });
      const res = await request(app)
        .get(`/drives/${drive._id}/verification`)
        .set(authHeader(po));

      expectForbidden(res);
    });

    it('returns 404 for a missing drive', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA });
      const res = await request(app).get(`/drives/${oid()}/verification`).set(authHeader(po));

      expectNotFound(res);
    });
  });

  it('throws when the route is defined without a resolver or with an unknown function', () => {
    expect(() => requireAssignment()).toThrow();
    expect(() => requireAssignment({ driveId: fromParam('driveId'), functions: ['juggling'] })).toThrow(
      /juggling/
    );
  });
});

describe('requirePanelAccess', () => {
  let drive;
  let otherDrive;

  beforeEach(async () => {
    drive = await createDrive();
    otherDrive = await createDrive();
  });

  it('returns 401 when it runs without authenticate (no req.user)', async () => {
    const panel = await createPanel({ driveId: drive._id });
    const res = await request(app).get(`/no-auth/panels/${panel._id}`);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  describe('admin and roles without panel access', () => {
    it('returns 200 with req.panel for an admin, and 404 for a missing panel', async () => {
      const admin = await createUser({ role: 'admin' });
      const panel = await createPanel({ driveId: drive._id });

      const found = await request(app).get(`/panels/${panel._id}`).set(authHeader(admin));
      const missing = await request(app).get(`/panels/${oid()}`).set(authHeader(admin));

      expect(found.status).toBe(200);
      expect(found.body.data.panel).toMatchObject({
        _id: String(panel._id),
        driveId: String(drive._id),
        name: panel.name,
        room: panel.room,
      });
      expectNotFound(missing);
    });

    it.each(['student', 'training'])('returns 403 for a %s', async (role) => {
      const user = await createUser({ role });
      const panel = await createPanel({ driveId: drive._id });
      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(user));

      expectForbidden(res);
    });
  });

  describe('volunteer', () => {
    let volunteer;

    beforeEach(async () => {
      volunteer = await createUser({ role: 'volunteer' });
    });

    it('returns 200 on a panel they are listed on, with an interview_rooms assignment', async () => {
      const panel = await createPanel({ driveId: drive._id, volunteerIds: [volunteer._id] });
      await assign(volunteer, drive, { functions: ['interview_rooms'] });

      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(volunteer));

      expect(res.status).toBe(200);
      expect(res.body.data.panel._id).toBe(String(panel._id));
      expect(res.body.data.panel.volunteerIds).toEqual([String(volunteer._id)]);
    });

    it('returns 403 on a panel they are not listed on, even on an assigned drive', async () => {
      const panel = await createPanel({ driveId: drive._id, volunteerIds: [oid()] });
      await assign(volunteer, drive, { functions: ['interview_rooms'] });

      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(volunteer));

      expectForbidden(res);
    });

    it('returns 403 (not 404) on a missing panel', async () => {
      const missing = await request(app).get(`/panels/${oid()}`).set(authHeader(volunteer));
      const malformed = await request(app).get('/panels/not-an-id').set(authHeader(volunteer));

      expectForbidden(missing);
      expectForbidden(malformed);
    });

    it('returns 403 when listed on the panel but the assignment is missing, inactive or lacks the function', async () => {
      const panel = await createPanel({ driveId: drive._id, volunteerIds: [volunteer._id] });

      const noAssignment = await request(app).get(`/panels/${panel._id}`).set(authHeader(volunteer));
      expectForbidden(noAssignment);

      const assignment = await assign(volunteer, drive, {
        functions: ['interview_rooms'],
        active: false,
      });
      const inactive = await request(app).get(`/panels/${panel._id}`).set(authHeader(volunteer));
      expectForbidden(inactive);

      assignment.active = true;
      assignment.functions = ['registration_verification'];
      await assignment.save();
      const wrongFunction = await request(app).get(`/panels/${panel._id}`).set(authHeader(volunteer));
      expectForbidden(wrongFunction);
    });
  });

  describe('coordinator', () => {
    let coordinator;
    let panel;

    beforeEach(async () => {
      coordinator = await createUser({ role: 'coordinator' });
      panel = await createPanel({ driveId: drive._id });
    });

    it('returns 200 with interview_rooms on the panel drive', async () => {
      await assign(coordinator, drive, { functions: ['interview_rooms'] });
      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(coordinator));

      expect(res.status).toBe(200);
      expect(res.body.data.panel._id).toBe(String(panel._id));
    });

    it('returns 403 without interview_rooms on the panel drive', async () => {
      await assign(coordinator, drive, { functions: ['registration_verification'] });
      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(coordinator));

      expectForbidden(res);
    });

    it('returns 403 when interview_rooms is on another drive only', async () => {
      await assign(coordinator, otherDrive, { functions: ['interview_rooms'] });
      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(coordinator));

      expectForbidden(res);
    });

    it('returns 403 (not 404) on a missing panel', async () => {
      await assign(coordinator, drive, { functions: ['interview_rooms'] });
      const res = await request(app).get(`/panels/${oid()}`).set(authHeader(coordinator));

      expectForbidden(res);
    });
  });

  describe('po', () => {
    const deptA = oid();
    const deptB = oid();

    it('returns 200 when the panel drive is in scope', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA });
      const ownDrive = await createDrive({ level: 'department', ownerDepartmentId: deptA });
      const panel = await createPanel({ driveId: ownDrive._id });

      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(po));

      expect(res.status).toBe(200);
      expect(res.body.data.panel._id).toBe(String(panel._id));
    });

    it('returns 403 when the panel drive is outside the PO department', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA });
      const foreignDrive = await createDrive({ level: 'department', ownerDepartmentId: deptB });
      const panel = await createPanel({ driveId: foreignDrive._id });

      const res = await request(app).get(`/panels/${panel._id}`).set(authHeader(po));

      expectForbidden(res);
    });

    it('returns 404 for a missing panel', async () => {
      const po = await createUser({ role: 'po', departmentId: deptA });
      const res = await request(app).get(`/panels/${oid()}`).set(authHeader(po));

      expectNotFound(res);
    });
  });

  it('throws when the route is defined without a resolver or with an unknown function', () => {
    expect(() => requirePanelAccess()).toThrow();
    expect(() => requirePanelAccess({ panelId: fromParam('panelId'), functions: ['juggling'] })).toThrow(
      /juggling/
    );
  });
});
