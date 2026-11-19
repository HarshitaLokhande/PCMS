const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const AuditLog = require('../src/models/AuditLog');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { audit } = require('../src/services/auditService');
const { createUser, authHeader } = require('./helpers/auth');
const { scrubAudit } = require('../src/utils/scrubAudit');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildCompany,
  buildDrive,
  buildTarget,
} = require('./helpers/builders');

const listAudit = (actor, query = {}) => request(app).get('/api/audit').query(query).set(authHeader(actor));
const reasonsOf = (res) => res.body.data.map((item) => item.reason).sort();

let admin;
let deptA;
let deptB;
let tech;
let mgmt;
let companyA;
let companyB;
let uniDriveA;
let uniDriveB;
let deptDriveA;
let deptDriveB;

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Company.init(),
    Drive.init(),
    AuditLog.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [deptA, deptB] = await Promise.all([
    Department.create(buildDepartment({ name: 'Dept A' })),
    Department.create(buildDepartment({ name: 'Dept B' })),
  ]);
  [tech, mgmt] = await Promise.all([
    Category.create(buildCategory({ name: 'Technical' })),
    Category.create(buildCategory({ name: 'Management' })),
  ]);
  [companyA, companyB] = await Promise.all([
    Company.create(buildCompany({ name: 'Alpha Corp' })),
    Company.create(buildCompany({ name: 'Beta Inc' })),
  ]);
  admin = await createUser({ role: 'admin', name: 'Admin User' });

  const makeDrive = (overrides) =>
    Drive.create(
      buildDrive({
        companyId: companyA._id,
        sessionId: oid(),
        createdBy: admin._id,
        status: 'Open',
        roleTitle: 'Engineer',
        targets: [buildTarget()],
        ...overrides,
      })
    );
  uniDriveA = await makeDrive({ level: 'university', roleTitle: 'Uni A role' });
  uniDriveB = await makeDrive({ level: 'university', companyId: companyB._id, roleTitle: 'Uni B role' });
  deptDriveA = await makeDrive({
    level: 'department',
    ownerDepartmentId: deptA._id,
    roleTitle: 'Dept A role',
  });
  deptDriveB = await makeDrive({
    level: 'department',
    ownerDepartmentId: deptB._id,
    companyId: companyB._id,
    roleTitle: 'Dept B role',
  });
});

const makeUser = (role, name, dept, cat) =>
  createUser({
    role,
    name,
    ...(dept ? { departmentId: dept._id } : {}),
    ...(cat ? { categoryId: cat._id } : {}),
  });

let clock;
const entry = (actor, drive, reason, overrides = {}) => {
  clock = (clock || Date.parse('2026-11-01T00:00:00Z')) + 60 * 1000;
  return AuditLog.create({
    actorId: actor._id,
    action: 'DRIVE_STATUS_CHANGED',
    entityType: 'Drive',
    entityId: drive ? drive._id : oid(),
    ...(drive ? { driveId: drive._id } : {}),
    reason,
    at: new Date(clock),
    ...overrides,
  });
};

describe('GET /api/audit as admin', () => {
  it('sees entries of every drive and actor, newest first, with pagination meta', async () => {
    const coordA = await makeUser('coordinator', 'Coord A', deptA, tech);
    const coordB = await makeUser('coordinator', 'Coord B', deptB, tech);
    await entry(admin, uniDriveA, 'e1');
    await entry(coordA, deptDriveA, 'e2');
    await entry(coordB, deptDriveB, 'e3');
    await entry(coordB, null, 'e4');
    await entry(coordA, uniDriveB, 'e5');

    const res = await listAudit(admin);
    expect(res.status).toBe(200);
    expect(res.body.data.map((item) => item.reason)).toEqual(['e5', 'e4', 'e3', 'e2', 'e1']);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 5 });

    const page1 = await listAudit(admin, { limit: 2 });
    expect(page1.body.data.map((item) => item.reason)).toEqual(['e5', 'e4']);
    expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 5 });
    const page3 = await listAudit(admin, { limit: 2, page: 3 });
    expect(page3.body.data.map((item) => item.reason)).toEqual(['e1']);
    expect(page3.body.meta).toEqual({ page: 3, limit: 2, total: 5 });
    const beyond = await listAudit(admin, { limit: 2, page: 9 });
    expect(beyond.status).toBe(200);
    expect(beyond.body.data).toEqual([]);
    expect(beyond.body.meta.total).toBe(5);
  });

  it('breaks ties on the same time by newest id first', async () => {
    const at = new Date('2026-11-05T10:00:00Z');
    await entry(admin, null, 'first', { at });
    await entry(admin, null, 'second', { at });
    const res = await listAudit(admin);
    expect(res.body.data.map((item) => item.reason)).toEqual(['second', 'first']);
  });

  it('filters by action, entityType, entityId, driveId and actorId', async () => {
    const coordA = await makeUser('coordinator', 'Coord A', deptA, tech);
    const offerId = oid();
    await entry(admin, uniDriveA, 'drive-change');
    await entry(coordA, deptDriveA, 'offer-change', {
      action: 'OFFER_STATUS_CHANGED',
      entityType: 'Offer',
      entityId: offerId,
    });
    await entry(coordA, uniDriveB, 'other-offer', { action: 'OFFER_STATUS_CHANGED', entityType: 'Offer' });

    expect(reasonsOf(await listAudit(admin, { action: 'OFFER_STATUS_CHANGED' }))).toEqual([
      'offer-change',
      'other-offer',
    ]);
    // A lower case action is read as the uppercase code.
    expect(reasonsOf(await listAudit(admin, { action: 'offer_status_changed' }))).toEqual([
      'offer-change',
      'other-offer',
    ]);
    expect(reasonsOf(await listAudit(admin, { entityType: 'Drive' }))).toEqual(['drive-change']);
    expect(reasonsOf(await listAudit(admin, { entityId: String(offerId) }))).toEqual(['offer-change']);
    expect(reasonsOf(await listAudit(admin, { driveId: String(uniDriveB._id) }))).toEqual(['other-offer']);
    expect(reasonsOf(await listAudit(admin, { actorId: String(coordA._id) }))).toEqual([
      'offer-change',
      'other-offer',
    ]);
    const combined = await listAudit(admin, { actorId: String(coordA._id), entityType: 'Drive' });
    expect(combined.body.data).toEqual([]);
    expect(combined.body.meta.total).toBe(0);
  });

  it('reads date-only from and to as whole IST days', async () => {
    // 2026-11-20 23:30 IST, 2026-11-21 00:30 IST, 2026-11-19 23:30 IST
    await entry(admin, null, 'late-20', { at: new Date('2026-11-20T18:00:00Z') });
    await entry(admin, null, 'early-21', { at: new Date('2026-11-20T19:00:00Z') });
    await entry(admin, null, 'late-19', { at: new Date('2026-11-19T18:00:00Z') });

    expect(reasonsOf(await listAudit(admin, { to: '2026-11-20' }))).toEqual(['late-19', 'late-20']);
    expect(reasonsOf(await listAudit(admin, { from: '2026-11-21' }))).toEqual(['early-21']);
    expect(reasonsOf(await listAudit(admin, { from: '2026-11-20', to: '2026-11-20' }))).toEqual(['late-20']);
    expect(reasonsOf(await listAudit(admin, { from: '2026-11-21', to: '2026-11-21' }))).toEqual(['early-21']);
  });

  it('respects a value with an offset and reads a time without an offset as IST', async () => {
    await entry(admin, null, 'late-20', { at: new Date('2026-11-20T18:00:00Z') }); // 23:30 IST
    await entry(admin, null, 'early-21', { at: new Date('2026-11-20T19:00:00Z') }); // 00:30 IST

    expect(reasonsOf(await listAudit(admin, { to: '2026-11-20T23:45:00+05:30' }))).toEqual(['late-20']);
    expect(reasonsOf(await listAudit(admin, { to: '2026-11-20T23:15:00+05:30' }))).toEqual([]);
    expect(reasonsOf(await listAudit(admin, { from: '2026-11-20T23:45:00+05:30' }))).toEqual(['early-21']);
    // The same instant written in UTC.
    expect(reasonsOf(await listAudit(admin, { from: '2026-11-20T18:15:00Z' }))).toEqual(['early-21']);
    // No offset means IST: 23:45 IST is 18:15 UTC.
    expect(reasonsOf(await listAudit(admin, { from: '2026-11-20T23:45:00' }))).toEqual(['early-21']);
  });

  it('gives 400 when from is after to, for a bad date, an unknown parameter or a bad value', async () => {
    const badFromTo = await listAudit(admin, { from: '2026-11-21', to: '2026-11-20' });
    expect(badFromTo.status).toBe(400);
    expect(badFromTo.body.code).toBe('VALIDATION_ERROR');
    expect((await listAudit(admin, { from: '2026-11-20T10:00:00+05:30', to: '2026-11-20T09:00:00+05:30' })).status).toBe(
      400
    );
    expect((await listAudit(admin, { from: '2026-11-20', to: '2026-11-20' })).status).toBe(200);

    expect((await listAudit(admin, { from: 'yesterday' })).status).toBe(400);
    expect((await listAudit(admin, { to: '2026-02-30' })).status).toBe(400);
    expect((await listAudit(admin, { unexpected: '1' })).status).toBe(400);
    expect((await listAudit(admin, { limit: 101 })).status).toBe(400);
    expect((await listAudit(admin, { limit: 0 })).status).toBe(400);
    expect((await listAudit(admin, { page: 0 })).status).toBe(400);
    expect((await listAudit(admin, { driveId: 'not-an-id' })).status).toBe(400);
    expect((await listAudit(admin, { actorId: 'not-an-id' })).status).toBe(400);
    expect((await listAudit(admin, { entityId: 'not-an-id' })).status).toBe(400);
    expect((await listAudit(admin, { action: 'BAD-ACTION' })).status).toBe(400);
    expect((await listAudit(admin, { action: 'A'.repeat(61) })).status).toBe(400);
    expect((await listAudit(admin, { entityType: 'Bad Type' })).status).toBe(400);
    expect((await listAudit(admin, { entityType: 'T'.repeat(41) })).status).toBe(400);
    expect((await listAudit(admin, { limit: 100 })).status).toBe(200);
  });
});

describe('GET /api/audit as coordinator', () => {
  it('sees only their own actions, even when filtering by another actor, drive or entity', async () => {
    const coordA1 = await makeUser('coordinator', 'Coord A1', deptA, tech);
    const coordA2 = await makeUser('coordinator', 'Coord A2', deptA, tech);
    await entry(coordA1, deptDriveA, 'mine-1');
    await entry(coordA1, null, 'mine-2');
    const theirs = await entry(coordA2, deptDriveA, 'theirs', { entityId: oid() });
    await entry(admin, deptDriveA, 'admins');

    const res = await listAudit(coordA1);
    expect(res.status).toBe(200);
    expect(reasonsOf(res)).toEqual(['mine-1', 'mine-2']);
    expect(res.body.meta.total).toBe(2);

    const byActor = await listAudit(coordA1, { actorId: String(coordA2._id) });
    expect(byActor.status).toBe(200);
    expect(byActor.body.data).toEqual([]);
    expect(byActor.body.meta.total).toBe(0);

    const byAdmin = await listAudit(coordA1, { actorId: String(admin._id) });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.data).toEqual([]);

    // Their own drive filter only returns their own entry on that drive.
    expect(reasonsOf(await listAudit(coordA1, { driveId: String(deptDriveA._id) }))).toEqual(['mine-1']);

    const byEntity = await listAudit(coordA1, { entityId: String(theirs.entityId) });
    expect(byEntity.status).toBe(200);
    expect(byEntity.body.data).toEqual([]);
  });
});

describe('GET /api/audit as PO', () => {
  let poATech;
  let poAAnyCategory;
  let coordATech;
  let coordAMgmt;
  let coordB;
  let poB;

  beforeEach(async () => {
    poATech = await makeUser('po', 'PO A Tech', deptA, tech);
    poAAnyCategory = await makeUser('po', 'PO A Any', deptA);
    coordATech = await makeUser('coordinator', 'Coord A Tech', deptA, tech);
    coordAMgmt = await makeUser('coordinator', 'Coord A Mgmt', deptA, mgmt);
    coordB = await makeUser('coordinator', 'Coord B', deptB, tech);
    poB = await makeUser('po', 'PO B', deptB, tech);

    await entry(admin, deptDriveA, 'admin-on-dept-A-drive');
    await entry(coordB, deptDriveA, 'deptB-actor-on-dept-A-drive');
    await entry(coordATech, uniDriveB, 'deptA-actor-on-university-drive');
    await entry(poATech, uniDriveA, 'own-entry');
    await entry(coordAMgmt, uniDriveA, 'deptA-mgmt-actor-on-university-drive');
    await entry(coordB, uniDriveB, 'deptB-actor-on-university-drive');
    await entry(poB, uniDriveA, 'poB-on-university-drive');
    await entry(admin, deptDriveB, 'admin-on-dept-B-drive');
    await entry(admin, uniDriveA, 'admin-on-university-drive');
    await entry(coordATech, null, 'deptA-actor-no-drive');
  });

  it('sees drives of their department, entries by their department and their own entries', async () => {
    const res = await listAudit(poATech);
    expect(res.status).toBe(200);
    expect(reasonsOf(res)).toEqual(
      [
        'admin-on-dept-A-drive',
        'deptB-actor-on-dept-A-drive',
        'deptA-actor-on-university-drive',
        'own-entry',
        'deptA-actor-no-drive',
      ].sort()
    );
    expect(res.body.meta.total).toBe(5);
  });

  it('never sees another department drive, nor a university drive entry made by another department', async () => {
    const reasons = reasonsOf(await listAudit(poATech));
    expect(reasons).not.toContain('admin-on-dept-B-drive');
    expect(reasons).not.toContain('deptB-actor-on-university-drive');
    expect(reasons).not.toContain('poB-on-university-drive');
    expect(reasons).not.toContain('admin-on-university-drive');
  });

  it('never sees entries of the same department but another category when the PO has a category', async () => {
    expect(reasonsOf(await listAudit(poATech))).not.toContain('deptA-mgmt-actor-on-university-drive');
    expect((await listAudit(poATech, { actorId: String(coordAMgmt._id) })).body.data).toEqual([]);

    // A PO of the same department without a category sees every category of the department.
    expect(reasonsOf(await listAudit(poAAnyCategory))).toContain('deptA-mgmt-actor-on-university-drive');
    expect(reasonsOf(await listAudit(poAAnyCategory))).toContain('deptA-actor-on-university-drive');
  });

  it('a PO without a department sees only their own actions', async () => {
    const poNoDept = await makeUser('po', 'PO No Dept');
    await entry(poNoDept, uniDriveA, 'lonely-1');
    await entry(poNoDept, deptDriveA, 'lonely-2');

    const res = await listAudit(poNoDept);
    expect(res.status).toBe(200);
    expect(reasonsOf(res)).toEqual(['lonely-1', 'lonely-2']);
    expect(res.body.meta.total).toBe(2);
    expect((await listAudit(poNoDept, { actorId: String(admin._id) })).body.data).toEqual([]);
  });

  it('a filter for another department drive or actor returns an empty page, never wider', async () => {
    for (const query of [
      { driveId: String(deptDriveB._id) },
      { actorId: String(poB._id) },
      { actorId: String(admin._id), driveId: String(deptDriveB._id) },
      { driveId: String(uniDriveB._id), actorId: String(coordB._id) },
    ]) {
      const res = await listAudit(poATech, query);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    }
    // A filter inside the scope narrows it.
    expect(reasonsOf(await listAudit(poATech, { driveId: String(deptDriveA._id) }))).toEqual([
      'admin-on-dept-A-drive',
      'deptB-actor-on-dept-A-drive',
    ]);
  });

  it('never sees POLICY_UPDATED, USER_CREATED or other account-management entries made by the admin', async () => {
    const student = await makeUser('student', 'New Student', deptA, tech);
    await entry(admin, null, 'admin-policy', {
      action: 'POLICY_UPDATED',
      entityType: 'Setting',
      before: { value: 1 },
      after: { value: 2 },
    });
    await entry(admin, null, 'admin-user-created', {
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: student._id,
    });
    await entry(admin, null, 'admin-user-changed', {
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: coordATech._id,
    });
    await entry(admin, null, 'admin-user-deactivated', {
      action: 'USER_DEACTIVATED',
      entityType: 'User',
      entityId: coordATech._id,
    });

    const hidden = ['admin-policy', 'admin-user-created', 'admin-user-changed', 'admin-user-deactivated'];
    for (const po of [poATech, poAAnyCategory]) {
      const reasons = reasonsOf(await listAudit(po));
      for (const reason of hidden) expect(reasons).not.toContain(reason);
    }

    // Asking for them directly gives an empty page, not an error and not the entries.
    for (const query of [
      { action: 'POLICY_UPDATED' },
      { action: 'USER_CREATED' },
      { entityType: 'User' },
      { entityType: 'Setting' },
      { actorId: String(admin._id), action: 'USER_CREATED' },
      { entityId: String(student._id) },
    ]) {
      const res = await listAudit(poATech, query);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    }

    // The admin still sees every one of them.
    const adminReasons = reasonsOf(await listAudit(admin, { limit: 100 }));
    for (const reason of hidden) expect(adminReasons).toContain(reason);
  });

  it('sees USER_CREATED entries only when the PO made them (own actions)', async () => {
    const created = await makeUser('coordinator', 'Made By PO A', deptA, tech);
    const createdByB = await makeUser('coordinator', 'Made By PO B', deptB, tech);
    await entry(poATech, null, 'poA-created-user', {
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: created._id,
    });
    await entry(poB, null, 'poB-created-user', {
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: createdByB._id,
    });
    await entry(admin, null, 'admin-created-user', {
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: createdByB._id,
    });

    const own = await listAudit(poATech, { action: 'USER_CREATED' });
    expect(own.status).toBe(200);
    expect(reasonsOf(own)).toEqual(['poA-created-user']);
    expect(own.body.meta.total).toBe(1);
    expect(own.body.data[0].actor).toEqual({ id: String(poATech._id), name: 'PO A Tech', role: 'po' });

    const other = await listAudit(poB, { action: 'USER_CREATED' });
    expect(reasonsOf(other)).toEqual(['poB-created-user']);

    const all = reasonsOf(await listAudit(poATech));
    expect(all).toContain('poA-created-user');
    expect(all).not.toContain('poB-created-user');
    expect(all).not.toContain('admin-created-user');
  });

  it('a scope that cannot be worked out returns only the PO own entries, never an error and never more', async () => {
    const poNoDept = await makeUser('po', 'PO No Dept');
    await entry(poNoDept, uniDriveA, 'own-on-drive');
    await entry(poNoDept, null, 'own-user-created', { action: 'USER_CREATED', entityType: 'User' });
    await entry(admin, null, 'admin-policy', { action: 'POLICY_UPDATED', entityType: 'Setting' });
    await entry(admin, null, 'admin-user-created', { action: 'USER_CREATED', entityType: 'User' });
    await entry(admin, deptDriveA, 'admin-on-dept-A-drive-2');
    await entry(coordATech, deptDriveA, 'coord-on-dept-A-drive');

    const res = await listAudit(poNoDept);
    expect(res.status).toBe(200);
    expect(reasonsOf(res)).toEqual(['own-on-drive', 'own-user-created']);
    expect(res.body.meta.total).toBe(2);

    for (const query of [
      { driveId: String(deptDriveA._id) },
      { actorId: String(admin._id) },
      { actorId: String(coordATech._id) },
      { action: 'POLICY_UPDATED' },
      { entityType: 'User', actorId: String(admin._id) },
    ]) {
      const filtered = await listAudit(poNoDept, query);
      expect(filtered.status).toBe(200);
      expect(filtered.body.data).toEqual([]);
      expect(filtered.body.meta.total).toBe(0);
    }
    expect(reasonsOf(await listAudit(poNoDept, { action: 'USER_CREATED' }))).toEqual(['own-user-created']);

    // A department-less PO who is an unusable scope for a category-only user behaves the same.
    const poOnlyCategory = await createUser({ role: 'po', name: 'PO Only Category', categoryId: tech._id });
    await entry(poOnlyCategory, null, 'only-mine');
    const catRes = await listAudit(poOnlyCategory);
    expect(catRes.status).toBe(200);
    expect(reasonsOf(catRes)).toEqual(['only-mine']);
  });

  it('scopes the total as well as the page', async () => {
    const res = await listAudit(poB);
    expect(reasonsOf(res)).toEqual(
      [
        'admin-on-dept-B-drive',
        'deptB-actor-on-dept-A-drive',
        'deptB-actor-on-university-drive',
        'poB-on-university-drive',
      ].sort()
    );
    expect(res.body.meta.total).toBe(4);
  });
});

describe('GET /api/audit items', () => {
  it('carries id, time, action, entity, drive, actor, before, after and reason', async () => {
    const coordA = await makeUser('coordinator', 'Coord A', deptA, tech);
    const created = await audit({
      actorId: coordA._id,
      action: 'DRIVE_STATUS_CHANGED',
      entityType: 'Drive',
      entityId: deptDriveA._id,
      driveId: deptDriveA._id,
      before: { status: 'Open' },
      after: { status: 'Closed' },
      reason: 'Registration closed',
    });

    const res = await listAudit(admin);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        id: String(created._id),
        at: created.at.toISOString(),
        action: 'DRIVE_STATUS_CHANGED',
        entityType: 'Drive',
        entityId: String(deptDriveA._id),
        drive: { id: String(deptDriveA._id), companyName: 'Alpha Corp', roleTitle: 'Dept A role' },
        actor: { id: String(coordA._id), name: 'Coord A', role: 'coordinator' },
        before: { status: 'Open' },
        after: { status: 'Closed' },
        reason: 'Registration closed',
      },
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|email/i);
  });

  it('gives null for a deleted actor, a deleted drive and an entry without a drive', async () => {
    const gone = await makeUser('coordinator', 'Gone Soon', deptA, tech);
    const goneDrive = await Drive.create(
      buildDrive({ companyId: companyA._id, sessionId: oid(), createdBy: admin._id, roleTitle: 'Doomed' })
    );
    await entry(gone, goneDrive, 'orphan');
    await entry(admin, null, 'no-drive');
    await User.deleteOne({ _id: gone._id });
    await Drive.deleteOne({ _id: goneDrive._id });

    const res = await listAudit(admin);
    const orphan = res.body.data.find((item) => item.reason === 'orphan');
    expect(orphan.actor).toBeNull();
    expect(orphan.drive).toBeNull();
    const noDrive = res.body.data.find((item) => item.reason === 'no-drive');
    expect(noDrive.drive).toBeNull();
    expect(noDrive.actor).toEqual({ id: String(admin._id), name: 'Admin User', role: 'admin' });
  });

  it('gives a null company name when the company is gone', async () => {
    await entry(admin, uniDriveB, 'company-gone');
    await Company.deleteOne({ _id: companyB._id });
    const res = await listAudit(admin);
    expect(res.body.data[0].drive).toEqual({
      id: String(uniDriveB._id),
      companyName: null,
      roleTitle: 'Uni B role',
    });
  });

  it('removes password, passwordHash, token and resetToken keys from before and after, leaving the stored entry as it was', async () => {
    const stored = await entry(admin, uniDriveA, 'scrub', {
      before: {
        status: 'Open',
        password: 'plain',
        passwordHash: 'hash',
        nested: { token: 'abc', keep: 1, deeper: [{ resetToken: 'r', ok: true }] },
      },
      after: { status: 'Closed', resetToken: 'reset', apiSecret: 's', list: [{ token: 't', keep: 2 }] },
    });

    const res = await listAudit(admin);
    const item = res.body.data.find((row) => row.id === String(stored._id));
    expect(item.before).toEqual({ status: 'Open', nested: { keep: 1, deeper: [{ ok: true }] } });
    expect(item.after).toEqual({ status: 'Closed', list: [{ keep: 2 }] });
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/plain|"abc"|"reset"|"hash"/);

    const reread = await AuditLog.findById(stored._id).lean();
    expect(reread.before.password).toBe('plain');
    expect(reread.before.passwordHash).toBe('hash');
    expect(reread.before.nested.token).toBe('abc');
    expect(reread.before.nested.deeper[0].resetToken).toBe('r');
    expect(reread.after.resetToken).toBe('reset');
  });

  it('scrubAudit does not change its input', () => {
    const input = { a: { token: 'x', b: [{ passwordHash: 'y', c: 1 }] }, d: new Date(0) };
    const copy = JSON.parse(JSON.stringify(input));
    const output = scrubAudit(input);
    expect(output).toEqual({ a: { b: [{ c: 1 }] }, d: new Date(0) });
    expect(JSON.parse(JSON.stringify(input))).toEqual(copy);
    expect(scrubAudit(null)).toBeNull();
    expect(scrubAudit('text')).toBe('text');
  });

  it('runs a fixed number of queries however many rows there are', async () => {
    const actors = [];
    for (let i = 0; i < 4; i += 1) actors.push(await makeUser('coordinator', `Coord ${i}`, deptA, tech));
    const drives = [uniDriveA, uniDriveB, deptDriveA, deptDriveB];
    for (let i = 0; i < 12; i += 1) await entry(actors[i % 4], drives[i % 4], `row-${i}`);

    const spies = {
      user: jest.spyOn(User, 'find'),
      drive: jest.spyOn(Drive, 'find'),
      company: jest.spyOn(Company, 'find'),
      audit: jest.spyOn(AuditLog, 'find'),
    };
    try {
      const res = await listAudit(admin);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(12);
      expect(spies.audit).toHaveBeenCalledTimes(1);
      expect(spies.user).toHaveBeenCalledTimes(1);
      expect(spies.drive).toHaveBeenCalledTimes(1);
      expect(spies.company).toHaveBeenCalledTimes(1);
    } finally {
      Object.values(spies).forEach((spy) => spy.mockRestore());
    }
  });

  it('for a PO the scope costs one Drive query and one User query on top', async () => {
    const po = await makeUser('po', 'PO A', deptA, tech);
    const actors = [];
    for (let i = 0; i < 3; i += 1) actors.push(await makeUser('coordinator', `Coord ${i}`, deptA, tech));
    for (let i = 0; i < 9; i += 1) await entry(actors[i % 3], i % 2 ? deptDriveA : uniDriveA, `row-${i}`);

    const userSpy = jest.spyOn(User, 'find');
    const driveSpy = jest.spyOn(Drive, 'find');
    try {
      const res = await listAudit(po);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(9);
      expect(userSpy).toHaveBeenCalledTimes(2);
      expect(driveSpy).toHaveBeenCalledTimes(2);
    } finally {
      userSpy.mockRestore();
      driveSpy.mockRestore();
    }
  });
});

describe('GET /api/audit access', () => {
  it.each(['student', 'volunteer', 'training'])('%s gets 403', async (role) => {
    const actor = await makeUser(role, `Some ${role}`, deptA, tech);
    await entry(actor, null, 'mine');
    expect((await listAudit(actor)).status).toBe(403);
  });

  it('a missing or bad token gives 401', async () => {
    expect((await request(app).get('/api/audit')).status).toBe(401);
    const bad = await request(app).get('/api/audit').set('Authorization', 'Bearer not-a-token');
    expect(bad.status).toBe(401);
  });

  it('answers with Cache-Control no-store and a { data, meta } body', async () => {
    await entry(admin, null, 'x');
    const res = await listAudit(admin);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 1 });
  });

  it('has no route that writes, changes or deletes audit entries', async () => {
    const stored = await entry(admin, uniDriveA, 'keep-me');
    const id = String(stored._id);
    const before = await AuditLog.find({}).lean();

    for (const path of ['/api/audit', `/api/audit/${id}`]) {
      for (const method of ['post', 'put', 'patch', 'delete']) {
        const res = await request(app)[method](path).set(authHeader(admin)).send({ reason: 'edited' });
        expect([404, 405]).toContain(res.status);
      }
    }
    expect([404, 405]).toContain((await request(app).get(`/api/audit/${id}`).set(authHeader(admin))).status);

    const after = await AuditLog.find({}).lean();
    expect(after).toEqual(before);
  });

  it('the model still rejects updateOne and deleteOne on audit entries', async () => {
    const stored = await entry(admin, uniDriveA, 'locked');
    await expect(AuditLog.updateOne({ _id: stored._id }, { $set: { reason: 'edited' } })).rejects.toThrow(
      /append-only/
    );
    await expect(AuditLog.deleteOne({ _id: stored._id })).rejects.toThrow(/append-only/);
    expect((await AuditLog.findById(stored._id).lean()).reason).toBe('locked');
  });

  it('the collection has the indexes { at: -1 } and { actorId: 1, at: -1 }', async () => {
    const indexes = await AuditLog.collection.indexes();
    const keys = indexes.map((index) => JSON.stringify(index.key));
    expect(keys).toContain(JSON.stringify({ at: -1 }));
    expect(keys).toContain(JSON.stringify({ actorId: 1, at: -1 }));
    expect(keys).toContain(JSON.stringify({ entityType: 1, entityId: 1, at: -1 }));
    expect(keys).toContain(JSON.stringify({ driveId: 1, at: -1 }));
  });
});
