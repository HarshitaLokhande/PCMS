const request = require('supertest');
const app = require('../src/app');
const Category = require('../src/models/Category');
const AuditLog = require('../src/models/AuditLog');
const Company = require('../src/models/Company');
const Department = require('../src/models/Department');
const Drive = require('../src/models/Drive');
const PolicyRule = require('../src/models/PolicyRule');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const StudentProfile = require('../src/models/StudentProfile');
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
  { email: 'student1@pcms.demo', role: 'student', department: 'Information Technology', category: 'Technical' },
  { email: 'student2@pcms.demo', role: 'student', department: 'Information Technology', category: 'Technical' },
  { email: 'student3@pcms.demo', role: 'student', department: 'Information Technology', category: 'Technical' },
  { email: 'student4@pcms.demo', role: 'student', department: 'Management Studies', category: 'Management' },
];

const EXPECTED_PROFILES = [
  { email: 'student1@pcms.demo', programme: 'B.Tech + M.Tech IT (5-year integrated)', enrollmentNo: 'IT21001', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student2@pcms.demo', programme: 'M.Tech IT (2-year)', enrollmentNo: 'IT22002', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student3@pcms.demo', programme: 'B.Tech + M.Tech IT (5-year integrated)', enrollmentNo: 'IT21003', verifiedBy: null },
  { email: 'student4@pcms.demo', programme: 'MBA (2-year)', enrollmentNo: 'MG22004', verifiedBy: 'po.mgmt@pcms.demo' },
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
    Company.init(),
    Department.init(),
    Drive.init(),
    Programme.init(),
    Session.init(),
    StudentProfile.init(),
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
      profiles: { created: 4, existing: 0 },
      companies: { created: 5, existing: 0 },
      drives: { created: 3, existing: 0 },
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

describe('student profiles', () => {
  const loadProfile = async (email) => {
    const user = await User.findOne({ email }).lean();
    return { user, profile: await StudentProfile.findOne({ userId: user._id }).lean() };
  };

  it('creates the four demo profiles for batch 2027 with the given marks and skills', async () => {
    await seedAll();

    expect(await StudentProfile.countDocuments()).toBe(4);
    const { profile: s1 } = await loadProfile('student1@pcms.demo');
    expect(s1).toMatchObject({
      batch: 2027,
      completedSemesters: 8,
      cgpa: 8.4,
      tenthPercent: 88.5,
      twelfthPercent: 85.2,
      activeBacklogs: 0,
      clearedBacklogs: 0,
      skills: ['JavaScript', 'React', 'Node.js'],
    });
    const { profile: s2 } = await loadProfile('student2@pcms.demo');
    expect(s2).toMatchObject({ completedSemesters: 2, cgpa: 6.9, activeBacklogs: 1, clearedBacklogs: 2, skills: ['Python', 'SQL'] });
    const { profile: s3 } = await loadProfile('student3@pcms.demo');
    expect(s3).toMatchObject({ cgpa: 7.8, tenthPercent: 80, twelfthPercent: 78, skills: ['Java'] });
    const { profile: s4 } = await loadProfile('student4@pcms.demo');
    expect(s4).toMatchObject({ cgpa: 8.1, tenthPercent: 84, twelfthPercent: 82, skills: ['Excel', 'Marketing'] });
    expect(await StudentProfile.distinct('batch')).toEqual([2027]);
  });

  it('takes department and category from the programme and copies them to the user record', async () => {
    await seedAll();

    for (const expected of EXPECTED_PROFILES) {
      const { user, profile } = await loadProfile(expected.email);
      const programme = await Programme.findOne({ name: expected.programme }).lean();
      expect(profile.programmeId.toString()).toBe(programme._id.toString());
      expect(profile.departmentId.toString()).toBe(programme.departmentId.toString());
      expect(profile.categoryId.toString()).toBe(programme.categoryId.toString());
      expect(user.departmentId.toString()).toBe(profile.departmentId.toString());
      expect(user.categoryId.toString()).toBe(profile.categoryId.toString());
    }
  });

  it('leaves student3 unverified and marks the others verified by the right PO', async () => {
    await seedAll();

    for (const expected of EXPECTED_PROFILES) {
      const { profile } = await loadProfile(expected.email);
      if (expected.verifiedBy === null) {
        expect(profile.verified).toBe(false);
        expect(profile.verifiedBy).toBeUndefined();
        expect(profile.verifiedAt).toBeUndefined();
      } else {
        const po = await User.findOne({ email: expected.verifiedBy }).lean();
        expect(profile.verified).toBe(true);
        expect(profile.verifiedBy.toString()).toBe(po._id.toString());
        expect(profile.verifiedAt).toBeInstanceOf(Date);
      }
    }
  });

  it('records an agree declaration for the 2026-27 session on every profile', async () => {
    await seedAll();

    const session = await Session.findOne({ name: '2026-27' }).lean();
    for (const { email } of EXPECTED_PROFILES) {
      const { profile } = await loadProfile(email);
      expect(profile.declaration.sessionId.toString()).toBe(session._id.toString());
      expect(profile.declaration.choice).toBe('agree');
      expect(profile.declaration.at).toBeInstanceOf(Date);
    }
  });

  it('stores enrollment numbers in upper case', async () => {
    await seedAll();

    const numbers = (await StudentProfile.find().lean()).map((p) => p.enrollmentNo).sort();
    expect(numbers).toEqual(['IT21001', 'IT21003', 'IT22002', 'MG22004']);
    for (const n of numbers) expect(n).toBe(n.toUpperCase());
  });

  it('writes no audit entries', async () => {
    await seedAll();

    expect(await AuditLog.countDocuments()).toBe(0);
  });

  it('a second run creates no profiles', async () => {
    await seedAll();
    _resetPolicyCacheForTests();

    const summary = await seedAll();

    expect(summary.profiles).toEqual({ created: 0, existing: 4 });
    expect(await StudentProfile.countDocuments()).toBe(4);
  });

  it('does not overwrite an edited profile', async () => {
    await seedAll();
    const { user } = await loadProfile('student3@pcms.demo');
    const profile = await StudentProfile.findOne({ userId: user._id });
    profile.cgpa = 9.1;
    profile.skills = ['Go'];
    profile.enrollmentNo = 'it21099';
    await profile.save();

    await seedAll();

    const after = await StudentProfile.findOne({ userId: user._id }).lean();
    expect(after.cgpa).toBe(9.1);
    expect(after.skills).toEqual(['Go']);
    expect(after.enrollmentNo).toBe('IT21099');
    expect(await StudentProfile.countDocuments()).toBe(4);
  });

  it('does not replace a department or category already set on the student user', async () => {
    await seedAll();
    const mgmtDept = await Department.findOne({ name: 'Management Studies' }).lean();
    const mgmtCat = await Category.findOne({ name: 'Management' }).lean();
    const user = await User.findOne({ email: 'student1@pcms.demo' });
    user.departmentId = mgmtDept._id;
    user.categoryId = mgmtCat._id;
    await user.save();

    await seedAll();

    const after = await User.findOne({ email: 'student1@pcms.demo' }).lean();
    expect(after.departmentId.toString()).toBe(mgmtDept._id.toString());
    expect(after.categoryId.toString()).toBe(mgmtCat._id.toString());
  });
});

describe('demo companies and drives', () => {
  const HOUR_MS = 60 * 60 * 1000;
  const DAY_MS = 24 * HOUR_MS;

  const EXPECTED_COMPANIES = [
    'BrightWave Consulting',
    'DataBridge Analytics',
    'FinEdge Capital',
    'Orbit Aerospace',
    'TechNova Solutions',
  ];

  const loadDrive = async (companyName, roleTitle) => {
    const company = await Company.findOne({ name: companyName }).lean();
    return Drive.findOne({ companyId: company._id, roleTitle })
      .populate({ path: 'targets.programmeId', select: 'name departmentId categoryId' })
      .populate({ path: 'targets.categoryId', select: 'name' })
      .lean();
  };

  const userId = async (email) => (await User.findOne({ email }).lean())._id.toString();

  it('the first run creates 5 companies and 3 drives and leaves the earlier counts unchanged', async () => {
    const summary = await seedAll();

    expect(summary.companies).toEqual({ created: 5, existing: 0 });
    expect(summary.drives).toEqual({ created: 3, existing: 0 });
    expect(summary).toMatchObject({
      policyRules: { created: 16, existing: 0 },
      categories: { created: 2, existing: 0 },
      departments: { created: 2, existing: 0 },
      programmes: { created: 4, existing: 0 },
      sessions: { created: 1, existing: 0 },
      users: { created: 12, existing: 0 },
      profiles: { created: 4, existing: 0 },
    });
    expect(await collectionCounts()).toEqual({
      policyRules: 16,
      categories: 2,
      departments: 2,
      programmes: 4,
      sessions: 1,
      users: 12,
    });
    expect(await StudentProfile.countDocuments()).toBe(4);
    expect(await Company.countDocuments()).toBe(5);
    expect(await Drive.countDocuments()).toBe(3);
  });

  it('creates each company with short details and one contact', async () => {
    await seedAll();

    const companies = await Company.find().sort({ name: 1 }).lean();
    expect(companies.map((c) => c.name)).toEqual(EXPECTED_COMPANIES);
    for (const company of companies) {
      expect(company.details).toEqual(expect.any(String));
      expect(company.details.length).toBeGreaterThan(0);
      expect(company.contacts).toHaveLength(1);
      expect(company.contacts[0].name).toEqual(expect.any(String));
      expect(company.contacts[0].email).toEqual(expect.any(String));
    }
  });

  it('a second run creates no companies or drives', async () => {
    await seedAll();
    _resetPolicyCacheForTests();

    const summary = await seedAll();

    expect(summary.companies).toEqual({ created: 0, existing: 5 });
    expect(summary.drives).toEqual({ created: 0, existing: 3 });
    expect(await Company.countDocuments()).toBe(5);
    expect(await Drive.countDocuments()).toBe(3);
  });

  it('finds an existing company by name ignoring case instead of adding a duplicate', async () => {
    await new Company({ name: 'technova SOLUTIONS', details: 'Added by hand' }).save();

    const summary = await seedAll();

    expect(summary.companies).toEqual({ created: 4, existing: 1 });
    expect(await Company.countDocuments()).toBe(5);
    const kept = await Company.findOne({ name: 'technova SOLUTIONS' }).lean();
    expect(kept.details).toBe('Added by hand');
    const drive = await Drive.findOne({ roleTitle: 'Software Engineer' }).lean();
    expect(drive.companyId.toString()).toBe(kept._id.toString());
  });

  it('creates all three drives as Draft, unlocked, in the 2026-27 session with a dress code and venue', async () => {
    await seedAll();

    const session = await Session.findOne({ name: '2026-27' }).lean();
    const drives = await Drive.find().lean();
    expect(drives).toHaveLength(3);
    for (const drive of drives) {
      expect(drive.status).toBe('Draft');
      expect(drive.criteriaLocked).toBe(false);
      expect(drive.publishedAt).toBeUndefined();
      expect(drive.sessionId.toString()).toBe(session._id.toString());
      expect(drive.instructions.dressCode).toEqual(expect.any(String));
      expect(drive.instructions.venue).toEqual(expect.any(String));
    }
  });

  it('owns the TechNova department drive by Information Technology and creates it as po.tech', async () => {
    await seedAll();

    const drive = await loadDrive('TechNova Solutions', 'Software Engineer');
    const itDepartment = await Department.findOne({ name: 'Information Technology' }).lean();
    expect(drive).toMatchObject({
      level: 'department',
      isDream: false,
      packageLpa: 6,
      location: 'Pune',
      requiredSkills: ['JavaScript', 'Node.js'],
    });
    expect(drive.ownerDepartmentId.toString()).toBe(itDepartment._id.toString());
    expect(drive.createdBy.toString()).toBe(await userId('po.tech@pcms.demo'));
    const byProgramme = Object.fromEntries(drive.targets.map((t) => [t.programmeId.name, t]));
    expect(Object.keys(byProgramme).sort()).toEqual(['B.Tech + M.Tech IT (5-year integrated)', 'M.Tech IT (2-year)']);
    expect(byProgramme['M.Tech IT (2-year)']).toMatchObject({
      yearOfPassing: 2027,
      minCgpa: 7,
      minTenth: 60,
      minTwelfth: 60,
      maxActiveBacklogs: 0,
    });
    expect(byProgramme['B.Tech + M.Tech IT (5-year integrated)']).toMatchObject({
      yearOfPassing: 2027,
      minCgpa: 7.5,
      minTenth: 65,
      minTwelfth: 65,
      maxActiveBacklogs: 0,
    });
  });

  it('marks the Orbit Aerospace university drive as dream, created by the admin, for all four programmes', async () => {
    await seedAll();

    const drive = await loadDrive('Orbit Aerospace', 'Systems Engineer');
    expect(drive).toMatchObject({ level: 'university', isDream: true, packageLpa: 24, location: 'Bengaluru' });
    expect(drive.ownerDepartmentId).toBeUndefined();
    expect(drive.createdBy.toString()).toBe(await userId('admin@pcms.demo'));
    expect(drive.targets.map((t) => t.programmeId.name).sort()).toEqual(EXPECTED_PROGRAMMES.map((p) => p.name).sort());
    for (const target of drive.targets) {
      expect(target.yearOfPassing).toBe(2027);
      expect(target.minCgpa).toBe(6.5);
    }
  });

  it('gives the FinEdge cross-category drive different criteria for Technical and Management targets', async () => {
    await seedAll();

    const drive = await loadDrive('FinEdge Capital', 'Associate Analyst');
    expect(drive).toMatchObject({ level: 'university', isDream: false, packageLpa: 8, location: 'Mumbai' });
    expect(drive.createdBy.toString()).toBe(await userId('admin@pcms.demo'));
    expect(drive.targets).toHaveLength(4);

    const technical = drive.targets.filter((t) => t.categoryId.name === 'Technical');
    const management = drive.targets.filter((t) => t.categoryId.name === 'Management');
    expect(technical).toHaveLength(2);
    expect(management).toHaveLength(2);
    for (const target of technical) {
      expect(target.minCgpa).toBe(7);
      expect(target.maxActiveBacklogs).toBeUndefined();
    }
    for (const target of management) {
      expect(target).toMatchObject({ minCgpa: 6.5, minTenth: 55, minTwelfth: 55, maxActiveBacklogs: 1 });
    }
    const minCgpaOf = (targets) => new Set(targets.map((t) => t.minCgpa));
    expect([...minCgpaOf(technical)].some((v) => minCgpaOf(management).has(v))).toBe(false);

    const byProgramme = Object.fromEntries(drive.targets.map((t) => [t.programmeId.name, t]));
    expect(byProgramme['M.Tech IT (2-year)']).toMatchObject({ minTenth: 60, minTwelfth: 60 });
    expect(byProgramme['B.Tech + M.Tech IT (5-year integrated)']).toMatchObject({ minTenth: 65, minTwelfth: 65 });
  });

  it("takes every target's department and category from its programme", async () => {
    await seedAll();

    const drives = await Drive.find().populate('targets.programmeId').lean();
    for (const drive of drives) {
      for (const target of drive.targets) {
        expect(target.departmentId.toString()).toBe(target.programmeId.departmentId.toString());
        expect(target.categoryId.toString()).toBe(target.programmeId.categoryId.toString());
      }
    }
  });

  it('sets future dates: opens a day later on a whole hour, closes after the policy window, drive date 3 days later', async () => {
    const start = Date.now();
    await seedAll();
    const end = Date.now();

    const windowDays = (await PolicyRule.findOne({ key: 'registrationWindowDays' }).lean()).value;
    for (const { dates } of await Drive.find().lean()) {
      const opens = dates.registrationOpensAt.getTime();
      const closes = dates.registrationClosesAt.getTime();
      expect(opens).toBeGreaterThan(end);
      expect(opens % HOUR_MS).toBe(0);
      expect(opens).toBeGreaterThanOrEqual(start + DAY_MS);
      expect(opens).toBeLessThan(end + DAY_MS + HOUR_MS);
      expect(closes).toBe(opens + windowDays * DAY_MS);
      expect(dates.driveDate.getTime()).toBe(closes + 3 * DAY_MS);
      expect(dates.driveDate.getTime()).toBeGreaterThan(closes);
    }
  });

  it('reads the registration window from the policy setting, not a constant', async () => {
    await new PolicyRule({ key: 'registrationWindowDays', value: 5, scope: 'global', active: true }).save();

    await seedAll();

    for (const { dates } of await Drive.find().lean()) {
      expect(dates.registrationClosesAt.getTime() - dates.registrationOpensAt.getTime()).toBe(5 * DAY_MS);
    }
  });

  it('does not overwrite an edited drive', async () => {
    await seedAll();
    const drive = await Drive.findOne({ roleTitle: 'Associate Analyst' });
    const editedOpens = new Date('2027-01-10T04:30:00.000Z');
    drive.location = 'Delhi';
    drive.packageLpa = 9.5;
    drive.dates.registrationOpensAt = editedOpens;
    drive.targets[0].minCgpa = 8.2;
    await drive.save();
    _resetPolicyCacheForTests();

    await seedAll();

    const after = await Drive.findById(drive._id).lean();
    expect(after.location).toBe('Delhi');
    expect(after.packageLpa).toBe(9.5);
    expect(after.dates.registrationOpensAt.toISOString()).toBe(editedOpens.toISOString());
    expect(after.targets[0].minCgpa).toBe(8.2);
    expect(await Drive.countDocuments()).toBe(3);
  });

  it('writes no audit entries for companies or drives', async () => {
    await seedAll();

    expect(await AuditLog.countDocuments({ entityType: { $in: ['Company', 'Drive'] } })).toBe(0);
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
      profiles: { created: 0, existing: 4 },
      companies: { created: 0, existing: 5 },
      drives: { created: 0, existing: 3 },
    });
    expect(await collectionCounts()).toEqual(before);
    expect(await StudentProfile.countDocuments()).toBe(4);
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
    expect(await StudentProfile.countDocuments()).toBe(0);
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
