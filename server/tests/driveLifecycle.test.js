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
const AuditLog = require('../src/models/AuditLog');
const { DRIVE_STATUSES } = require('../src/models/enums');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { DRIVE_TRANSITIONS, assertTransition } = require('../src/utils/transitions');
const { parseDateTimeToUtc } = require('../src/utils/dates');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, setPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { SYSTEM_EMAIL, getSystemUserId } = require('../src/services/systemUser');
const lifecycle = require('../src/services/driveLifecycleService');
const { PASSWORD, createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LOCKED_MESSAGE = 'Criteria are locked. The owner must unlock them with a reason.';

const act = (actor, id, action, body = {}) =>
  request(app).post(`/api/drives/${id}/${action}`).set(authHeader(actor)).send(body);
const patch = (actor, id, body) => request(app).patch(`/api/drives/${id}`).set(authHeader(actor)).send(body);
const audits = (action, entityId) => AuditLog.find({ action, entityId }).sort({ at: 1 }).lean();
const detailPaths = (res) => (res.body.details || []).map((d) => d.path);
const setSetting = (key, value) => setPolicy({ key, value, actor: { id: admin._id }, reason: 'Test setting' });
const asActor = (user) => ({
  id: String(user._id),
  role: user.role,
  departmentId: user.departmentId ? String(user.departmentId) : null,
  categoryId: user.categoryId ? String(user.categoryId) : null,
});

let admin;
let poA;
let poB;
let deptA;
let deptB;
let progA1;
let session;
let company;

const storedTarget = (programme, overrides = {}) => ({
  departmentId: programme.departmentId,
  programmeId: programme._id,
  categoryId: programme.categoryId,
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
      dates: currentDates(),
      targets: [storedTarget(progA1)],
      ...overrides,
    })
  );

const createDeptDrive = (overrides = {}) =>
  createDrive({ level: 'department', ownerDepartmentId: deptA._id, ...overrides });

const createPublished = (overrides = {}) =>
  createDrive({ status: 'Open', criteriaLocked: true, publishedAt: new Date(), ...overrides });

beforeAll(async () => {
  await Promise.all([User.init(), Department.init(), Category.init(), Programme.init(), Session.init(), Drive.init()]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  const tech = await Category.create(buildCategory());
  progA1 = await Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: tech._id }));
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));

  admin = await createUser({ role: 'admin' });
  poA = await createUser({ role: 'po', departmentId: deptA._id });
  poB = await createUser({ role: 'po', departmentId: deptB._id });
});

describe('DRIVE_TRANSITIONS', () => {
  it('matches docs/state_sequence.md', () => {
    expect(DRIVE_TRANSITIONS).toEqual({
      Draft: ['Open'],
      Open: ['Closed'],
      Closed: ['InProgress', 'Open'],
      InProgress: ['Completed'],
      Completed: [],
    });
  });

  it('every key and value is a member of DRIVE_STATUSES, and every status is a key', () => {
    for (const [from, targets] of Object.entries(DRIVE_TRANSITIONS)) {
      expect(DRIVE_STATUSES).toContain(from);
      for (const to of targets) expect(DRIVE_STATUSES).toContain(to);
    }
    expect(Object.keys(DRIVE_TRANSITIONS).sort()).toEqual([...DRIVE_STATUSES].sort());
  });

  it('every pair outside the map throws 409 and every pair in it passes', () => {
    for (const from of DRIVE_STATUSES) {
      for (const to of DRIVE_STATUSES) {
        if (DRIVE_TRANSITIONS[from].includes(to)) {
          expect(() => assertTransition(DRIVE_TRANSITIONS, from, to, 'drive')).not.toThrow();
        } else {
          expect(() => assertTransition(DRIVE_TRANSITIONS, from, to, 'drive')).toThrow(
            expect.objectContaining({ statusCode: 409, message: `A drive cannot move from ${from} to ${to}` })
          );
        }
      }
    }
  });

  it('an unknown status is rejected', () => {
    expect(() => assertTransition(DRIVE_TRANSITIONS, 'toString', 'Open', 'drive')).toThrow(
      expect.objectContaining({ statusCode: 409 })
    );
  });
});

describe('authentication and roles', () => {
  const routes = [
    ['publish', {}],
    ['close', {}],
    ['reopen', { reason: 'Company asked for more time', registrationClosesAt: '2099-01-10T17:00:00+05:30' }],
    ['unlock-criteria', { reason: 'Company changed the CGPA cut-off' }],
    ['lock-criteria', {}],
    ['complete', {}],
  ];

  it('every lifecycle route returns 401 without a token', async () => {
    for (const [action, body] of routes) {
      const res = await request(app).post(`/api/drives/${oid()}/${action}`).send(body);
      expect(res.status).toBe(401);
    }
  });

  it.each(['coordinator', 'volunteer', 'student', 'training'])('a %s gets 403 on every lifecycle route', async (role) => {
    await setSetting('registrationReopen', 'poOnly');
    const caller = await createUser({ role, departmentId: deptA._id });
    const drive = await createDeptDrive();

    for (const [action, body] of routes) {
      const res = await act(caller, drive._id, action, body);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    expect((await Drive.findById(drive._id)).status).toBe('Draft');
    expect(await AuditLog.countDocuments({ entityId: drive._id })).toBe(0);
  });

  it('a bad id gives 400, an unknown drive 404 and an unknown body field 400', async () => {
    expect((await act(admin, 'not-an-id', 'publish')).status).toBe(400);
    expect((await act(admin, oid(), 'publish')).status).toBe(404);

    const drive = await createDrive();
    const res = await act(admin, drive._id, 'publish', { status: 'Open' });
    expect(res.status).toBe(400);
    expect((await Drive.findById(drive._id)).status).toBe('Draft');
  });
});

describe('moveDrive', () => {
  it('returns the updated drive when the filter matches', async () => {
    const drive = await createDrive();
    const moved = await lifecycle.moveDrive({ _id: drive._id, status: 'Draft' }, { status: 'Open' });
    expect(moved.status).toBe('Open');
  });

  it('tells a missing drive (404) from a changed status (409)', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await expect(lifecycle.moveDrive({ _id: oid(), status: 'Draft' }, { status: 'Open' })).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(lifecycle.moveDrive({ _id: drive._id, status: 'Draft' }, { status: 'Open' })).rejects.toMatchObject({
      statusCode: 409,
    });
  });
});

describe('POST /api/drives/:id/publish', () => {
  it('a drive without targets gives 400 (T-D1)', async () => {
    const drive = await createDrive({ targets: [] });
    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['targets']);
    expect((await Drive.findById(drive._id)).status).toBe('Draft');
  });

  it('a close time in the past gives 400', async () => {
    const now = Date.now();
    const drive = await createDrive({
      dates: {
        registrationOpensAt: new Date(now - 3 * DAY),
        registrationClosesAt: new Date(now - DAY),
        driveDate: new Date(now + DAY),
      },
    });
    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['dates.registrationClosesAt']);
  });

  it('an open time not before the close time gives 400', async () => {
    const dates = currentDates();
    const drive = await createDrive({ dates: { ...dates, registrationOpensAt: dates.registrationClosesAt } });
    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['dates.registrationOpensAt']);
  });

  it('publishes: Open, criteria locked, publishedAt set, DRIVE_PUBLISHED written', async () => {
    const drive = await createDrive();
    const res = await act(admin, drive._id, 'publish');

    expect(res.status).toBe(200);
    expect(res.body.data.drive).toMatchObject({
      id: String(drive._id),
      status: 'Open',
      criteriaLocked: true,
      company: { id: String(company._id), name: 'Infosys' },
    });
    expect(res.body.data.drive.publishedAt).not.toBeNull();
    expect(res.body.data.drive.targets[0].targetIndex).toBe(0);

    const [entry] = await audits(AUDIT_ACTIONS.DRIVE_PUBLISHED, drive._id);
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(String(entry.driveId)).toBe(String(drive._id));
    expect(entry.before).toMatchObject({ status: 'Draft', criteriaLocked: false });
    expect(entry.after).toMatchObject({ status: 'Open', criteriaLocked: true });
  });

  it('publishedAt is the given time', async () => {
    const drive = await createDrive();
    const now = new Date(Date.now() + HOUR);
    const dto = await lifecycle.publish(drive._id, asActor(admin), now);
    expect(dto.publishedAt.toISOString()).toBe(now.toISOString());
  });

  it('with criteriaLockAfterPublish false the drive is published unlocked', async () => {
    await setSetting('criteriaLockAfterPublish', false);
    const drive = await createDrive();
    const res = await act(admin, drive._id, 'publish');
    expect(res.status).toBe(200);
    expect(res.body.data.drive).toMatchObject({ status: 'Open', criteriaLocked: false });
  });

  it('publishing twice gives 409 and writes one audit entry', async () => {
    const drive = await createDrive();
    expect((await act(admin, drive._id, 'publish')).status).toBe(200);
    const again = await act(admin, drive._id, 'publish');
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('A drive cannot move from Open to Open');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PUBLISHED, drive._id)).toHaveLength(1);
  });

  it('publishing a Closed drive gives 409', async () => {
    const drive = await createDrive({ status: 'Closed' });
    expect((await act(admin, drive._id, 'publish')).status).toBe(409);
  });

  it('a PO publishing a university drive gets 403', async () => {
    const drive = await createDrive();
    expect((await act(poA, drive._id, 'publish')).status).toBe(403);
    expect((await Drive.findById(drive._id)).status).toBe('Draft');
  });

  it('a PO of another department publishing a department drive gets 403', async () => {
    const drive = await createDeptDrive();
    expect((await act(poB, drive._id, 'publish')).status).toBe(403);
  });

  it('the owner PO publishes their department drive and an admin publishes any drive', async () => {
    const own = await createDeptDrive();
    const other = await createDeptDrive();
    const university = await createDrive();

    expect((await act(poA, own._id, 'publish')).status).toBe(200);
    expect((await act(admin, other._id, 'publish')).status).toBe(200);
    expect((await act(admin, university._id, 'publish')).status).toBe(200);
  });

  it('gives 409 when the targets are removed while publishing', async () => {
    const drive = await createDrive();
    const original = Drive.findOneAndUpdate.bind(Drive);
    const spy = jest.spyOn(Drive, 'findOneAndUpdate').mockImplementationOnce((...args) => {
      const query = original(...args);
      return {
        lean: async () => {
          await Drive.collection.updateOne({ _id: drive._id }, { $set: { targets: [] } });
          return query.lean();
        },
      };
    });
    try {
      expect((await act(admin, drive._id, 'publish')).status).toBe(409);
    } finally {
      spy.mockRestore();
    }
    expect((await Drive.findById(drive._id)).status).toBe('Draft');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PUBLISHED, drive._id)).toHaveLength(0);
  });
});

describe('POST /api/drives/:id/close', () => {
  it('the owner PO closes an Open drive and REGISTRATION_CLOSED is written', async () => {
    const drive = await createPublished({ level: 'department', ownerDepartmentId: deptA._id });
    const res = await act(poA, drive._id, 'close');

    expect(res.status).toBe(200);
    expect(res.body.data.drive.status).toBe('Closed');
    const [entry] = await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED, drive._id);
    expect(String(entry.actorId)).toBe(String(poA._id));
    expect(entry.before).toEqual({ status: 'Open' });
    expect(entry.after).toEqual({ status: 'Closed' });
  });

  it('a PO of another department gets 403', async () => {
    const drive = await createPublished({ level: 'department', ownerDepartmentId: deptA._id });
    expect((await act(poB, drive._id, 'close')).status).toBe(403);
  });

  it('a Draft can never be closed or completed (409)', async () => {
    const drive = await createDrive();
    for (const action of ['close', 'complete']) {
      const res = await act(admin, drive._id, action);
      expect(res.status).toBe(409);
    }
    expect((await Drive.findById(drive._id)).status).toBe('Draft');
  });
});

describe('closing at the deadline (D85, roadmap items 3 and 4)', () => {
  const now = new Date('2026-11-20T11:30:00.000Z');
  const pastDates = {
    registrationOpensAt: new Date('2026-11-18T04:30:00.000Z'),
    registrationClosesAt: new Date('2026-11-20T11:00:00.000Z'),
    driveDate: new Date('2026-11-25T04:30:00.000Z'),
  };
  const futureDates = { ...pastDates, registrationClosesAt: new Date('2026-11-21T11:30:00.000Z') };

  it('closeExpiredDrives closes only Open drives whose deadline passed, audited by the system user', async () => {
    const expired = await createPublished({ dates: pastDates });
    const future = await createPublished({ dates: futureDates });
    const draft = await createDrive({ dates: pastDates });
    const closed = await createPublished({ status: 'Closed', dates: pastDates });

    expect(await lifecycle.closeExpiredDrives(now)).toBe(1);

    expect((await Drive.findById(expired._id)).status).toBe('Closed');
    expect((await Drive.findById(future._id)).status).toBe('Open');
    expect((await Drive.findById(draft._id)).status).toBe('Draft');
    expect((await Drive.findById(closed._id)).status).toBe('Closed');

    const [entry] = await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, expired._id);
    expect(entry.reason).toBe('Registration deadline passed');
    expect(entry.before).toEqual({ status: 'Open' });
    expect(entry.after).toEqual({ status: 'Closed' });
    const actor = await User.findById(entry.actorId).lean();
    expect(actor).toMatchObject({ email: SYSTEM_EMAIL, role: 'admin', active: false });

    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO })).toBe(1);
    expect(await lifecycle.closeExpiredDrives(now)).toBe(0);
  });

  it('fires at the exact second: 17:00 IST stays Open at 11:29:59.999Z and closes at 11:30:00.000Z', async () => {
    const deadline = parseDateTimeToUtc('2026-11-20T17:00:00+05:30');
    const drive = await createPublished({ dates: { ...pastDates, registrationClosesAt: deadline } });

    const before = await lifecycle.closeIfExpired(drive._id, new Date('2026-11-20T11:29:59.999Z'));
    expect(before.status).toBe('Open');
    expect(await lifecycle.closeExpiredDrives(new Date('2026-11-20T11:29:59.999Z'))).toBe(0);

    const at = await lifecycle.closeIfExpired(drive._id, new Date('2026-11-20T11:30:00.000Z'));
    expect(at.status).toBe('Closed');
    expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, drive._id)).toHaveLength(1);
  });

  it('closeIfExpired returns the fresh drive, or null for an unknown id', async () => {
    const drive = await createPublished({ dates: futureDates });
    const fresh = await lifecycle.closeIfExpired(drive._id, now);
    expect(fresh).toMatchObject({ status: 'Open' });
    expect(fresh.constructor).toBe(Object);
    expect(await lifecycle.closeIfExpired(oid(), now)).toBeNull();
  });

  it('simultaneous callers close once and write exactly one audit entry', async () => {
    const drive = await createPublished({ dates: pastDates });

    const results = await Promise.all([
      lifecycle.closeIfExpired(drive._id, now),
      lifecycle.closeIfExpired(drive._id, now),
      lifecycle.closeExpiredDrives(now),
    ]);

    expect(results[0].status).toBe('Closed');
    expect(results[1].status).toBe('Closed');
    expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, drive._id)).toHaveLength(1);
  });

  it('a lifecycle request closes an expired Open drive first (lazy check, B.5)', async () => {
    await setSetting('registrationReopen', 'poOnly');
    const realNow = Date.now();
    const drive = await createPublished({
      level: 'department',
      ownerDepartmentId: deptA._id,
      dates: {
        registrationOpensAt: new Date(realNow - 3 * DAY),
        registrationClosesAt: new Date(realNow - DAY),
        driveDate: new Date(realNow + 5 * DAY),
      },
    });
    const closesAt = new Date(realNow + 2 * DAY).toISOString();

    const res = await act(poA, drive._id, 'reopen', { reason: 'Company asked for more time', registrationClosesAt: closesAt });

    expect(res.status).toBe(200);
    expect(res.body.data.drive.status).toBe('Open');
    expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, drive._id)).toHaveLength(1);
    expect(await audits(AUDIT_ACTIONS.REGISTRATION_REOPENED, drive._id)).toHaveLength(1);
  });
});

describe('POST /api/drives/:id/reopen', () => {
  const closedDates = {
    registrationOpensAt: new Date('2026-01-01T04:30:00.000Z'),
    registrationClosesAt: new Date('2026-01-03T11:30:00.000Z'),
    driveDate: new Date('2099-12-31T04:30:00.000Z'),
  };
  const body = (overrides = {}) => ({
    reason: 'Company asked for more time',
    registrationClosesAt: '2099-01-10T17:00:00+05:30',
    ...overrides,
  });
  const createClosed = (overrides = {}) =>
    createPublished({ status: 'Closed', dates: closedDates, level: 'department', ownerDepartmentId: deptA._id, ...overrides });

  it('with registrationReopen never gives 409 (roadmap item 5, T-D3)', async () => {
    const drive = await createClosed();
    const res = await act(poA, drive._id, 'reopen', body());
    expect(res.status).toBe(409);
    expect((await Drive.findById(drive._id)).status).toBe('Closed');
    expect(await audits(AUDIT_ACTIONS.REGISTRATION_REOPENED, drive._id)).toHaveLength(0);
  });

  describe('with registrationReopen poOnly', () => {
    beforeEach(() => setSetting('registrationReopen', 'poOnly'));

    it('the owner PO reopens with a reason and a future close time (T-D4)', async () => {
      const drive = await createClosed();
      const res = await act(poA, drive._id, 'reopen', body());

      expect(res.status).toBe(200);
      expect(res.body.data.drive.status).toBe('Open');
      expect(res.body.data.drive.dates.registrationClosesAt).toBe('2099-01-10T11:30:00.000Z');

      const [entry] = await audits(AUDIT_ACTIONS.REGISTRATION_REOPENED, drive._id);
      expect(String(entry.actorId)).toBe(String(poA._id));
      expect(entry.reason).toBe('Company asked for more time');
      expect(entry.before.status).toBe('Closed');
      expect(entry.before.dates.registrationClosesAt.toISOString()).toBe('2026-01-03T11:30:00.000Z');
      expect(entry.after.status).toBe('Open');
      expect(entry.after.dates.registrationClosesAt.toISOString()).toBe('2099-01-10T11:30:00.000Z');
    });

    it.each([
      ['no reason', { reason: undefined }, 'body.reason'],
      ['a reason under 5 characters', { reason: ' abc ' }, 'body.reason'],
      ['a reason over 500 characters', { reason: 'x'.repeat(501) }, 'body.reason'],
      ['no close time', { registrationClosesAt: undefined }, 'body.registrationClosesAt'],
      ['a date-only close time', { registrationClosesAt: '2099-01-10' }, 'body.registrationClosesAt'],
      ['a past close time', { registrationClosesAt: '2026-01-05T17:00:00+05:30' }, 'body.registrationClosesAt'],
      ['a close time after the drive date', { registrationClosesAt: '2100-01-10T17:00:00+05:30' }, 'body.registrationClosesAt'],
    ])('%s gives 400', async (_label, overrides, path) => {
      const drive = await createClosed();
      const res = await act(poA, drive._id, 'reopen', body(overrides));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain(path);
      expect((await Drive.findById(drive._id)).status).toBe('Closed');
    });

    it('an admin reopening a department drive gets 403 (D83)', async () => {
      const drive = await createClosed();
      expect((await act(admin, drive._id, 'reopen', body())).status).toBe(403);
    });

    it('a PO of another department gets 403', async () => {
      const drive = await createClosed();
      expect((await act(poB, drive._id, 'reopen', body())).status).toBe(403);
    });

    it('an admin reopens a university drive', async () => {
      const drive = await createClosed({ level: 'university', ownerDepartmentId: undefined });
      const res = await act(admin, drive._id, 'reopen', body());
      expect(res.status).toBe(200);
      expect(res.body.data.drive.status).toBe('Open');
    });

    it('a PO reopening a university drive gets 403', async () => {
      const drive = await createClosed({ level: 'university', ownerDepartmentId: undefined });
      expect((await act(poA, drive._id, 'reopen', body())).status).toBe(403);
    });

    it('reopening an Open drive gives 409', async () => {
      const drive = await createPublished({ level: 'department', ownerDepartmentId: deptA._id });
      const res = await act(poA, drive._id, 'reopen', body({ registrationClosesAt: new Date(Date.now() + 3 * DAY).toISOString() }));
      expect(res.status).toBe(409);
    });
  });
});

describe('criteria lock (T-D5, DRV-8)', () => {
  const reason = 'Company changed the CGPA cut-off';

  it('unlock needs a reason (400)', async () => {
    const drive = await createPublished();
    const res = await act(admin, drive._id, 'unlock-criteria', {});
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.reason');
    expect((await Drive.findById(drive._id)).criteriaLocked).toBe(true);
  });

  it('unlocks a published locked drive and writes CRITERIA_UNLOCKED with the reason', async () => {
    const drive = await createPublished({ level: 'department', ownerDepartmentId: deptA._id });
    const res = await act(poA, drive._id, 'unlock-criteria', { reason });

    expect(res.status).toBe(200);
    expect(res.body.data.drive).toMatchObject({ status: 'Open', criteriaLocked: false });
    const [entry] = await audits(AUDIT_ACTIONS.CRITERIA_UNLOCKED, drive._id);
    expect(String(entry.actorId)).toBe(String(poA._id));
    expect(entry.reason).toBe(reason);
    expect(entry.before).toEqual({ criteriaLocked: true });
    expect(entry.after).toEqual({ criteriaLocked: false });
  });

  it('unlocking an unlocked drive, a Draft or a Completed drive gives 409', async () => {
    const unlocked = await createPublished({ criteriaLocked: false });
    const draft = await createDrive();
    const completed = await createPublished({ status: 'Completed' });

    for (const drive of [unlocked, draft, completed]) {
      expect((await act(admin, drive._id, 'unlock-criteria', { reason })).status).toBe(409);
    }
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.CRITERIA_UNLOCKED })).toBe(0);
  });

  it('a PO of another department cannot unlock (403)', async () => {
    const drive = await createPublished({ level: 'department', ownerDepartmentId: deptA._id });
    expect((await act(poB, drive._id, 'unlock-criteria', { reason })).status).toBe(403);
  });

  it('after unlock a targets PATCH works, and lock-criteria locks again', async () => {
    const drive = await createPublished();
    const newTargets = (minCgpa) => ({ targets: [{ programmeId: String(progA1._id), yearOfPassing: 2027, minCgpa }] });

    const blocked = await patch(admin, drive._id, newTargets(8));
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toBe(LOCKED_MESSAGE);

    expect((await act(admin, drive._id, 'unlock-criteria', { reason })).status).toBe(200);
    const edited = await patch(admin, drive._id, newTargets(8));
    expect(edited.status).toBe(200);
    expect(edited.body.data.drive.targets[0].minCgpa).toBe(8);

    const locked = await act(admin, drive._id, 'lock-criteria');
    expect(locked.status).toBe(200);
    expect(locked.body.data.drive.criteriaLocked).toBe(true);
    const [entry] = await audits(AUDIT_ACTIONS.CRITERIA_LOCKED, drive._id);
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(entry.after).toEqual({ criteriaLocked: true });

    const again = await patch(admin, drive._id, newTargets(9));
    expect(again.status).toBe(409);
    expect((await Drive.findById(drive._id)).targets[0].minCgpa).toBe(8);
  });

  it('locking a locked drive, a Draft or a Completed drive gives 409', async () => {
    const locked = await createPublished();
    const draft = await createDrive();
    const completed = await createPublished({ status: 'Completed', criteriaLocked: false });

    for (const drive of [locked, draft, completed]) {
      expect((await act(admin, drive._id, 'lock-criteria')).status).toBe(409);
    }
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.CRITERIA_LOCKED })).toBe(0);
  });
});

describe('POST /api/drives/:id/complete', () => {
  it('the owner completes an InProgress drive and DRIVE_COMPLETED is written', async () => {
    const drive = await createPublished({ status: 'InProgress', level: 'department', ownerDepartmentId: deptA._id });
    const res = await act(poA, drive._id, 'complete');

    expect(res.status).toBe(200);
    expect(res.body.data.drive.status).toBe('Completed');
    const [entry] = await audits(AUDIT_ACTIONS.DRIVE_COMPLETED, drive._id);
    expect(String(entry.actorId)).toBe(String(poA._id));
    expect(entry.before).toEqual({ status: 'InProgress' });
    expect(entry.after).toEqual({ status: 'Completed' });
  });

  it('completing an Open drive gives 409', async () => {
    const drive = await createPublished();
    const res = await act(admin, drive._id, 'complete');
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('A drive cannot move from Open to Completed');
  });
});

describe('system user (D86)', () => {
  it('is created once and reused', async () => {
    const first = await getSystemUserId();
    const second = await getSystemUserId();
    expect(String(first)).toBe(String(second));
    expect(await User.countDocuments({ email: SYSTEM_EMAIL })).toBe(1);
  });

  it('simultaneous first calls create one user', async () => {
    const ids = await Promise.all([getSystemUserId(), getSystemUserId(), getSystemUserId()]);
    expect(new Set(ids.map(String)).size).toBe(1);
    expect(await User.countDocuments({ email: SYSTEM_EMAIL })).toBe(1);
  });

  it('is excluded from GET /api/users for an admin', async () => {
    await getSystemUserId();
    const all = await request(app).get('/api/users').set(authHeader(admin));
    expect(all.status).toBe(200);
    expect(all.body.data.map((user) => user.email)).not.toContain(SYSTEM_EMAIL);

    const searched = await request(app).get('/api/users').query({ q: 'system' }).set(authHeader(admin));
    expect(searched.status).toBe(200);
    expect(searched.body.data).toEqual([]);
    expect(searched.body.meta.total).toBe(0);
  });

  it('cannot log in, even if its password were known', async () => {
    await getSystemUserId();
    const res = await request(app).post('/api/auth/login').send({ email: SYSTEM_EMAIL, password: PASSWORD });
    expect(res.status).toBe(401);

    await User.updateOne({ email: SYSTEM_EMAIL }, { passwordHash: bcrypt.hashSync(PASSWORD, 4) });
    const known = await request(app).post('/api/auth/login').send({ email: SYSTEM_EMAIL, password: PASSWORD });
    expect(known.status).toBe(401);
  });
});
