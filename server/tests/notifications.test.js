const fs = require('fs');
const path = require('path');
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
const Application = require('../src/models/Application');
const Notification = require('../src/models/Notification');
const AuditLog = require('../src/models/AuditLog');
const logger = require('../src/utils/logger');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, setPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const notificationService = require('../src/services/notificationService');
const lifecycle = require('../src/services/driveLifecycleService');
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
  buildApplication,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const IST = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const ist = (date) => `${IST.format(date)} IST`;

const listMine = (actor, query = {}) => request(app).get('/api/notifications').query(query).set(authHeader(actor));
const unreadCount = (actor) => request(app).get('/api/notifications/unread-count').set(authHeader(actor));
const markRead = (actor, id) => request(app).post(`/api/notifications/${id}/read`).set(authHeader(actor));
const markAllRead = (actor) => request(app).post('/api/notifications/read-all').set(authHeader(actor));
const act = (actor, id, action, body = {}) =>
  request(app).post(`/api/drives/${id}/${action}`).set(authHeader(actor)).send(body);
const applyTo = (actor, id) => request(app).post(`/api/drives/${id}/apply`).set(authHeader(actor));
const review = (actor, id, body) => request(app).post(`/api/applications/${id}/review`).set(authHeader(actor)).send(body);
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();
const recipientsOf = async (filter) =>
  (await Notification.find(filter).lean()).map((notification) => String(notification.userId)).sort();
const ids = (...users) => users.map((user) => String(user._id)).sort();
const setSetting = (key, value) => setPolicy({ key, value, actor: { id: admin._id }, reason: 'Test setting' });
const asActor = (user) => ({
  id: String(user._id),
  role: user.role,
  name: user.name,
  email: user.email,
  departmentId: user.departmentId ? String(user.departmentId) : null,
  categoryId: user.categoryId ? String(user.categoryId) : null,
});

let admin;
let dept;
let otherDept;
let cat;
let otherCat;
let programme;
let otherProgramme;
let session;
let company;

const storedTarget = (prog, overrides = {}) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

// Registration opened an hour ago and closes in two days, relative to the real clock used by the routes.
const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      roleTitle: 'Engineer',
      dates: currentDates(),
      targets: [storedTarget(programme)],
      ...overrides,
    })
  );

const createOpenDrive = (overrides = {}) =>
  createDrive({ status: 'Open', criteriaLocked: true, publishedAt: new Date(), ...overrides });

const createStudent = async (profileOverrides = {}, prog = programme) => {
  const user = await createUser({ role: 'student', departmentId: prog.departmentId, categoryId: prog.categoryId });
  await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      ...profileOverrides,
    })
  );
  return user;
};

const insertRaw = (docs) =>
  Notification.collection.insertMany(
    docs.map(({ user, createdAt, read = false, type = 'drive_new', message = 'A message' }) => ({
      userId: user._id,
      type,
      message,
      read,
      createdAt,
      updatedAt: createdAt,
    }))
  );

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Company.init(),
    Drive.init(),
    StudentProfile.init(),
    Application.init(),
    Notification.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [dept, otherDept] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [cat, otherCat] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [programme, otherProgramme] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: dept._id, categoryId: cat._id, durationSemesters: 4 })),
    Programme.create(buildProgramme({ departmentId: dept._id, categoryId: cat._id, durationSemesters: 4 })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('notify (D125)', () => {
  it('creates one document per unique valid user id', async () => {
    const [a, b] = await Promise.all([createUser(), createUser()]);
    const driveId = oid();

    const created = await notificationService.notify(
      [a._id, String(a._id), String(a._id).toUpperCase(), 'not-an-id', null, undefined, b._id],
      { type: 'drive_new', message: '  New drive  ', data: { driveId } }
    );
    expect(created).toBe(2);

    const stored = await Notification.find().lean();
    expect(stored.map((n) => String(n.userId)).sort()).toEqual(ids(a, b));
    for (const notification of stored) {
      expect(notification).toMatchObject({ type: 'drive_new', message: 'New drive', read: false });
      expect(notification.data).toEqual({ driveId: String(driveId) });
    }
  });

  it('an empty or all-invalid list creates nothing and returns 0', async () => {
    expect(await notificationService.notify([], { type: 'drive_new', message: 'Hello' })).toBe(0);
    expect(await notificationService.notify(['bad', 42], { type: 'drive_new', message: 'Hello' })).toBe(0);
    expect(await Notification.countDocuments()).toBe(0);
  });

  it('an unknown type, a bad message or bad data creates nothing and returns 0', async () => {
    const errorSpy = jest.spyOn(logger, 'error');
    const user = await createUser();
    const cases = [
      { type: 'party_time', message: 'Hello' },
      { type: 'drive_new', message: '   ' },
      { type: 'drive_new', message: 'x'.repeat(301) },
      { type: 'drive_new', message: 'Hello', data: ['not', 'an', 'object'] },
      { type: 'drive_new', message: 'Hello', data: new Date() },
    ];
    for (const options of cases) {
      expect(await notificationService.notify([user._id], options)).toBe(0);
    }
    expect(await Notification.countDocuments()).toBe(0);
    expect(errorSpy).toHaveBeenCalledTimes(cases.length);
  });

  it('accepts a message of exactly 300 characters', async () => {
    const user = await createUser();
    expect(await notificationService.notify([user._id], { type: 'result', message: 'x'.repeat(300) })).toBe(1);
  });

  it('a failing insert returns 0 and logs only the error name', async () => {
    const user = await createUser();
    const failure = new Error(`insert failed for ${user.email}`);
    failure.name = 'MongoBulkWriteError';
    jest.spyOn(Notification, 'insertMany').mockRejectedValue(failure);
    const errorSpy = jest.spyOn(logger, 'error');

    const created = await notificationService.notify([user._id], { type: 'drive_new', message: 'Hello' });
    expect(created).toBe(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = errorSpy.mock.calls[0];
    expect(logged).toContain('MongoBulkWriteError');
    expect(JSON.stringify(logged)).not.toContain(user.email);
    expect(logged.some((arg) => arg instanceof Error)).toBe(false);
  });
});

describe('poRecipientsFor (D26)', () => {
  it('returns the active POs of the department and, when the PO has a category, the same category', async () => {
    const [deptPo, deptCatPo, otherCatPo, otherDeptPo, inactivePo] = await Promise.all([
      createUser({ role: 'po', departmentId: dept._id }),
      createUser({ role: 'po', departmentId: dept._id, categoryId: cat._id }),
      createUser({ role: 'po', departmentId: dept._id, categoryId: otherCat._id }),
      createUser({ role: 'po', departmentId: otherDept._id }),
      createUser({ role: 'po', departmentId: dept._id, active: false }),
      createUser({ role: 'coordinator', departmentId: dept._id }),
    ]);
    const findSpy = jest.spyOn(User, 'find');

    const recipients = await notificationService.poRecipientsFor({ departmentId: dept._id, categoryId: cat._id });
    expect(recipients.sort()).toEqual(ids(deptPo, deptCatPo));
    expect(recipients).not.toContain(String(otherCatPo._id));
    expect(recipients).not.toContain(String(otherDeptPo._id));
    expect(recipients).not.toContain(String(inactivePo._id));
    expect(findSpy).toHaveBeenCalledTimes(1);
  });

  it('a snapshot without a department gives nobody', async () => {
    await createUser({ role: 'po', departmentId: dept._id });
    expect(await notificationService.poRecipientsFor({})).toEqual([]);
  });
});

describe('GET /api/notifications (NOT-1, NOT-4)', () => {
  it("lists only the caller's notifications, newest first, with meta and the public fields", async () => {
    const [me, other] = await Promise.all([createUser(), createUser({ role: 'po' })]);
    await insertRaw([
      { user: me, createdAt: new Date('2026-11-01T05:00:00Z'), message: 'Oldest' },
      { user: me, createdAt: new Date('2026-11-10T05:00:00Z'), message: 'Newest', read: true },
      { user: me, createdAt: new Date('2026-11-05T05:00:00Z'), message: 'Middle' },
      { user: other, createdAt: new Date('2026-11-12T05:00:00Z'), message: 'Not mine' },
    ]);

    const res = await listMine(me);
    expect(res.status).toBe(200);
    expect(res.body.data.map((n) => n.message)).toEqual(['Newest', 'Middle', 'Oldest']);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });
    expect(Object.keys(res.body.data[0]).sort()).toEqual(['createdAt', 'data', 'id', 'message', 'read', 'type']);
    expect(res.body.data[0]).toMatchObject({ type: 'drive_new', read: true, createdAt: '2026-11-10T05:00:00.000Z' });
  });

  it('filters by unread and paginates', async () => {
    const me = await createUser();
    await insertRaw([
      { user: me, createdAt: new Date('2026-11-01T05:00:00Z'), message: 'Read one', read: true },
      { user: me, createdAt: new Date('2026-11-02T05:00:00Z'), message: 'Unread one' },
      { user: me, createdAt: new Date('2026-11-03T05:00:00Z'), message: 'Unread two' },
    ]);

    const unread = await listMine(me, { unread: 'true' });
    expect(unread.body.data.map((n) => n.message)).toEqual(['Unread two', 'Unread one']);
    expect(unread.body.meta.total).toBe(2);

    const read = await listMine(me, { unread: 'false' });
    expect(read.body.data.map((n) => n.message)).toEqual(['Read one']);

    const page = await listMine(me, { page: 2, limit: 1 });
    expect(page.body.data.map((n) => n.message)).toEqual(['Unread one']);
    expect(page.body.meta).toEqual({ page: 2, limit: 1, total: 3 });
  });

  it('an empty list and a bad query', async () => {
    const me = await createUser();
    const res = await listMine(me);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
    expect((await listMine(me, { unread: 'yes' })).status).toBe(400);
    expect((await listMine(me, { limit: 101 })).status).toBe(400);
  });

  it.each(['admin', 'po', 'coordinator', 'volunteer', 'student', 'training'])('a %s can read their own', async (role) => {
    const user = await createUser({ role });
    await notificationService.notify([user._id], { type: 'assignment', message: 'Hello' });
    const res = await listMine(user);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });
});

describe('unread count and marking as read', () => {
  it('GET /unread-count counts only the caller\'s unread notifications', async () => {
    const [me, other] = await Promise.all([createUser(), createUser()]);
    await insertRaw([
      { user: me, createdAt: new Date('2026-11-01T05:00:00Z') },
      { user: me, createdAt: new Date('2026-11-02T05:00:00Z') },
      { user: me, createdAt: new Date('2026-11-03T05:00:00Z'), read: true },
      { user: other, createdAt: new Date('2026-11-04T05:00:00Z') },
    ]);
    const res = await unreadCount(me);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ count: 2 });
  });

  it('marks the caller\'s notification as read and is idempotent', async () => {
    const me = await createUser();
    await notificationService.notify([me._id], { type: 'result', message: 'Hello' });
    const [stored] = await notificationsOf(me);

    const first = await markRead(me, stored._id);
    expect(first.status).toBe(200);
    expect(first.body.data.notification).toMatchObject({ id: String(stored._id), read: true });

    const second = await markRead(me, stored._id);
    expect(second.status).toBe(200);
    expect(second.body.data.notification.read).toBe(true);
    expect((await unreadCount(me)).body.data.count).toBe(0);
  });

  it("another user's notification gives 404 and stays unread; unknown and bad ids give 404 and 400", async () => {
    const [me, other] = await Promise.all([createUser(), createUser()]);
    await notificationService.notify([other._id], { type: 'result', message: 'Private' });
    const [theirs] = await notificationsOf(other);

    const res = await markRead(me, theirs._id);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect((await Notification.findById(theirs._id).lean()).read).toBe(false);

    expect((await markRead(me, oid())).status).toBe(404);
    expect((await markRead(me, 'not-an-id')).status).toBe(400);
  });

  it("read-all updates only the caller's unread notifications", async () => {
    const [me, other] = await Promise.all([createUser(), createUser()]);
    await insertRaw([
      { user: me, createdAt: new Date('2026-11-01T05:00:00Z') },
      { user: me, createdAt: new Date('2026-11-02T05:00:00Z') },
      { user: me, createdAt: new Date('2026-11-03T05:00:00Z'), read: true },
      { user: other, createdAt: new Date('2026-11-04T05:00:00Z') },
    ]);

    const res = await markAllRead(me);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ updated: 2 });
    expect(await Notification.countDocuments({ userId: me._id, read: false })).toBe(0);
    expect(await Notification.countDocuments({ userId: other._id, read: false })).toBe(1);

    expect((await markAllRead(me)).body.data).toEqual({ updated: 0 });
  });

  it('no token gives 401 on every route', async () => {
    const id = oid();
    expect((await request(app).get('/api/notifications')).status).toBe(401);
    expect((await request(app).get('/api/notifications/unread-count')).status).toBe(401);
    expect((await request(app).post('/api/notifications/read-all')).status).toBe(401);
    expect((await request(app).post(`/api/notifications/${id}/read`)).status).toBe(401);
  });
});

describe('publish notifies the eligible pool (D126, roadmap Day 9 item 3)', () => {
  it('notifies Eligible and RequiresReview students of the target, not NotEligible ones or other programmes', async () => {
    const [eligible, held, weak, otherProg, otherBatch] = await Promise.all([
      createStudent(),
      createStudent({ verified: false }),
      createStudent({ cgpa: 6 }),
      createStudent({}, otherProgramme),
      createStudent({ batch: 2028 }),
    ]);
    const drive = await createDrive();

    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(200);

    expect(await recipientsOf({ type: 'drive_new' })).toEqual(ids(eligible, held));
    for (const user of [weak, otherProg, otherBatch]) expect(await notificationsOf(user)).toHaveLength(0);

    const [notification] = await notificationsOf(eligible);
    expect(notification.message).toBe(
      `New drive: Infosys, Engineer. Register by ${ist(drive.dates.registrationClosesAt)}`
    );
    expect(notification.data).toEqual({ driveId: String(drive._id) });
  });

  it('formats the close time in IST (explicit time)', async () => {
    const student = await createStudent();
    const now = new Date('2026-11-20T00:00:00Z');
    const drive = await createDrive({
      dates: {
        registrationOpensAt: new Date('2026-11-19T00:00:00Z'),
        registrationClosesAt: new Date('2026-11-22T11:30:00Z'),
        driveDate: new Date('2026-11-25T04:30:00Z'),
      },
    });

    await lifecycle.publish(drive._id, asActor(admin), now);
    const [notification] = await notificationsOf(student);
    expect(notification.message).toBe('New drive: Infosys, Engineer. Register by 22 Nov 2026, 5:00 pm IST');
  });

  it('publish still returns 200 and is audited when the notification fails', async () => {
    await createStudent();
    jest.spyOn(notificationService, 'notifyEligiblePool').mockRejectedValue(new Error('boom'));
    const errorSpy = jest.spyOn(logger, 'error');
    const drive = await createDrive();

    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(200);
    expect(res.body.data.drive.status).toBe('Open');
    expect((await Drive.findById(drive._id)).status).toBe('Open');
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.DRIVE_PUBLISHED, entityId: drive._id })).toBe(1);
    expect(await Notification.countDocuments()).toBe(0);
    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), 'Error');
  });

  it('a failing insert does not fail the publish', async () => {
    await createStudent();
    jest.spyOn(Notification, 'insertMany').mockRejectedValue(new Error('down'));
    const drive = await createDrive();

    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(200);
    expect((await Drive.findById(drive._id)).status).toBe('Open');
  });
});

describe('unlock and reopen notify the applicants only (D126)', () => {
  const seedApplicants = async (drive) => {
    const [first, second, bystander] = await Promise.all([createStudent(), createStudent(), createStudent()]);
    await Promise.all(
      [first, second].map((user) => Application.create(buildApplication({ studentId: user._id, driveId: drive._id })))
    );
    const otherDrive = await createOpenDrive();
    await Application.create(buildApplication({ studentId: bystander._id, driveId: otherDrive._id }));
    return { first, second, bystander };
  };

  it('unlocking criteria notifies the students with an application on the drive', async () => {
    const drive = await createOpenDrive();
    const { first, second, bystander } = await seedApplicants(drive);

    const res = await act(admin, drive._id, 'unlock-criteria', { reason: 'Company changed the CGPA cut-off' });
    expect(res.status).toBe(200);

    expect(await recipientsOf({ type: 'criteria_unlocked' })).toEqual(ids(first, second));
    expect(await notificationsOf(bystander)).toHaveLength(0);
    const [notification] = await notificationsOf(first);
    expect(notification.message).toBe('Criteria were unlocked for Infosys');
    expect(notification.data).toEqual({ driveId: String(drive._id) });
  });

  it('reopening registration notifies the same students with registration_closing', async () => {
    await setSetting('registrationReopen', 'poOnly');
    const drive = await createOpenDrive({ status: 'Closed' });
    const { first, second, bystander } = await seedApplicants(drive);
    const closesAt = new Date(Date.now() + DAY);

    const res = await act(admin, drive._id, 'reopen', {
      reason: 'Company asked for more time',
      registrationClosesAt: closesAt.toISOString(),
    });
    expect(res.status).toBe(200);

    expect(await recipientsOf({ type: 'registration_closing' })).toEqual(ids(first, second));
    expect(await notificationsOf(bystander)).toHaveLength(0);
    const [notification] = await notificationsOf(second);
    expect(notification.message).toBe(`Registration was reopened for Infosys until ${ist(closesAt)}`);
  });

  it('a drive without applicants notifies nobody', async () => {
    await createStudent();
    const drive = await createOpenDrive();
    expect((await act(admin, drive._id, 'unlock-criteria', { reason: 'Company changed the cut-off' })).status).toBe(200);
    expect(await Notification.countDocuments()).toBe(0);
  });
});

describe('apply and review notifications (B.1, D126)', () => {
  it('an eligible apply notifies only the student', async () => {
    const student = await createStudent();
    await createUser({ role: 'po', departmentId: dept._id });
    const drive = await createOpenDrive();

    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(201);
    const applicationId = res.body.data.application.id;

    const all = await Notification.find().lean();
    expect(all).toHaveLength(1);
    expect(String(all[0].userId)).toBe(String(student._id));
    expect(all[0]).toMatchObject({
      type: 'application_received',
      message: 'Your application to Infosys was received',
      data: { driveId: String(drive._id), applicationId },
    });
  });

  it('a held apply notifies the student and the POs in scope only', async () => {
    const student = await createStudent({ verified: false });
    const [deptPo, deptCatPo, otherCatPo, otherDeptPo] = await Promise.all([
      createUser({ role: 'po', departmentId: dept._id }),
      createUser({ role: 'po', departmentId: dept._id, categoryId: cat._id }),
      createUser({ role: 'po', departmentId: dept._id, categoryId: otherCat._id }),
      createUser({ role: 'po', departmentId: otherDept._id }),
    ]);
    const drive = await createOpenDrive();

    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(201);
    const applicationId = res.body.data.application.id;

    const [own] = await notificationsOf(student);
    expect(own).toMatchObject({
      type: 'application_received',
      message: 'Your application to Infosys is held for review',
      data: { driveId: String(drive._id), applicationId },
    });

    expect(await recipientsOf({ type: 'review_pending' })).toEqual(ids(deptPo, deptCatPo));
    for (const po of [otherCatPo, otherDeptPo]) expect(await notificationsOf(po)).toHaveLength(0);
    const [pending] = await notificationsOf(deptPo);
    expect(pending.message).toBe(`Review needed: ${student.name} applied to Infosys`);
    expect(pending.data).toEqual({ applicationId });
  });

  it('a failing notification does not change the apply response', async () => {
    const student = await createStudent();
    jest.spyOn(notificationService, 'notifyApplicationReceived').mockRejectedValue(new Error('boom'));
    const drive = await createOpenDrive();

    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(201);
    expect(res.body.data.application.status).toBe('Applied');
    expect(await Notification.countDocuments()).toBe(0);
  });

  it.each([
    ['approve', 'Your application to Infosys was approved on review'],
    ['reject', 'Your application to Infosys was rejected on review: Marksheet does not match'],
  ])('a review %s notifies the student with type result', async (decision, message) => {
    const student = await createStudent({ verified: false });
    const po = await createUser({ role: 'po', departmentId: dept._id });
    const drive = await createOpenDrive();
    const applied = await applyTo(student, drive._id);
    const applicationId = applied.body.data.application.id;

    const res = await review(po, applicationId, { decision, reason: 'Marksheet does not match' });
    expect(res.status).toBe(200);

    const results = await notificationsOf(student, { type: 'result' });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ message, data: { driveId: String(drive._id), applicationId } });
    expect(await notificationsOf(po, { type: 'result' })).toHaveLength(0);
  });
});

describe('only the notification service uses the Notification model (D125)', () => {
  const sourceFiles = (dir) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return entry.name.endsWith('.js') ? [full] : [];
      });

  it('no other service or controller imports it', () => {
    const root = path.join(__dirname, '..', 'src');
    const files = [...sourceFiles(path.join(root, 'services')), ...sourceFiles(path.join(root, 'controllers'))];
    const importers = files.filter((file) => {
      const text = fs.readFileSync(file, 'utf8');
      return /models\/Notification\b/.test(text) || /\bNotification\b/.test(text);
    });
    expect(importers.map((file) => path.basename(file))).toEqual(['notificationService.js']);
  });
});
