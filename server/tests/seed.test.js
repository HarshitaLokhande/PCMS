const request = require('supertest');
const app = require('../src/app');
const Category = require('../src/models/Category');
const Department = require('../src/models/Department');
const PolicyRule = require('../src/models/PolicyRule');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const User = require('../src/models/User');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { createUser } = require('./helpers/auth');
const { seedAll } = require('../scripts/seed');

const DEMO_PASSWORD = 'Demo-Seed-Pass-2026';

// Kept here on purpose so a change to the seed list is caught by this test.
const EXPECTED_USERS = [
  { email: 'admin@pcms.demo', role: 'admin' },
  { email: 'po.tech@pcms.demo', role: 'po', department: 'Information Technology', category: 'Technical' },
  { email: 'po.mgmt@pcms.demo', role: 'po', department: 'Management Studies', category: 'Management' },
  { email: 'coord1@pcms.demo', role: 'coordinator', department: 'Information Technology' },
  { email: 'coord2@pcms.demo', role: 'coordinator', department: 'Information Technology' },
  { email: 'vol1@pcms.demo', role: 'volunteer', department: 'Information Technology' },
  { email: 'vol2@pcms.demo', role: 'volunteer', department: 'Information Technology' },
  { email: 'training@pcms.demo', role: 'training' },
  { email: 'student1@pcms.demo', role: 'student' },
  { email: 'student2@pcms.demo', role: 'student' },
  { email: 'student3@pcms.demo', role: 'student' },
  { email: 'student4@pcms.demo', role: 'student' },
];

const EXPECTED_PROGRAMMES = [
  { name: 'B.Tech + M.Tech IT (5-year integrated)', department: 'Information Technology', category: 'Technical', duration: 10, placementStart: 8 },
  { name: 'M.Tech IT (2-year)', department: 'Information Technology', category: 'Technical', duration: 4, placementStart: 2 },
  { name: 'MBA (2-year)', department: 'Management Studies', category: 'Management', duration: 4, placementStart: 2 },
  { name: 'Integrated MBA (5-year)', department: 'Management Studies', category: 'Management', duration: 10, placementStart: 8 },
];

const originalPassword = process.env.SEED_DEMO_PASSWORD;

beforeAll(async () => {
  await Promise.all([
    PolicyRule.init(),
    Category.init(),
    Department.init(),
    Programme.init(),
    Session.init(),
    User.init(),
  ]);
});

beforeEach(() => {
  _resetPolicyCacheForTests();
  resetLoginLimiterForTests();
  process.env.SEED_DEMO_PASSWORD = DEMO_PASSWORD;
});

afterAll(() => {
  if (originalPassword === undefined) delete process.env.SEED_DEMO_PASSWORD;
  else process.env.SEED_DEMO_PASSWORD = originalPassword;
});

const collectionCounts = async () => ({
  policyRules: await PolicyRule.countDocuments(),
  categories: await Category.countDocuments(),
  departments: await Department.countDocuments(),
  programmes: await Programme.countDocuments(),
  sessions: await Session.countDocuments(),
  users: await User.countDocuments(),
});

describe('first run', () => {
  it('creates 16 policy rules, 2 categories, 2 departments, 4 programmes, 1 session and 12 users', async () => {
    const summary = await seedAll();

    expect(summary).toEqual({
      policyRules: { created: 16, existing: 0 },
      categories: { created: 2, existing: 0 },
      departments: { created: 2, existing: 0 },
      programmes: { created: 4, existing: 0 },
      sessions: { created: 1, existing: 0 },
      users: { created: 12, existing: 0 },
    });
    expect(await collectionCounts()).toEqual({
      policyRules: 16,
      categories: 2,
      departments: 2,
      programmes: 4,
      sessions: 1,
      users: 12,
    });
  });

  it('creates the categories and departments by name', async () => {
    await seedAll();

    const categories = (await Category.find().lean()).map((c) => c.name).sort();
    const departments = (await Department.find().lean()).map((d) => d.name).sort();
    expect(categories).toEqual(['Management', 'Technical']);
    expect(departments).toEqual(['Information Technology', 'Management Studies']);
  });

  it('creates the programmes with the default placement start 8, 2, 2, 8 and the right links', async () => {
    await seedAll();

    for (const expected of EXPECTED_PROGRAMMES) {
      const programme = await Programme.findOne({ name: expected.name })
        .populate('departmentId')
        .populate('categoryId')
        .lean();
      expect(programme).not.toBeNull();
      expect(programme.departmentId.name).toBe(expected.department);
      expect(programme.categoryId.name).toBe(expected.category);
      expect(programme.durationSemesters).toBe(expected.duration);
      expect(programme.placementStartsAfterSemester).toBe(expected.placementStart);
    }
  });

  it('creates the 2026-27 session with dates at midnight IST stored in UTC', async () => {
    await seedAll();

    const session = await Session.findOne({ name: '2026-27' }).lean();
    expect(session.eligibleBatches).toEqual([2027]);
    expect(session.startDate.toISOString()).toBe('2026-06-30T18:30:00.000Z');
    expect(session.endDate.toISOString()).toBe('2027-06-29T18:30:00.000Z');
    expect(session.guidelinesVersion).toBe('CPC 2026-27');
    expect(session.active).toBe(true);
  });

  it('gives each demo user the right role, department and category', async () => {
    await seedAll();

    for (const expected of EXPECTED_USERS) {
      const user = await User.findOne({ email: expected.email }).populate('departmentId').populate('categoryId').lean();
      expect(user).not.toBeNull();
      expect(user.role).toBe(expected.role);
      expect(user.active).toBe(true);
      expect(user.departmentId?.name).toBe(expected.department);
      expect(user.categoryId?.name).toBe(expected.category);
    }
  });

  it('stores bcrypt hashes with 10 rounds, never the plain password', async () => {
    await seedAll();

    const users = await User.find({ email: /@pcms\.demo$/ }).select('+passwordHash').lean();
    expect(users).toHaveLength(12);
    for (const user of users) {
      expect(user.passwordHash).not.toBe(DEMO_PASSWORD);
      expect(user.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    }
  });
});

describe('login', () => {
  it('every demo user logs in through POST /api/auth/login and gets the right role', async () => {
    await seedAll();

    for (const { email, role } of EXPECTED_USERS) {
      const res = await request(app).post('/api/auth/login').send({ email, password: DEMO_PASSWORD });

      expect(res.status).toBe(200);
      expect(typeof res.body.data.token).toBe('string');
      expect(res.body.data.user).toMatchObject({ email, role });
      expect(res.body.data.user.passwordHash).toBeUndefined();
    }
  });
});

describe('idempotency', () => {
  it('a second run creates nothing', async () => {
    await seedAll();
    const before = await collectionCounts();
    _resetPolicyCacheForTests();

    const summary = await seedAll();

    expect(summary).toEqual({
      policyRules: { created: 0, existing: 16 },
      categories: { created: 0, existing: 2 },
      departments: { created: 0, existing: 2 },
      programmes: { created: 0, existing: 4 },
      sessions: { created: 0, existing: 1 },
      users: { created: 0, existing: 12 },
    });
    expect(await collectionCounts()).toEqual(before);
  });

  it('does not overwrite a changed demo user name or password', async () => {
    await seedAll();
    const user = await User.findOne({ email: 'coord1@pcms.demo' }).select('+passwordHash');
    user.name = 'Renamed Coordinator';
    user.passwordHash = 'changed-hash-kept-by-seed';
    await user.save();

    await seedAll();

    const after = await User.findOne({ email: 'coord1@pcms.demo' }).select('+passwordHash').lean();
    expect(after.name).toBe('Renamed Coordinator');
    expect(after.passwordHash).toBe('changed-hash-kept-by-seed');
  });

  it('does not overwrite edited structure, session or policy records', async () => {
    await seedAll();
    const programme = await Programme.findOne({ name: 'MBA (2-year)' });
    programme.placementStartsAfterSemester = 3;
    await programme.save();
    const session = await Session.findOne({ name: '2026-27' });
    session.guidelinesVersion = 'CPC 2026-27 rev 2';
    await session.save();
    const rule = await PolicyRule.findOne({ key: 'debarDrivesDefault' });
    rule.value = 5;
    await rule.save();

    await seedAll();

    expect((await Programme.findOne({ name: 'MBA (2-year)' }).lean()).placementStartsAfterSemester).toBe(3);
    expect((await Session.findOne({ name: '2026-27' }).lean()).guidelinesVersion).toBe('CPC 2026-27 rev 2');
    expect((await PolicyRule.findOne({ key: 'debarDrivesDefault' }).lean()).value).toBe(5);
  });

  it('does not remove users created outside the seed', async () => {
    const outsider = await createUser({ role: 'student' });

    await seedAll();
    await seedAll();

    expect(await User.exists({ _id: outsider._id })).not.toBeNull();
    expect(await User.countDocuments()).toBe(13);
  });
});

describe('SEED_DEMO_PASSWORD', () => {
  it('a missing value gives a clear error and writes nothing', async () => {
    delete process.env.SEED_DEMO_PASSWORD;

    await expect(seedAll()).rejects.toThrow(/SEED_DEMO_PASSWORD is not set/);
    expect(await collectionCounts()).toEqual({
      policyRules: 0,
      categories: 0,
      departments: 0,
      programmes: 0,
      sessions: 0,
      users: 0,
    });
  });

  it('a blank value is treated as missing', async () => {
    process.env.SEED_DEMO_PASSWORD = '   ';

    await expect(seedAll()).rejects.toThrow(/SEED_DEMO_PASSWORD is not set/);
  });

  it('a value shorter than 8 characters gives a clear error and writes nothing', async () => {
    process.env.SEED_DEMO_PASSWORD = 'short1!';

    await expect(seedAll()).rejects.toThrow(/SEED_DEMO_PASSWORD must be at least 8 characters/);
    expect(await User.countDocuments()).toBe(0);
    expect(await PolicyRule.countDocuments()).toBe(0);
  });

  it('the error message never contains the password', async () => {
    process.env.SEED_DEMO_PASSWORD = 'abc1234';

    const err = await seedAll().catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).not.toContain('abc1234');
  });
});
