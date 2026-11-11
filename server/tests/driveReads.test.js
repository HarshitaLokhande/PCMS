const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const StudentProfile = require('../src/models/StudentProfile');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const driveService = require('../src/services/driveService');
const driveAccess = require('../src/services/driveAccess');
const { registrationStatus } = require('../src/services/driveDto');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildStudentProfile,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SECRET_ROLE = 'Secret Role Title';

const getOne = (actor, id) => request(app).get(`/api/drives/${id}`).set(authHeader(actor));
const getList = (actor, query = {}) => request(app).get('/api/drives').query(query).set(authHeader(actor));
const listIds = (res) => res.body.data.map((drive) => drive.id);
const targetIndexes = (dto) => dto.targets.map((target) => target.targetIndex);
const autoCloses = (driveId) =>
  AuditLog.countDocuments({ action: AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, entityId: driveId });
const asActor = (user) => ({
  id: String(user._id),
  role: user.role,
  departmentId: user.departmentId ? String(user.departmentId) : null,
  categoryId: user.categoryId ? String(user.categoryId) : null,
});

let admin;
let poA;
let poATech;
let poB;
let student;
let deptA;
let deptB;
let tech;
let progA1;
let progA2;
let progB1;
let session;
let company;
let otherCompany;

const storedTarget = (programme, overrides = {}) => ({
  departmentId: programme.departmentId,
  programmeId: programme._id,
  categoryId: programme.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

// Registration opened an hour ago and closes in closeDays days, relative to the real clock used by the routes.
const currentDates = (closeDays = 2) => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + closeDays * DAY),
    driveDate: new Date(now + (closeDays + 3) * DAY),
  };
};

const expiredDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - 3 * DAY),
    registrationClosesAt: new Date(now - DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      roleTitle: SECRET_ROLE,
      dates: currentDates(),
      targets: [storedTarget(progA1)],
      ...overrides,
    })
  );

const createPublished = (overrides = {}) =>
  createDrive({ status: 'Open', criteriaLocked: true, publishedAt: new Date(), ...overrides });

const createDeptDrive = (department, overrides = {}) =>
  createDrive({ level: 'department', ownerDepartmentId: department._id, ...overrides });

const createStudent = async (programme, batch = 2027) => {
  const user = await createUser({ role: 'student', departmentId: programme.departmentId, categoryId: programme.categoryId });
  await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: programme._id,
      departmentId: programme.departmentId,
      categoryId: programme.categoryId,
      batch,
    })
  );
  return user;
};

const assign = (user, drive, scope) =>
  CoordinatorAssignment.create(
    buildCoordinatorAssignment({ userId: user._id, driveId: drive._id, assignedBy: admin._id, scope })
  );

// An out-of-scope caller gets an error body only, with nothing from the drive in it.
const expectNoDriveData = (res) => {
  expect(res.body.data).toBeUndefined();
  expect(Object.keys(res.body).sort()).toEqual(expect.arrayContaining(['code', 'message']));
  const text = JSON.stringify(res.body);
  expect(text).not.toContain(SECRET_ROLE);
  expect(text).not.toContain(company.name);
};

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Drive.init(),
    StudentProfile.init(),
    CoordinatorAssignment.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  let mgmt;
  [tech, mgmt] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progA1, progA2, progB1] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: tech._id })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: mgmt._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: tech._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027, 2028] }));
  [company, otherCompany] = await Promise.all([
    Company.create(buildCompany({ name: 'Infosys' })),
    Company.create(buildCompany({ name: 'Wipro' })),
  ]);

  admin = await createUser({ role: 'admin' });
  poA = await createUser({ role: 'po', departmentId: deptA._id });
  poATech = await createUser({ role: 'po', departmentId: deptA._id, categoryId: tech._id });
  poB = await createUser({ role: 'po', departmentId: deptB._id });
  student = await createStudent(progA1, 2027);
});

describe('authentication and roles', () => {
  it('both read routes return 401 without a token', async () => {
    expect((await request(app).get('/api/drives')).status).toBe(401);
    expect((await request(app).get(`/api/drives/${oid()}`)).status).toBe(401);
  });

  it('training gets 403 on both read routes', async () => {
    const training = await createUser({ role: 'training', departmentId: deptA._id });
    const drive = await createPublished();

    for (const res of [await getList(training), await getOne(training, drive._id)]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
      expectNoDriveData(res);
    }
  });

  it('a bad id gives 400 and an unknown id gives 404 for an admin', async () => {
    const bad = await getOne(admin, 'not-an-id');
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');

    const unknown = await getOne(admin, oid());
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('NOT_FOUND');
  });
});

describe('lazy close on read (roadmap item 3, T-D2, B.5)', () => {
  it('a student GET of an expired Open drive shows it Closed and writes exactly one automatic close', async () => {
    const drive = await createPublished({ dates: expiredDates() });

    const res = await getOne(student, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.drive).toMatchObject({
      id: String(drive._id),
      status: 'Closed',
      registrationOpen: false,
      registrationState: 'Closed',
    });
    expect((await Drive.findById(drive._id)).status).toBe('Closed');
    expect(await autoCloses(drive._id)).toBe(1);

    const again = await getOne(student, drive._id);
    expect(again.status).toBe(200);
    expect(again.body.data.drive.status).toBe('Closed');
    expect(await autoCloses(drive._id)).toBe(1);
  });

  it('the list sweeps every expired drive first, also those the caller cannot see', async () => {
    const visible = await createPublished({ dates: expiredDates() });
    const hidden = await createPublished({ dates: expiredDates(), targets: [storedTarget(progB1)] });
    const running = await createPublished();

    const res = await getList(student);
    expect(res.status).toBe(200);
    const byId = new Map(res.body.data.map((drive) => [drive.id, drive]));
    expect(byId.get(String(visible._id))).toMatchObject({ status: 'Closed', registrationState: 'Closed' });
    expect(byId.get(String(running._id))).toMatchObject({ status: 'Open', registrationState: 'Open' });
    expect(byId.has(String(hidden._id))).toBe(false);

    expect((await Drive.findById(hidden._id)).status).toBe('Closed');
    expect(await autoCloses(visible._id)).toBe(1);
    expect(await autoCloses(hidden._id)).toBe(1);

    await getList(student);
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO })).toBe(2);
  });
});

describe('student visibility (D87)', () => {
  it('sees only non-Draft drives with a target of their programme and batch', async () => {
    const match = await createPublished();
    const draft = await createDrive();
    const otherProgramme = await createPublished({ targets: [storedTarget(progA2)] });
    const otherBatch = await createPublished({ targets: [storedTarget(progA1, { yearOfPassing: 2028 })] });

    const res = await getList(student);
    expect(res.status).toBe(200);
    expect(listIds(res)).toEqual([String(match._id)]);
    expect(res.body.meta.total).toBe(1);

    expect((await getOne(student, match._id)).status).toBe(200);
    for (const hidden of [draft, otherProgramme, otherBatch]) {
      const one = await getOne(student, hidden._id);
      expect(one.status).toBe(404);
      expectNoDriveData(one);
    }
  });

  it('a student without a profile gets an empty page and 404 by id', async () => {
    const noProfile = await createUser({ role: 'student' });
    const drive = await createPublished();

    const res = await getList(noProfile);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 0 });

    const one = await getOne(noProfile, drive._id);
    expect(one.status).toBe(404);
    expectNoDriveData(one);
  });

  it('sees only the matching target, which keeps its original targetIndex', async () => {
    const drive = await createPublished({
      targets: [storedTarget(progB1), storedTarget(progA2), storedTarget(progA1)],
    });

    const one = await getOne(student, drive._id);
    expect(one.status).toBe(200);
    expect(one.body.data.drive.targets).toHaveLength(1);
    expect(one.body.data.drive.targets[0]).toMatchObject({ targetIndex: 2, programmeId: String(progA1._id) });

    const list = await getList(student);
    expect(targetIndexes(list.body.data[0])).toEqual([2]);
  });

  it('the student response has no createdBy, criteriaLocked or publishedAt; the admin response has them', async () => {
    const drive = await createPublished();

    const own = (await getOne(student, drive._id)).body.data.drive;
    for (const field of ['createdBy', 'criteriaLocked', 'publishedAt']) expect(own).not.toHaveProperty(field);
    const listed = (await getList(student)).body.data[0];
    for (const field of ['createdBy', 'criteriaLocked', 'publishedAt']) expect(listed).not.toHaveProperty(field);

    const staff = (await getOne(admin, drive._id)).body.data.drive;
    expect(staff).toMatchObject({ createdBy: String(admin._id), criteriaLocked: true });
    expect(staff.publishedAt).not.toBeNull();
  });
});

describe('PO visibility (D87, DRV-10)', () => {
  let ownDraft;
  let otherDraft;
  let adminDraft;
  let otherPublished;
  let university;

  beforeEach(async () => {
    ownDraft = await createDeptDrive(deptA);
    otherDraft = await createDeptDrive(deptB, { targets: [storedTarget(progB1)] });
    adminDraft = await createDrive();
    otherPublished = await createDeptDrive(deptB, { status: 'Open', targets: [storedTarget(progB1)] });
    university = await createPublished({
      targets: [storedTarget(progB1), storedTarget(progA1), storedTarget(progA2)],
    });
  });

  it('sees their own Drafts but not another department or the admin Drafts', async () => {
    const res = await getList(poA);
    expect(res.status).toBe(200);
    expect(listIds(res).sort()).toEqual([String(ownDraft._id), String(university._id)].sort());

    expect((await getOne(poA, ownDraft._id)).status).toBe(200);
    for (const hidden of [otherDraft, adminDraft]) {
      const one = await getOne(poA, hidden._id);
      expect(one.status).toBe(403);
      expectNoDriveData(one);
    }
  });

  it('sees a published university drive with only the targets of their department', async () => {
    const res = await getOne(poA, university._id);
    expect(res.status).toBe(200);
    expect(targetIndexes(res.body.data.drive)).toEqual([1, 2]);

    const listed = (await getList(poA)).body.data.find((drive) => drive.id === String(university._id));
    expect(targetIndexes(listed)).toEqual([1, 2]);
  });

  it('a PO with a category sees only the targets of that category', async () => {
    const res = await getOne(poATech, university._id);
    expect(res.status).toBe(200);
    expect(res.body.data.drive.targets).toHaveLength(1);
    expect(res.body.data.drive.targets[0]).toMatchObject({ targetIndex: 1, categoryId: String(tech._id) });
  });

  it('a PO of another department gets 403 by id and does not see the drive in the list', async () => {
    const deptADrive = await createDeptDrive(deptA, { status: 'Open' });

    const one = await getOne(poB, deptADrive._id);
    expect(one.status).toBe(403);
    expectNoDriveData(one);

    const list = await getList(poB);
    expect(listIds(list)).not.toContain(String(deptADrive._id));
    expect(listIds(list).sort()).toEqual([String(otherDraft._id), String(otherPublished._id), String(university._id)].sort());
  });

  it('an unknown id gives 404', async () => {
    expect((await getOne(poA, oid())).status).toBe(404);
  });
});

describe('hiddenTargetCount (D107)', () => {
  const listed = async (actor, drive) =>
    (await getList(actor)).body.data.find((item) => item.id === String(drive._id));

  it('counts the stored targets a PO cannot see, by id and in the list', async () => {
    const drive = await createPublished({
      targets: [storedTarget(progB1), storedTarget(progA1), storedTarget(progA2)],
    });

    expect((await getOne(poA, drive._id)).body.data.drive.hiddenTargetCount).toBe(1);
    expect((await getOne(poATech, drive._id)).body.data.drive.hiddenTargetCount).toBe(2);
    expect((await listed(poA, drive)).hiddenTargetCount).toBe(1);
    expect((await listed(poATech, drive)).hiddenTargetCount).toBe(2);
  });

  it('counts a hidden target at the end of the list, where targetIndex shows no gap', async () => {
    const drive = await createDeptDrive(deptA, { targets: [storedTarget(progA1), storedTarget(progA2)] });

    const one = (await getOne(poATech, drive._id)).body.data.drive;
    expect(targetIndexes(one)).toEqual([0]);
    expect(one.hiddenTargetCount).toBe(1);
    expect((await listed(poATech, drive)).hiddenTargetCount).toBe(1);

    expect((await getOne(poA, drive._id)).body.data.drive.hiddenTargetCount).toBe(0);
  });

  it('is 0 for the admin', async () => {
    const drive = await createPublished({ targets: [storedTarget(progB1), storedTarget(progA1)] });

    expect((await getOne(admin, drive._id)).body.data.drive.hiddenTargetCount).toBe(0);
    expect((await listed(admin, drive)).hiddenTargetCount).toBe(0);
  });

  it('a coordinator gets the targets outside their assignment scope', async () => {
    const coordinator = await createUser({ role: 'coordinator' });
    const drive = await createPublished({
      targets: [storedTarget(progB1), storedTarget(progA1), storedTarget(progA2)],
    });
    await assign(coordinator, drive, { departmentId: deptA._id, categoryId: tech._id });

    expect((await getOne(coordinator, drive._id)).body.data.drive.hiddenTargetCount).toBe(2);
  });

  it('is absent from student responses', async () => {
    const drive = await createPublished({ targets: [storedTarget(progA1), storedTarget(progB1)] });

    expect((await getOne(student, drive._id)).body.data.drive).not.toHaveProperty('hiddenTargetCount');
    expect(await listed(student, drive)).not.toHaveProperty('hiddenTargetCount');
  });

  it('a missing viewer counts every target as hidden, and the admin counts none', async () => {
    const drive = (await createPublished({ targets: [storedTarget(progA1), storedTarget(progB1)] })).toObject();

    expect(driveAccess.hiddenTargetCount(null, drive)).toBe(2);
    expect(driveAccess.hiddenTargetCount(await driveAccess.loadDriveViewer(asActor(admin)), drive)).toBe(0);
    expect(driveAccess.hiddenTargetCount(await driveAccess.loadDriveViewer(asActor(poATech)), drive)).toBe(1);
  });
});

describe.each(['coordinator', 'volunteer'])('%s visibility (D87, D27)', (role) => {
  let staff;

  beforeEach(async () => {
    staff = await createUser({ role });
  });

  it('with an assignment sees the drive with only the targets covered by its scope', async () => {
    const drive = await createPublished({
      targets: [storedTarget(progB1), storedTarget(progA1), storedTarget(progA2)],
    });
    await assign(staff, drive, { departmentId: deptA._id, categoryId: tech._id });

    const res = await getOne(staff, drive._id);
    expect(res.status).toBe(200);
    expect(targetIndexes(res.body.data.drive)).toEqual([1]);

    const list = await getList(staff);
    expect(listIds(list)).toEqual([String(drive._id)]);
    expect(targetIndexes(list.body.data[0])).toEqual([1]);
  });

  it('a programme scope keeps only that programme', async () => {
    const drive = await createPublished({ targets: [storedTarget(progA1), storedTarget(progA2)] });
    await assign(staff, drive, { programmeIds: [progA2._id] });

    expect(targetIndexes((await getOne(staff, drive._id)).body.data.drive)).toEqual([1]);
  });

  it('a scope-less assignment shows the drive with zero targets', async () => {
    const drive = await createPublished();
    await assign(staff, drive, undefined);

    const res = await getOne(staff, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.drive.targets).toEqual([]);
  });

  it('never sees a Draft, even with an assignment', async () => {
    const draft = await createDrive();
    await assign(staff, draft, { departmentId: deptA._id });

    const one = await getOne(staff, draft._id);
    expect(one.status).toBe(403);
    expectNoDriveData(one);
    expect((await getList(staff)).body.data).toEqual([]);
  });

  it('without an active assignment gets 403, and a missing drive also gives 403', async () => {
    const unassigned = await createPublished();
    const inactive = await createPublished();
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: staff._id,
        driveId: inactive._id,
        assignedBy: admin._id,
        scope: { departmentId: deptA._id },
        active: false,
      })
    );

    for (const id of [unassigned._id, inactive._id, oid()]) {
      const res = await getOne(staff, id);
      expect(res.status).toBe(403);
      expectNoDriveData(res);
    }
    const list = await getList(staff);
    expect(list.body.data).toEqual([]);
    expect(list.body.meta.total).toBe(0);
  });
});

describe('admin and the list', () => {
  it('an admin sees every drive, Drafts included, with every target', async () => {
    const deptDraft = await createDeptDrive(deptB, { targets: [storedTarget(progB1)] });
    const university = await createPublished({ targets: [storedTarget(progA1), storedTarget(progB1)] });

    const res = await getList(admin);
    expect(listIds(res).sort()).toEqual([String(deptDraft._id), String(university._id)].sort());

    const one = await getOne(admin, university._id);
    expect(targetIndexes(one.body.data.drive)).toEqual([0, 1]);
    expect(one.body.data.drive.company).toEqual({ id: String(company._id), name: 'Infosys' });
  });

  it('sorts by registration close time, newest first, and paginates with meta', async () => {
    const soon = await createPublished({ dates: currentDates(1) });
    const later = await createPublished({ dates: currentDates(3) });
    const latest = await createPublished({ dates: currentDates(5) });

    const all = await getList(admin);
    expect(listIds(all)).toEqual([String(latest._id), String(later._id), String(soon._id)]);

    const page2 = await getList(admin, { page: 2, limit: 1 });
    expect(page2.status).toBe(200);
    expect(listIds(page2)).toEqual([String(later._id)]);
    expect(page2.body.meta).toEqual({ page: 2, limit: 1, total: 3 });
  });

  it('filters by status, level, sessionId and companyId', async () => {
    const otherSession = await Session.create(buildSession());
    const open = await createPublished();
    const draft = await createDrive();
    const department = await createDeptDrive(deptA, { status: 'Open' });
    const inOtherSession = await createPublished({ sessionId: otherSession._id });
    const ofOtherCompany = await createPublished({ companyId: otherCompany._id });

    const byStatus = await getList(admin, { status: 'Draft' });
    expect(listIds(byStatus)).toEqual([String(draft._id)]);

    const byLevel = await getList(admin, { level: 'department' });
    expect(listIds(byLevel)).toEqual([String(department._id)]);

    const bySession = await getList(admin, { sessionId: String(otherSession._id) });
    expect(listIds(bySession)).toEqual([String(inOtherSession._id)]);

    const byCompany = await getList(admin, { companyId: String(otherCompany._id) });
    expect(listIds(byCompany)).toEqual([String(ofOtherCompany._id)]);
    expect(byCompany.body.data[0].company).toEqual({ id: String(otherCompany._id), name: 'Wipro' });

    const combined = await getList(admin, { status: 'Open', level: 'university', companyId: String(company._id) });
    expect(listIds(combined).sort()).toEqual([String(open._id), String(inOtherSession._id)].sort());
  });

  it('a filter does not widen what a student sees', async () => {
    await createDrive();
    const res = await getList(student, { status: 'Draft' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it.each([
    ['an unknown status', { status: 'Archived' }, 'query.status'],
    ['an unknown level', { level: 'global' }, 'query.level'],
    ['a bad sessionId', { sessionId: 'abc' }, 'query.sessionId'],
    ['a bad companyId', { companyId: 'abc' }, 'query.companyId'],
    ['a page of 0', { page: 0 }, 'query.page'],
    ['a limit over 100', { limit: 101 }, 'query.limit'],
  ])('%s gives 400', async (_label, query, path) => {
    const res = await getList(admin, query);
    expect(res.status).toBe(400);
    expect(res.body.details.map((detail) => detail.path)).toContain(path);
  });

  it('builds the page with one company query', async () => {
    await createPublished();
    await createPublished();
    await createPublished({ companyId: otherCompany._id });

    const spy = jest.spyOn(Company, 'find');
    try {
      const res = await getList(admin);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('reads the database on every request (no cache)', async () => {
    const drive = await createPublished();
    expect((await getOne(admin, drive._id)).body.data.drive.roleTitle).toBe(SECRET_ROLE);

    await Drive.updateOne({ _id: drive._id }, { $set: { roleTitle: 'Changed' } });
    expect((await getOne(admin, drive._id)).body.data.drive.roleTitle).toBe('Changed');
    expect((await getList(admin)).body.data[0].roleTitle).toBe('Changed');
  });
});

describe('registrationOpen and registrationState (D87)', () => {
  const opensAt = new Date('2026-11-20T04:30:00.000Z');
  const closesAt = new Date('2026-11-22T11:30:00.000Z');
  const windowDates = { registrationOpensAt: opensAt, registrationClosesAt: closesAt, driveDate: new Date('2026-11-25T04:30:00.000Z') };
  const at = (time) => new Date(time);

  it('just before the open time: NotOpenYet', async () => {
    const drive = await createPublished({ dates: windowDates });
    const dto = await driveService.getDrive(drive._id, asActor(admin), at(opensAt.getTime() - 1));
    expect(dto).toMatchObject({ status: 'Open', registrationOpen: false, registrationState: 'NotOpenYet' });
  });

  it('at the open time and inside the window: Open', async () => {
    const drive = await createPublished({ dates: windowDates });
    for (const now of [opensAt, at(opensAt.getTime() + DAY), at(closesAt.getTime() - 1)]) {
      const dto = await driveService.getDrive(drive._id, asActor(admin), now);
      expect(dto).toMatchObject({ status: 'Open', registrationOpen: true, registrationState: 'Open' });
    }
  });

  it('at the close time: Closed, and the drive is closed in the database', async () => {
    const drive = await createPublished({ dates: windowDates });
    const dto = await driveService.getDrive(drive._id, asActor(admin), closesAt);
    expect(dto).toMatchObject({ status: 'Closed', registrationOpen: false, registrationState: 'Closed' });
    expect((await Drive.findById(drive._id)).status).toBe('Closed');
    expect(await autoCloses(drive._id)).toBe(1);
  });

  it('an Open drive past its close time reads as Closed even before it is swept', () => {
    const plain = { status: 'Open', dates: windowDates };
    expect(registrationStatus(plain, closesAt)).toEqual({ registrationOpen: false, registrationState: 'Closed' });
  });

  it.each(['Draft', 'Closed', 'InProgress', 'Completed'])('a %s drive is not open and its state is its status', (status) => {
    const plain = { status, dates: windowDates };
    expect(registrationStatus(plain, at(opensAt.getTime() + HOUR))).toEqual({
      registrationOpen: false,
      registrationState: status,
    });
  });

  it('through the routes, relative to the real clock', async () => {
    const now = Date.now();
    const notYet = await createPublished({
      dates: {
        registrationOpensAt: new Date(now + 10 * MINUTE),
        registrationClosesAt: new Date(now + 2 * DAY),
        driveDate: new Date(now + 5 * DAY),
      },
    });
    const open = await createPublished();
    const draft = await createDrive();

    expect((await getOne(student, notYet._id)).body.data.drive).toMatchObject({
      registrationOpen: false,
      registrationState: 'NotOpenYet',
    });
    expect((await getOne(student, open._id)).body.data.drive).toMatchObject({
      registrationOpen: true,
      registrationState: 'Open',
    });
    expect((await getOne(admin, draft._id)).body.data.drive).toMatchObject({
      registrationOpen: false,
      registrationState: 'Draft',
    });
  });
});

describe('fail closed when the caller context is missing', () => {
  it('a viewer that was not awaited sees no drive and no target', async () => {
    const drive = (await createPublished()).toObject();
    const pending = driveAccess.loadDriveViewer(asActor(admin));

    expect(driveAccess.driveFilterFor(pending)).toBeNull();
    expect(driveAccess.canViewDrive(pending, drive)).toBe(false);
    expect(driveAccess.visibleTargets(pending, drive)).toEqual([]);
    await pending;
  });

  it('no viewer, or an unknown role, sees nothing', async () => {
    const drive = (await createPublished()).toObject();
    for (const viewer of [null, undefined, {}, { user: { id: String(oid()), role: 'training' } }]) {
      expect(driveAccess.driveFilterFor(viewer)).toBeNull();
      expect(driveAccess.canViewDrive(viewer, drive)).toBe(false);
      expect(driveAccess.visibleTargets(viewer, drive)).toEqual([]);
    }
  });
});
