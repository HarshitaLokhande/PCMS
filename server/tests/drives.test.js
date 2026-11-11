const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const Application = require('../src/models/Application');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, setPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { isDriveOwner } = require('../src/services/driveAccess');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildApplication,
} = require('./helpers/builders');

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);
const driveAudits = (action, entityId) => AuditLog.find({ action, entityId }).sort({ at: 1 }).lean();

const post = (actor, body) => request(app).post('/api/drives').set(authHeader(actor)).send(body);
const patch = (actor, id, body) => request(app).patch(`/api/drives/${id}`).set(authHeader(actor)).send(body);

let admin;
let poA;
let poATech;
let poB;
let deptA;
let deptB;
let tech;
let mgmt;
let progA1;
let progA2;
let progB1;
let session;
let company;

const target = (programme, overrides = {}) => ({
  programmeId: String(programme._id),
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

const storedTarget = (programme, overrides = {}) => ({
  departmentId: programme.departmentId,
  programmeId: programme._id,
  categoryId: programme.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

const newDrive = (overrides = {}) => ({
  companyId: String(company._id),
  level: 'university',
  roleTitle: 'Software Engineer',
  dates: {
    registrationOpensAt: '2026-11-20T10:00:00+05:30',
    registrationClosesAt: '2026-11-22T17:00:00+05:30',
    driveDate: '2026-11-25',
  },
  targets: [target(progA1)],
  ...overrides,
});

const departmentDrive = (overrides = {}) =>
  newDrive({ level: 'department', ownerDepartmentId: String(deptA._id), ...overrides });

const createLockedDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date(),
      targets: [storedTarget(progA1)],
      ...overrides,
    })
  );

beforeAll(async () => {
  await Promise.all([User.init(), Department.init(), Category.init(), Programme.init(), Session.init()]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [tech, mgmt] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progA1, progA2, progB1] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: tech._id })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: mgmt._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: tech._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027, 2028] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));

  admin = await createUser({ role: 'admin' });
  poA = await createUser({ role: 'po', departmentId: deptA._id });
  poATech = await createUser({ role: 'po', departmentId: deptA._id, categoryId: tech._id });
  poB = await createUser({ role: 'po', departmentId: deptB._id });
});

describe('authentication and roles', () => {
  it('every route returns 401 without a token', async () => {
    const responses = [
      await request(app).post('/api/drives').send({}),
      await request(app).patch(`/api/drives/${oid()}`).send({ roleTitle: 'x' }),
    ];
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it.each(['student', 'coordinator', 'volunteer', 'training'])('a %s gets 403 on every route', async (role) => {
    const caller = await createUser({ role, departmentId: deptA._id });
    const drive = await createLockedDrive({ status: 'Draft', criteriaLocked: false });

    const responses = [await post(caller, newDrive()), await patch(caller, drive._id, { roleTitle: 'Changed' })];

    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
    expect(await Drive.countDocuments()).toBe(1);
  });
});

describe('isDriveOwner', () => {
  const deptDrive = () => ({ level: 'department', ownerDepartmentId: deptA._id });

  it('the admin owns every drive', () => {
    expect(isDriveOwner({ role: 'admin' }, { level: 'university' })).toBe(true);
    expect(isDriveOwner({ role: 'admin' }, deptDrive())).toBe(true);
  });

  it('a PO owns only department drives of their own department', () => {
    expect(isDriveOwner({ role: 'po', departmentId: String(deptA._id) }, deptDrive())).toBe(true);
    expect(isDriveOwner({ role: 'po', departmentId: String(deptA._id).toUpperCase() }, deptDrive())).toBe(true);
    expect(isDriveOwner({ role: 'po', departmentId: String(deptB._id) }, deptDrive())).toBe(false);
    expect(isDriveOwner({ role: 'po', departmentId: String(deptA._id) }, { level: 'university' })).toBe(false);
    expect(isDriveOwner({ role: 'po', departmentId: null }, { level: 'department', ownerDepartmentId: null })).toBe(
      false
    );
  });

  it.each(['coordinator', 'volunteer', 'student', 'training'])('a %s owns nothing', (role) => {
    expect(isDriveOwner({ role, departmentId: String(deptA._id) }, deptDrive())).toBe(false);
  });
});

describe('POST /api/drives', () => {
  it('an admin creates a university drive with targets in two departments (roadmap item 1)', async () => {
    const res = await post(
      admin,
      newDrive({
        requiredSkills: ['Java', ' java ', 'SQL'],
        packageLpa: 12.5,
        instructions: { dressCode: 'Formal', venue: 'Main hall' },
        targets: [target(progA1, { minCgpa: 7.5 }), target(progB1, { minCgpa: 6, maxActiveBacklogs: 1 })],
      })
    );

    expect(res.status).toBe(201);
    const { drive } = res.body.data;
    expect(drive).toMatchObject({
      companyId: String(company._id),
      company: { id: String(company._id), name: 'Infosys' },
      sessionId: String(session._id),
      level: 'university',
      ownerDepartmentId: null,
      roleTitle: 'Software Engineer',
      packageLpa: 12.5,
      requiredSkills: ['Java', 'SQL'],
      isDream: false,
      status: 'Draft',
      criteriaLocked: false,
      publishedAt: null,
      createdBy: String(admin._id),
      instructions: { dressCode: 'Formal', venue: 'Main hall', notes: null },
    });
    expect(drive.targets).toEqual([
      {
        targetIndex: 0,
        departmentId: String(deptA._id),
        programmeId: String(progA1._id),
        categoryId: String(tech._id),
        yearOfPassing: 2027,
        minCgpa: 7.5,
        minTenth: null,
        minTwelfth: null,
        maxActiveBacklogs: null,
      },
      {
        targetIndex: 1,
        departmentId: String(deptB._id),
        programmeId: String(progB1._id),
        categoryId: String(tech._id),
        yearOfPassing: 2027,
        minCgpa: 6,
        minTenth: null,
        minTwelfth: null,
        maxActiveBacklogs: 1,
      },
    ]);

    const [entry] = await driveAudits(AUDIT_ACTIONS.DRIVE_CREATED, drive.id);
    expect(String(entry.actorId)).toBe(String(admin._id));
    expect(entry.entityType).toBe('Drive');
    expect(String(entry.driveId)).toBe(drive.id);
    expect(entry.after.targets).toHaveLength(2);
  });

  it('a Draft may have no targets', async () => {
    const res = await post(admin, newDrive({ targets: undefined }));
    expect(res.status).toBe(201);
    expect(res.body.data.drive.targets).toEqual([]);
  });

  it('never reads status, criteriaLocked, createdBy or publishedAt from the body', async () => {
    const res = await post(
      admin,
      newDrive({ status: 'Open', criteriaLocked: true, createdBy: String(oid()), publishedAt: '2026-11-01' })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.drive).toMatchObject({
      status: 'Draft',
      criteriaLocked: false,
      publishedAt: null,
      createdBy: String(admin._id),
    });
  });

  describe('dream flag (roadmap item 6)', () => {
    it('a PO sending isDream true gets 403 and nothing is saved', async () => {
      const res = await post(poA, departmentDrive({ isDream: true }));
      expect(res.status).toBe(403);
      expect(await Drive.countDocuments()).toBe(0);
    });

    it('an admin sets isDream and it is saved', async () => {
      const res = await post(admin, newDrive({ isDream: true }));
      expect(res.status).toBe(201);
      expect(res.body.data.drive.isDream).toBe(true);
      expect((await Drive.findById(res.body.data.drive.id)).isDream).toBe(true);
    });
  });

  describe('PO rules (D81)', () => {
    it('a PO creates a department drive and the owner is forced to their department', async () => {
      const res = await post(poA, newDrive({ level: 'department' }));
      expect(res.status).toBe(201);
      expect(res.body.data.drive).toMatchObject({ level: 'department', ownerDepartmentId: String(deptA._id) });
    });

    it('a PO sending their own department as owner is accepted', async () => {
      const res = await post(poA, departmentDrive());
      expect(res.status).toBe(201);
    });

    it('a PO targeting another department gets 400', async () => {
      const res = await post(poA, newDrive({ level: 'department', targets: [target(progB1)] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.targets.0.programmeId');
    });

    it('a PO with a category targeting another category gets 400', async () => {
      const res = await post(poATech, newDrive({ level: 'department', targets: [target(progA2)] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.targets.0.programmeId');

      const ok = await post(poATech, newDrive({ level: 'department', targets: [target(progA1)] }));
      expect(ok.status).toBe(201);
    });

    it('a PO sending another ownerDepartmentId gets 403', async () => {
      const res = await post(poA, newDrive({ level: 'department', ownerDepartmentId: String(deptB._id) }));
      expect(res.status).toBe(403);
    });

    it('a PO making a university drive gets 403', async () => {
      const res = await post(poA, newDrive({ level: 'university' }));
      expect(res.status).toBe(403);
      expect(await Drive.countDocuments()).toBe(0);
    });
  });

  it('an admin department-level drive without an owner gets 400', async () => {
    const res = await post(admin, newDrive({ level: 'department' }));
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.ownerDepartmentId');
  });

  it('an admin creates a department-level drive for any department', async () => {
    const res = await post(
      admin,
      newDrive({ level: 'department', ownerDepartmentId: String(deptB._id), targets: [target(progB1)] })
    );
    expect(res.status).toBe(201);
    expect(res.body.data.drive.ownerDepartmentId).toBe(String(deptB._id));
  });

  describe('targets', () => {
    it('a duplicate (programme, year) pair gets 400', async () => {
      const res = await post(admin, newDrive({ targets: [target(progA1), target(progA1, { minCgpa: 8 })] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.targets.1');
    });

    it('the same programme with another year is allowed', async () => {
      const res = await post(admin, newDrive({ targets: [target(progA1), target(progA1, { yearOfPassing: 2028 })] }));
      expect(res.status).toBe(201);
    });

    it("a year not in the session's batches gets 400", async () => {
      const res = await post(admin, newDrive({ targets: [target(progA1, { yearOfPassing: 2030 })] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.targets.0.yearOfPassing');
    });

    it('an inactive or unknown programme gets 400', async () => {
      await Programme.updateOne({ _id: progA2._id }, { active: false });

      const inactive = await post(admin, newDrive({ targets: [target(progA2)] }));
      expect(inactive.status).toBe(400);
      expect(detailPaths(inactive)).toContain('body.targets.0.programmeId');

      const unknown = await post(admin, newDrive({ targets: [target({ _id: oid() })] }));
      expect(unknown.status).toBe(400);
      expect(detailPaths(unknown)).toContain('body.targets.0.programmeId');
    });

    it.each([
      ['minCgpa above 10', { minCgpa: 10.5 }, 'minCgpa'],
      ['minCgpa with 3 decimals', { minCgpa: 7.255 }, 'minCgpa'],
      ['minTenth above 100', { minTenth: 101 }, 'minTenth'],
      ['negative minTwelfth', { minTwelfth: -1 }, 'minTwelfth'],
      ['fractional maxActiveBacklogs', { maxActiveBacklogs: 1.5 }, 'maxActiveBacklogs'],
      ['maxActiveBacklogs above 50', { maxActiveBacklogs: 51 }, 'maxActiveBacklogs'],
    ])('rejects %s', async (_label, criteria, field) => {
      const res = await post(admin, newDrive({ targets: [target(progA1, criteria)] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain(`body.targets.0.${field}`);
    });

    it('rejects more than 20 targets', async () => {
      const targets = Array.from({ length: 21 }, (_, i) => target(progA1, { yearOfPassing: 2000 + i }));
      const res = await post(admin, newDrive({ targets }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.targets');
    });

    it('a department drive with a target outside the owner department gets 400', async () => {
      const res = await post(admin, departmentDrive({ targets: [target(progA1), target(progB1)] }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toEqual(['body.targets.1.programmeId']);
    });
  });

  describe('dates (D80, DRV-12)', () => {
    const withDates = (dates) =>
      newDrive({
        dates: { registrationOpensAt: '2026-11-18T10:00:00+05:30', driveDate: '2026-11-25', ...dates },
      });

    it('a date-only deadline gets 400', async () => {
      const res = await post(admin, withDates({ registrationClosesAt: '2026-11-20' }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toContain('body.dates.registrationClosesAt');

      const open = await post(admin, withDates({ registrationOpensAt: '2026-11-18' }));
      expect(open.status).toBe(400);
      expect(detailPaths(open)).toContain('body.dates.registrationOpensAt');
    });

    it('an IST input is stored in UTC (roadmap item 4)', async () => {
      const res = await post(admin, withDates({ registrationClosesAt: '2026-11-20T17:00:00+05:30' }));
      expect(res.status).toBe(201);
      expect(res.body.data.drive.dates.registrationClosesAt).toBe('2026-11-20T11:30:00.000Z');
      expect(res.body.data.drive.dates.registrationOpensAt).toBe('2026-11-18T04:30:00.000Z');

      const stored = await Drive.findById(res.body.data.drive.id);
      expect(stored.dates.registrationClosesAt.toISOString()).toBe('2026-11-20T11:30:00.000Z');
    });

    it('a value without an offset is read as IST and a date-only driveDate is midnight IST', async () => {
      const res = await post(
        admin,
        withDates({ registrationOpensAt: '2026-11-18T10:00:00', registrationClosesAt: '2026-11-20T17:00:00' })
      );
      expect(res.status).toBe(201);
      expect(res.body.data.drive.dates).toEqual({
        registrationOpensAt: '2026-11-18T04:30:00.000Z',
        registrationClosesAt: '2026-11-20T11:30:00.000Z',
        driveDate: '2026-11-24T18:30:00.000Z',
      });
    });

    it('the default close time follows the registrationWindowDays setting', async () => {
      await setPolicy({ key: 'registrationWindowDays', value: 3, actor: { id: admin._id }, reason: 'Test' });

      const res = await post(admin, withDates({}));
      expect(res.status).toBe(201);
      expect(res.body.data.drive.dates.registrationClosesAt).toBe('2026-11-21T04:30:00.000Z');
    });

    it('close before open gets 400', async () => {
      const res = await post(admin, withDates({ registrationClosesAt: '2026-11-18T09:00:00+05:30' }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toEqual(['body.dates.registrationClosesAt']);
    });

    it('driveDate before the close time gets 400', async () => {
      const res = await post(
        admin,
        withDates({ registrationClosesAt: '2026-11-20T17:00:00+05:30', driveDate: '2026-11-19' })
      );
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toEqual(['body.dates.driveDate']);
    });

    it('missing required dates get 400', async () => {
      const res = await post(admin, newDrive({ dates: { registrationClosesAt: '2026-11-20T17:00:00+05:30' } }));
      expect(res.status).toBe(400);
      expect(detailPaths(res)).toEqual(
        expect.arrayContaining(['body.dates.registrationOpensAt', 'body.dates.driveDate'])
      );
    });
  });

  describe('session', () => {
    it('defaults to the active session with the latest start date', async () => {
      const later = await Session.create(
        buildSession({ eligibleBatches: [2027], startDate: new Date('2026-08-01T00:00:00Z') })
      );
      await Session.create(
        buildSession({ eligibleBatches: [2027], startDate: new Date('2026-09-01T00:00:00Z'), active: false })
      );

      const res = await post(admin, newDrive());
      expect(res.status).toBe(201);
      expect(res.body.data.drive.sessionId).toBe(String(later._id));
    });

    it('no active session gives 409', async () => {
      await Session.updateMany({}, { active: false });
      const res = await post(admin, newDrive());
      expect(res.status).toBe(409);
      expect(await Drive.countDocuments()).toBe(0);
    });

    it('a given session must exist and be active (400)', async () => {
      const inactive = await Session.create(buildSession({ active: false }));
      for (const sessionId of [String(inactive._id), String(oid())]) {
        const res = await post(admin, newDrive({ sessionId }));
        expect(res.status).toBe(400);
        expect(detailPaths(res)).toContain('body.sessionId');
      }
    });
  });

  it('an unknown company gets 400', async () => {
    const res = await post(admin, newDrive({ companyId: String(oid()) }));
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.companyId');
  });

  it.each([
    ['a roleTitle over 100 characters', { roleTitle: 'x'.repeat(101) }, 'body.roleTitle'],
    ['a packageLpa above 500', { packageLpa: 501 }, 'body.packageLpa'],
    ['a packageLpa with 3 decimals', { packageLpa: 10.125 }, 'body.packageLpa'],
    ['31 skills', { requiredSkills: Array.from({ length: 31 }, (_, i) => `S${i}`) }, 'body.requiredSkills'],
    ['a skill over 50 characters', { requiredSkills: ['x'.repeat(51)] }, 'body.requiredSkills.0'],
    ['notes over 2000 characters', { instructions: { notes: 'x'.repeat(2001) } }, 'body.instructions.notes'],
    ['an unknown level', { level: 'national' }, 'body.level'],
  ])('rejects %s', async (_label, overrides, path) => {
    const res = await post(admin, newDrive(overrides));
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain(path);
  });
});

describe('PATCH /api/drives/:id', () => {
  const createDraft = async (actor = admin, body = newDrive()) => {
    const res = await post(actor, body);
    expect(res.status).toBe(201);
    return res.body.data.drive;
  };

  it('a Draft can be edited and the change is audited with before and after', async () => {
    const drive = await createDraft();

    const res = await patch(admin, drive.id, {
      roleTitle: 'Data Analyst',
      targets: [target(progA1, { minCgpa: 8 }), target(progB1)],
      dates: { registrationClosesAt: '2026-11-23T17:00:00+05:30' },
    });

    expect(res.status).toBe(200);
    expect(res.body.data.drive.roleTitle).toBe('Data Analyst');
    expect(res.body.data.drive.targets.map((t) => [t.targetIndex, t.minCgpa])).toEqual([
      [0, 8],
      [1, 7],
    ]);
    expect(res.body.data.drive.dates.registrationClosesAt).toBe('2026-11-23T11:30:00.000Z');

    const entries = await driveAudits(AUDIT_ACTIONS.DRIVE_UPDATED, drive.id);
    expect(entries).toHaveLength(1);
    expect(String(entries[0].actorId)).toBe(String(admin._id));
    expect(entries[0].before.roleTitle).toBe('Software Engineer');
    expect(entries[0].after.roleTitle).toBe('Data Analyst');
    expect(entries[0].before.targets).toHaveLength(1);
    expect(entries[0].after.targets).toHaveLength(2);
    expect(entries[0].before.dates.registrationClosesAt.toISOString()).toBe('2026-11-22T11:30:00.000Z');
    expect(entries[0].after.dates.registrationClosesAt.toISOString()).toBe('2026-11-23T11:30:00.000Z');
    expect(entries[0].before).not.toHaveProperty('location');
  });

  it('checks the dates on the merged result', async () => {
    const drive = await createDraft();
    const res = await patch(admin, drive.id, { dates: { driveDate: '2026-11-21' } });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['body.dates.driveDate']);
  });

  it('a PO owner edits their department drive; a PO cannot send isDream true', async () => {
    const drive = await createDraft(poA, departmentDrive());
    expect((await patch(poA, drive.id, { location: 'Pune' })).status).toBe(200);
    expect((await patch(poA, drive.id, { isDream: true })).status).toBe(403);
  });

  describe('locked criteria (roadmap item 2, T-D5)', () => {
    it('a targets change and a minCgpa change give 409', async () => {
      const drive = await createLockedDrive();

      const added = await patch(admin, drive._id, { targets: [target(progA1), target(progB1)] });
      expect(added.status).toBe(409);
      expect(added.body.message).toBe('Criteria are locked. The owner must unlock them with a reason.');

      const cgpa = await patch(admin, drive._id, { targets: [target(progA1, { minCgpa: 8 })] });
      expect(cgpa.status).toBe(409);
      expect(cgpa.body.message).toBe('Criteria are locked. The owner must unlock them with a reason.');

      expect((await Drive.findById(drive._id)).targets[0].minCgpa).toBe(7);
    });

    it.each([
      ['isDream', () => ({ isDream: true })],
      ['companyId', () => ({ companyId: String(company._id) })],
      ['registrationClosesAt', () => ({ dates: { registrationClosesAt: '2026-11-13T09:00:00+05:30' } })],
      ['level', () => ({ level: 'department', ownerDepartmentId: String(deptA._id) })],
    ])('a changed %s gives 409', async (_label, body) => {
      const otherCompany = await Company.create(buildCompany());
      const drive = await createLockedDrive({ companyId: otherCompany._id });

      const res = await patch(admin, drive._id, body());
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Criteria are locked. The owner must unlock them with a reason.');
    });

    it('instructions, roleTitle and driveDate stay editable', async () => {
      const drive = await createLockedDrive();

      const res = await patch(admin, drive._id, {
        instructions: { venue: 'Auditorium' },
        roleTitle: 'Analyst',
        dates: { driveDate: '2026-11-21T10:00:00+05:30' },
      });

      expect(res.status).toBe(200);
      expect(res.body.data.drive).toMatchObject({
        roleTitle: 'Analyst',
        instructions: { venue: 'Auditorium' },
        criteriaLocked: true,
      });
      expect(res.body.data.drive.dates.driveDate).toBe('2026-11-21T04:30:00.000Z');
    });

    it('sending the same targets and dates unchanged is ignored', async () => {
      const drive = await createLockedDrive();

      const res = await patch(admin, drive._id, {
        targets: [target(progA1)],
        companyId: String(company._id),
        dates: { registrationOpensAt: '2026-11-10T09:00:00+05:30' },
        roleTitle: 'Analyst',
      });

      expect(res.status).toBe(200);
      expect(res.body.data.drive.roleTitle).toBe('Analyst');
      const [entry] = await driveAudits(AUDIT_ACTIONS.DRIVE_UPDATED, drive._id);
      expect(Object.keys(entry.after)).toEqual(['roleTitle']);
    });
  });

  it('a Completed drive gives 409', async () => {
    const drive = await createLockedDrive({ status: 'Completed' });
    const res = await patch(admin, drive._id, { roleTitle: 'Analyst' });
    expect(res.status).toBe(409);
  });

  it("a PO cannot edit another department's drive or a university drive (403)", async () => {
    const deptDraft = await createDraft(poA, departmentDrive());
    const uniDraft = await createDraft();

    expect((await patch(poB, deptDraft.id, { roleTitle: 'x' })).status).toBe(403);
    expect((await patch(poA, uniDraft.id, { roleTitle: 'x' })).status).toBe(403);
    expect((await Drive.findById(deptDraft.id)).roleTitle).toBe('Software Engineer');
  });

  describe('with an application on the drive (D18)', () => {
    let drive;

    beforeEach(async () => {
      drive = await createDraft(admin, newDrive({ targets: [target(progA1), target(progB1)] }));
      await Application.create(buildApplication({ driveId: drive.id, targetIndex: 1 }));
    });

    it.each([
      ['removing a target', () => [target(progA1)]],
      ['reordering targets', () => [target(progB1), target(progA1)]],
      ['changing a programme', () => [target(progA2), target(progB1)]],
      ['changing a year', () => [target(progA1, { yearOfPassing: 2028 }), target(progB1)]],
    ])('%s gives 409', async (_label, targets) => {
      const res = await patch(admin, drive.id, { targets: targets() });
      expect(res.status).toBe(409);
      expect((await Drive.findById(drive.id)).targets).toHaveLength(2);
    });

    it('appending a target and changing minCgpa work', async () => {
      const res = await patch(admin, drive.id, {
        targets: [target(progA1, { minCgpa: 6.5 }), target(progB1), target(progA2)],
      });
      expect(res.status).toBe(200);
      expect(res.body.data.drive.targets.map((t) => [t.targetIndex, String(t.programmeId), t.minCgpa])).toEqual([
        [0, String(progA1._id), 6.5],
        [1, String(progB1._id), 7],
        [2, String(progA2._id), 7],
      ]);
    });
  });

  describe('targets outside a PO scope (D107, DRV-10)', () => {
    const SCOPE_MESSAGE =
      'Some targets of this drive are outside your scope, so only an admin can change the target list.';
    const createMixedDraft = () =>
      createDraft(admin, departmentDrive({ targets: [target(progA1), target(progA2)] }));

    it('a PO with a category gets 409 when the stored targets include another category, and nothing changes', async () => {
      const drive = await createMixedDraft();

      const res = await patch(poATech, drive.id, { targets: [target(progA1, { minCgpa: 8 })] });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('CONFLICT');
      expect(res.body.message).toBe(SCOPE_MESSAGE);

      const stored = await Drive.findById(drive.id).lean();
      expect(stored.targets.map((t) => [String(t.programmeId), t.minCgpa])).toEqual([
        [String(progA1._id), 7],
        [String(progA2._id), 7],
      ]);
      expect(await driveAudits(AUDIT_ACTIONS.DRIVE_UPDATED, drive.id)).toHaveLength(0);
    });

    it('the scope check comes before the locked-criteria check', async () => {
      const drive = await createLockedDrive({
        level: 'department',
        ownerDepartmentId: deptA._id,
        targets: [storedTarget(progA1), storedTarget(progA2)],
      });

      const res = await patch(poATech, drive._id, { targets: [target(progA1)] });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(SCOPE_MESSAGE);
      expect((await Drive.findById(drive._id)).targets).toHaveLength(2);
    });

    it('the same PO can still change roleTitle', async () => {
      const drive = await createMixedDraft();

      const res = await patch(poATech, drive.id, { roleTitle: 'Analyst' });
      expect(res.status).toBe(200);
      const stored = await Drive.findById(drive.id).lean();
      expect(stored.roleTitle).toBe('Analyst');
      expect(stored.targets).toHaveLength(2);
    });

    it('the admin can change the targets', async () => {
      const drive = await createMixedDraft();

      const res = await patch(admin, drive.id, { targets: [target(progA1, { minCgpa: 8 })] });
      expect(res.status).toBe(200);
      expect(res.body.data.drive).not.toHaveProperty('hiddenTargetCount');
      const stored = await Drive.findById(drive.id).lean();
      expect(stored.targets.map((t) => [String(t.programmeId), t.minCgpa])).toEqual([[String(progA1._id), 8]]);
    });

    it('a PO without a category can change the targets', async () => {
      const drive = await createMixedDraft();

      const res = await patch(poA, drive.id, { targets: [target(progA2), target(progA1, { minCgpa: 8 })] });
      expect(res.status).toBe(200);
      const stored = await Drive.findById(drive.id).lean();
      expect(stored.targets.map((t) => String(t.programmeId))).toEqual([String(progA2._id), String(progA1._id)]);
    });

    it('a PO with a category can change the targets when every stored target is theirs', async () => {
      const drive = await createDraft(
        admin,
        departmentDrive({ targets: [target(progA1), target(progA1, { yearOfPassing: 2028 })] })
      );

      const res = await patch(poATech, drive.id, { targets: [target(progA1, { minCgpa: 8 })] });
      expect(res.status).toBe(200);
      const stored = await Drive.findById(drive.id).lean();
      expect(stored.targets.map((t) => [t.yearOfPassing, t.minCgpa])).toEqual([[2027, 8]]);
    });
  });

  it('gives 409 when the drive is published while the edit is in progress', async () => {
    const drive = await createDraft();
    const spy = jest.spyOn(Application, 'exists').mockImplementationOnce(async () => {
      await Drive.updateOne({ _id: drive.id }, { $set: { status: 'Open', criteriaLocked: true } });
      return null;
    });

    try {
      const res = await patch(admin, drive.id, { targets: [target(progA1, { minCgpa: 9 })] });
      expect(res.status).toBe(409);
    } finally {
      spy.mockRestore();
    }
    expect((await Drive.findById(drive.id)).targets[0].minCgpa).toBe(7);
    expect(await driveAudits(AUDIT_ACTIONS.DRIVE_UPDATED, drive.id)).toHaveLength(0);
  });

  it('unknown fields give 400', async () => {
    const drive = await createDraft();
    for (const body of [
      { status: 'Open' },
      { roleTitle: 'x', criteriaLocked: false },
      { dates: { registrationClosesAt: '2026-11-23T17:00:00+05:30', extra: 1 } },
      { targets: [{ ...target(progA1), departmentId: String(deptB._id) }] },
      {},
    ]) {
      const res = await patch(admin, drive.id, body);
      expect(res.status).toBe(400);
    }
    expect(await driveAudits(AUDIT_ACTIONS.DRIVE_UPDATED, drive.id)).toHaveLength(0);
  });

  it('a PATCH that changes nothing returns 200 without an audit entry', async () => {
    const drive = await createDraft();
    const res = await patch(admin, drive.id, {
      roleTitle: ' Software Engineer ',
      level: 'university',
      targets: [target(progA1)],
      dates: { registrationOpensAt: '2026-11-20T04:30:00Z' },
    });
    expect(res.status).toBe(200);
    expect(res.body.data.drive.company).toEqual({ id: String(company._id), name: 'Infosys' });
    expect(await driveAudits(AUDIT_ACTIONS.DRIVE_UPDATED, drive.id)).toHaveLength(0);
  });

  it('returns 404 for an unknown drive and 400 for a bad id', async () => {
    expect((await patch(admin, oid(), { roleTitle: 'x' })).status).toBe(404);
    expect((await patch(admin, 'not-an-id', { roleTitle: 'x' })).status).toBe(400);
  });
});
