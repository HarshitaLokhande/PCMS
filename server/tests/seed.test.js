const request = require('supertest');
const app = require('../src/app');
const Category = require('../src/models/Category');
const AuditLog = require('../src/models/AuditLog');
const Application = require('../src/models/Application');
const Company = require('../src/models/Company');
const Department = require('../src/models/Department');
const Drive = require('../src/models/Drive');
const PolicyRule = require('../src/models/PolicyRule');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const StudentProfile = require('../src/models/StudentProfile');
const User = require('../src/models/User');
const InterviewRound = require('../src/models/InterviewRound');
const Panel = require('../src/models/Panel');
const QueueEntry = require('../src/models/QueueEntry');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const Debarment = require('../src/models/Debarment');
const InterviewExperience = require('../src/models/InterviewExperience');
const Offer = require('../src/models/Offer');
const TrainingSession = require('../src/models/TrainingSession');
const { SYSTEM_EMAIL } = require('../src/services/systemUser');
const { _resetPolicyCacheForTests } = require('../src/services/policyService');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { createUser } = require('./helpers/auth');
const { seedAll } = require('../scripts/seed');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');

const DEMO_PASSWORD = 'Demo-Seed-Pass-2026';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DEMO_USER_COUNT = 20;
const DEMO_PROFILE_COUNT = 12;
const DEMO_DRIVE_COUNT = 9;
const DEMO_COMPANY_COUNT = 7;
const FIXED_NOW = new Date('2026-11-10T10:00:00.000Z');

// Kept here on purpose so a change to the seed list is caught by this test.
const EXPECTED_USERS = [
  { email: 'admin@pcms.demo', role: 'admin', name: 'Dr. Meenal Kulkarni' },
  {
    email: 'po.tech@pcms.demo',
    role: 'po',
    name: 'Prof. Sanjay Bhosale',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'po.mgmt@pcms.demo',
    role: 'po',
    name: 'Prof. Kavita Nair',
    department: 'Management Studies',
    category: 'Management',
  },
  {
    email: 'coord1@pcms.demo',
    role: 'coordinator',
    name: 'Amit Pawar',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'coord2@pcms.demo',
    role: 'coordinator',
    name: 'Pooja Shinde',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'vol1@pcms.demo',
    role: 'volunteer',
    name: 'Rahul Gaikwad',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'vol2@pcms.demo',
    role: 'volunteer',
    name: 'Isha More',
    department: 'Information Technology',
    category: 'Technical',
  },
  { email: 'training@pcms.demo', role: 'training', name: 'Suresh Iyer' },
  {
    email: 'student1@pcms.demo',
    role: 'student',
    name: 'Aarav Kulkarni',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student2@pcms.demo',
    role: 'student',
    name: 'Neha Joshi',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student3@pcms.demo',
    role: 'student',
    name: 'Rohan Patil',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student4@pcms.demo',
    role: 'student',
    name: 'Sneha Deshmukh',
    department: 'Management Studies',
    category: 'Management',
  },
  {
    email: 'student5@pcms.demo',
    role: 'student',
    name: 'Karan Mehta',
    department: 'Management Studies',
    category: 'Management',
  },
  {
    email: 'student6@pcms.demo',
    role: 'student',
    name: 'Divya Rao',
    department: 'Management Studies',
    category: 'Management',
  },
  {
    email: 'student7@pcms.demo',
    role: 'student',
    name: 'Varun Singh',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student8@pcms.demo',
    role: 'student',
    name: 'Ananya Das',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student9@pcms.demo',
    role: 'student',
    name: 'Ishaan Verma',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student10@pcms.demo',
    role: 'student',
    name: 'Meera Kapoor',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    email: 'student11@pcms.demo',
    role: 'student',
    name: 'Arjun Nair',
    department: 'Management Studies',
    category: 'Management',
  },
  {
    email: 'student12@pcms.demo',
    role: 'student',
    name: 'Tanvi Joshi',
    department: 'Management Studies',
    category: 'Management',
  },
];

const EXPECTED_PROFILES = [
  { email: 'student1@pcms.demo', programme: 'B.Tech + M.Tech IT (5-year integrated)', enrollmentNo: 'IT21001', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student2@pcms.demo', programme: 'M.Tech IT (2-year)', enrollmentNo: 'IT22002', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student3@pcms.demo', programme: 'B.Tech + M.Tech IT (5-year integrated)', enrollmentNo: 'IT21003', verifiedBy: null },
  { email: 'student4@pcms.demo', programme: 'MBA (2-year)', enrollmentNo: 'MG22004', verifiedBy: 'po.mgmt@pcms.demo' },
  { email: 'student5@pcms.demo', programme: 'MBA (2-year)', enrollmentNo: 'MG22005', verifiedBy: 'po.mgmt@pcms.demo' },
  { email: 'student6@pcms.demo', programme: 'Integrated MBA (5-year)', enrollmentNo: 'MG21006', verifiedBy: 'po.mgmt@pcms.demo' },
  { email: 'student7@pcms.demo', programme: 'M.Tech IT (2-year)', enrollmentNo: 'IT22007', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student8@pcms.demo', programme: 'B.Tech + M.Tech IT (5-year integrated)', enrollmentNo: 'IT21008', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student9@pcms.demo', programme: 'M.Tech IT (2-year)', enrollmentNo: 'IT22009', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student10@pcms.demo', programme: 'B.Tech + M.Tech IT (5-year integrated)', enrollmentNo: 'IT21010', verifiedBy: 'po.tech@pcms.demo' },
  { email: 'student11@pcms.demo', programme: 'MBA (2-year)', enrollmentNo: 'MG22011', verifiedBy: 'po.mgmt@pcms.demo' },
  { email: 'student12@pcms.demo', programme: 'Integrated MBA (5-year)', enrollmentNo: 'MG21012', verifiedBy: 'po.mgmt@pcms.demo' },
];

const EXPECTED_PROGRAMMES = [
  { name: 'B.Tech + M.Tech IT (5-year integrated)', department: 'Information Technology', category: 'Technical', duration: 10, placementStart: 8 },
  { name: 'M.Tech IT (2-year)', department: 'Information Technology', category: 'Technical', duration: 4, placementStart: 2 },
  { name: 'MBA (2-year)', department: 'Management Studies', category: 'Management', duration: 4, placementStart: 2 },
  { name: 'Integrated MBA (5-year)', department: 'Management Studies', category: 'Management', duration: 10, placementStart: 8 },
];

const OPEN_ROLES = ['Software Engineer', 'Systems Engineer', 'Associate Analyst'];
const SHOWCASE_ROLE = 'Data Analyst';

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
    Application.init(),
    InterviewRound.init(),
    Panel.init(),
    QueueEntry.init(),
    CoordinatorAssignment.init(),
    Debarment.init(),
    InterviewExperience.init(),
    Offer.init(),
    TrainingSession.init(),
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
  users: await User.countDocuments({ email: { $ne: SYSTEM_EMAIL } }),
});

const firstRunSummary = {
  policyRules: { created: 16, existing: 0 },
  categories: { created: 2, existing: 0 },
  departments: { created: 2, existing: 0 },
  programmes: { created: 4, existing: 0 },
  sessions: { created: 1, existing: 0 },
  users: { created: DEMO_USER_COUNT, existing: 0 },
  profiles: { created: DEMO_PROFILE_COUNT, existing: 0 },
  companies: { created: DEMO_COMPANY_COUNT, existing: 0 },
  drives: { created: DEMO_DRIVE_COUNT, existing: 0 },
  assignments: { created: 3, existing: 0 },
  experiences: { created: 3, existing: 0 },
  trainingSessions: { created: 3, existing: 0 },
  skipped: [],
};

const secondRunSummary = {
  policyRules: { created: 0, existing: 16 },
  categories: { created: 0, existing: 2 },
  departments: { created: 0, existing: 2 },
  programmes: { created: 0, existing: 4 },
  sessions: { created: 0, existing: 1 },
  users: { created: 0, existing: DEMO_USER_COUNT },
  profiles: { created: 0, existing: DEMO_PROFILE_COUNT },
  companies: { created: 0, existing: DEMO_COMPANY_COUNT },
  drives: { created: 0, existing: DEMO_DRIVE_COUNT },
  assignments: { created: 0, existing: 3 },
  experiences: { created: 0, existing: 3 },
  trainingSessions: { created: 0, existing: 3 },
  skipped: [],
};

describe('first run', () => {
  it('creates 16 policy rules, 2 categories, 2 departments, 4 programmes, 1 session and 20 users', async () => {
    const summary = await seedAll(FIXED_NOW);

    expect(summary).toEqual(firstRunSummary);
    expect(await collectionCounts()).toEqual({
      policyRules: 16,
      categories: 2,
      departments: 2,
      programmes: 4,
      sessions: 1,
      users: DEMO_USER_COUNT,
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

  it('gives each demo user the right role, name, department and category', async () => {
    await seedAll();

    for (const expected of EXPECTED_USERS) {
      const user = await User.findOne({ email: expected.email }).populate('departmentId').populate('categoryId').lean();
      expect(user).not.toBeNull();
      expect(user.role).toBe(expected.role);
      expect(user.name).toBe(expected.name);
      expect(user.active).toBe(true);
      expect(user.departmentId?.name).toBe(expected.department);
      expect(user.categoryId?.name).toBe(expected.category);
    }
  });

  it('stores bcrypt hashes with 10 rounds, never the plain password', async () => {
    await seedAll();

    const users = await User.find({ email: /@pcms\.demo$/ }).select('+passwordHash').lean();
    expect(users).toHaveLength(DEMO_USER_COUNT);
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

  it('creates the twelve demo profiles for batch 2027 with the given marks and skills', async () => {
    await seedAll(FIXED_NOW);

    expect(await StudentProfile.countDocuments()).toBe(DEMO_PROFILE_COUNT);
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
    const { profile: s8 } = await loadProfile('student8@pcms.demo');
    expect(s8).toMatchObject({ cgpa: 8.9, verified: true });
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
    expect(numbers).toEqual([
      'IT21001',
      'IT21003',
      'IT21008',
      'IT21010',
      'IT22002',
      'IT22007',
      'IT22009',
      'MG21006',
      'MG21012',
      'MG22004',
      'MG22005',
      'MG22011',
    ]);
    for (const n of numbers) expect(n).toBe(n.toUpperCase());
  });

  it('writes no profile audit entries for the seeded profiles themselves', async () => {
    await seedAll();

    expect(
      await AuditLog.countDocuments({
        action: { $in: [AUDIT_ACTIONS.PROFILE_CREATED, AUDIT_ACTIONS.PROFILE_UPDATED, AUDIT_ACTIONS.DECLARATION_RECORDED] },
      })
    ).toBe(0);
  });

  it('a second run creates no profiles', async () => {
    await seedAll();
    _resetPolicyCacheForTests();

    const summary = await seedAll();

    expect(summary.profiles).toEqual({ created: 0, existing: DEMO_PROFILE_COUNT });
    expect(await StudentProfile.countDocuments()).toBe(DEMO_PROFILE_COUNT);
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
    expect(await StudentProfile.countDocuments()).toBe(DEMO_PROFILE_COUNT);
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
  const EXPECTED_COMPANIES = [
    'BrightWave Consulting',
    'DataBridge Analytics',
    'FinEdge Capital',
    'Kestrel Logistics',
    'Nimbus Cloud Systems',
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

  it('the first run creates 7 companies and 9 drives and leaves the earlier counts unchanged', async () => {
    const summary = await seedAll(FIXED_NOW);

    expect(summary.companies).toEqual({ created: DEMO_COMPANY_COUNT, existing: 0 });
    expect(summary.drives).toEqual({ created: DEMO_DRIVE_COUNT, existing: 0 });
    expect(summary).toMatchObject({
      policyRules: { created: 16, existing: 0 },
      categories: { created: 2, existing: 0 },
      departments: { created: 2, existing: 0 },
      programmes: { created: 4, existing: 0 },
      sessions: { created: 1, existing: 0 },
      users: { created: DEMO_USER_COUNT, existing: 0 },
      profiles: { created: DEMO_PROFILE_COUNT, existing: 0 },
    });
    expect(await collectionCounts()).toEqual({
      policyRules: 16,
      categories: 2,
      departments: 2,
      programmes: 4,
      sessions: 1,
      users: DEMO_USER_COUNT,
    });
    expect(await StudentProfile.countDocuments()).toBe(DEMO_PROFILE_COUNT);
    expect(await Company.countDocuments()).toBe(DEMO_COMPANY_COUNT);
    expect(await Drive.countDocuments()).toBe(DEMO_DRIVE_COUNT);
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

    expect(summary.companies).toEqual({ created: 0, existing: DEMO_COMPANY_COUNT });
    expect(summary.drives).toEqual({ created: 0, existing: DEMO_DRIVE_COUNT });
    expect(await Company.countDocuments()).toBe(DEMO_COMPANY_COUNT);
    expect(await Drive.countDocuments()).toBe(DEMO_DRIVE_COUNT);
  });

  it('finds an existing company by name ignoring case instead of adding a duplicate', async () => {
    await new Company({ name: 'technova SOLUTIONS', details: 'Added by hand' }).save();

    const summary = await seedAll(FIXED_NOW);

    expect(summary.companies).toEqual({ created: DEMO_COMPANY_COUNT - 1, existing: 1 });
    expect(await Company.countDocuments()).toBe(DEMO_COMPANY_COUNT);
    const kept = await Company.findOne({ name: 'technova SOLUTIONS' }).lean();
    expect(kept.details).toBe('Added by hand');
    const drive = await Drive.findOne({ roleTitle: 'Software Engineer' }).lean();
    expect(drive.companyId.toString()).toBe(kept._id.toString());
  });

  it('publishes the three open drives as Open in the 2026-27 session with a dress code and venue', async () => {
    await seedAll();

    const session = await Session.findOne({ name: '2026-27' }).lean();
    const drives = await Drive.find({ roleTitle: { $in: OPEN_ROLES } }).lean();
    expect(drives).toHaveLength(3);
    for (const drive of drives) {
      expect(drive.status).toBe('Open');
      expect(drive.criteriaLocked).toBe(true);
      expect(drive.publishedAt).toBeInstanceOf(Date);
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

  it('sets open-drive dates relative to now: opened 1 hour ago, closes in 3 days, drive date in 10 days', async () => {
    const now = new Date('2026-11-10T10:00:00.000Z');
    await seedAll(now);

    for (const roleTitle of OPEN_ROLES) {
      const drive = await Drive.findOne({ roleTitle }).lean();
      expect(drive.dates.registrationOpensAt.toISOString()).toBe(new Date(now.getTime() - HOUR_MS).toISOString());
      expect(drive.dates.registrationClosesAt.toISOString()).toBe(new Date(now.getTime() + 3 * DAY_MS).toISOString());
      expect(drive.dates.driveDate.toISOString()).toBe(new Date(now.getTime() + 10 * DAY_MS).toISOString());
    }
  });

  it('keeps open-drive close window at 3 days even when the policy window differs', async () => {
    await new PolicyRule({ key: 'registrationWindowDays', value: 5, scope: 'global', active: true }).save();
    const now = new Date('2026-11-10T10:00:00.000Z');

    await seedAll(now);

    for (const roleTitle of OPEN_ROLES) {
      const drive = await Drive.findOne({ roleTitle }).lean();
      expect(drive.dates.registrationClosesAt.getTime() - drive.dates.registrationOpensAt.getTime()).toBe(3 * DAY_MS + HOUR_MS);
    }
  });

  it('does not overwrite an edited open drive', async () => {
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
    expect(await Drive.countDocuments()).toBe(DEMO_DRIVE_COUNT);
  });

  it('writes drive lifecycle audit entries through the services, not for companies', async () => {
    await seedAll();

    expect(await AuditLog.countDocuments({ entityType: 'Company' })).toBe(0);
    expect(await AuditLog.countDocuments({ entityType: 'Drive', action: AUDIT_ACTIONS.DRIVE_CREATED })).toBeGreaterThan(0);
    expect(await AuditLog.countDocuments({ entityType: 'Drive', action: AUDIT_ACTIONS.DRIVE_PUBLISHED })).toBeGreaterThan(0);
  });
});

describe('relative dates and Draft refresh', () => {
  it('derives open and showcase dates from two different now values', async () => {
    const nowA = new Date('2026-11-01T06:00:00.000Z');
    await seedAll(nowA);
    const openA = await Drive.findOne({ roleTitle: 'Software Engineer' }).lean();
    const showcaseA = await Drive.findOne({ roleTitle: SHOWCASE_ROLE }).lean();
    expect(openA.dates.registrationOpensAt.toISOString()).toBe(new Date(nowA.getTime() - HOUR_MS).toISOString());
    expect(showcaseA.dates.registrationClosesAt.toISOString()).toBe(new Date(nowA.getTime() - DAY_MS).toISOString());
    expect(showcaseA.dates.driveDate.toISOString()).toBe(new Date(nowA.getTime() + 2 * DAY_MS).toISOString());

    await Promise.all([
      Application.deleteMany({}),
      QueueEntry.deleteMany({}),
      Panel.deleteMany({}),
      InterviewRound.deleteMany({}),
      Drive.deleteMany({}),
      AuditLog.collection.deleteMany({}),
    ]);
    _resetPolicyCacheForTests();

    const nowB = new Date('2026-12-15T18:30:00.000Z');
    await seedAll(nowB);
    const openB = await Drive.findOne({ roleTitle: 'Software Engineer' }).lean();
    const showcaseB = await Drive.findOne({ roleTitle: SHOWCASE_ROLE }).lean();
    expect(openB.dates.registrationOpensAt.toISOString()).toBe(new Date(nowB.getTime() - HOUR_MS).toISOString());
    expect(showcaseB.dates.registrationClosesAt.toISOString()).toBe(new Date(nowB.getTime() - DAY_MS).toISOString());
    expect(openA.dates.registrationOpensAt.toISOString()).not.toBe(openB.dates.registrationOpensAt.toISOString());
  });

  it('refreshes a matching Draft drive but leaves an edited Draft alone', async () => {
    const firstNow = new Date('2026-11-01T06:00:00.000Z');
    await seedAll(firstNow);

    const untouched = await Drive.findOne({ roleTitle: 'Software Engineer' });
    untouched.status = 'Draft';
    untouched.criteriaLocked = false;
    untouched.publishedAt = undefined;
    untouched.dates.registrationOpensAt = new Date('2026-01-01T00:00:00.000Z');
    untouched.dates.registrationClosesAt = new Date('2026-01-05T00:00:00.000Z');
    untouched.dates.driveDate = new Date('2026-01-10T00:00:00.000Z');
    await untouched.save();

    const edited = await Drive.findOne({ roleTitle: 'Associate Analyst' });
    edited.status = 'Draft';
    edited.criteriaLocked = false;
    edited.publishedAt = undefined;
    edited.location = 'Delhi';
    edited.dates.registrationOpensAt = new Date('2026-02-01T00:00:00.000Z');
    edited.dates.registrationClosesAt = new Date('2026-02-05T00:00:00.000Z');
    edited.dates.driveDate = new Date('2026-02-10T00:00:00.000Z');
    await edited.save();

    _resetPolicyCacheForTests();
    const secondNow = new Date('2026-11-20T12:00:00.000Z');
    await seedAll(secondNow);

    const refreshed = await Drive.findById(untouched._id).lean();
    expect(refreshed.status).toBe('Open');
    expect(refreshed.dates.registrationOpensAt.toISOString()).toBe(new Date(secondNow.getTime() - HOUR_MS).toISOString());
    expect(refreshed.dates.registrationClosesAt.toISOString()).toBe(new Date(secondNow.getTime() + 3 * DAY_MS).toISOString());
    expect(refreshed.dates.driveDate.toISOString()).toBe(new Date(secondNow.getTime() + 10 * DAY_MS).toISOString());

    const kept = await Drive.findById(edited._id).lean();
    expect(kept.status).toBe('Draft');
    expect(kept.location).toBe('Delhi');
    expect(kept.dates.registrationOpensAt.toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });

  it('renames a Demo-prefixed user but leaves a custom name alone', async () => {
    await seedAll();
    const user = await User.findOne({ email: 'coord1@pcms.demo' });
    user.name = 'Demo Coordinator 1';
    await user.save();
    const custom = await User.findOne({ email: 'coord2@pcms.demo' });
    custom.name = 'Custom Coordinator';
    await custom.save();

    await seedAll();

    expect((await User.findOne({ email: 'coord1@pcms.demo' }).lean()).name).toBe('Amit Pawar');
    expect((await User.findOne({ email: 'coord2@pcms.demo' }).lean()).name).toBe('Custom Coordinator');
  });
});

describe('showcase drive', () => {
  it('creates applications, a shortlist, a round and a queue with Ongoing / CalledToWaitingRoom / NotArrived', async () => {
    const now = new Date('2026-11-10T10:00:00.000Z');
    await seedAll(now);

    const company = await Company.findOne({ name: 'DataBridge Analytics' }).lean();
    const drive = await Drive.findOne({ companyId: company._id, roleTitle: SHOWCASE_ROLE }).lean();
    expect(drive).toMatchObject({ level: 'university', status: 'InProgress' });
    expect(drive.dates.registrationClosesAt.toISOString()).toBe(new Date(now.getTime() - DAY_MS).toISOString());
    expect(drive.dates.driveDate.toISOString()).toBe(new Date(now.getTime() + 2 * DAY_MS).toISOString());

    const applications = await Application.find({ driveId: drive._id }).lean();
    expect(applications).toHaveLength(4);
    const byEmail = Object.fromEntries(applications.map((row) => [row.profileSnapshot.email, row]));
    expect(byEmail['student1@pcms.demo'].eligibilityResult.status).toBe('Eligible');
    expect(byEmail['student7@pcms.demo'].eligibilityResult.status).toBe('Eligible');
    expect(byEmail['student8@pcms.demo'].eligibilityResult.status).toBe('Eligible');
    expect(byEmail['student3@pcms.demo'].eligibilityResult.status).toBe('RequiresReview');
    expect(byEmail['student3@pcms.demo'].review.status).toBe('Pending');
    expect(applications.filter((row) => row.status === 'Shortlisted' || row.status === 'InRound').length).toBe(3);
    expect(await Application.exists({ driveId: drive._id, 'profileSnapshot.email': 'student2@pcms.demo' })).toBeFalsy();

    expect(await InterviewRound.countDocuments({ driveId: drive._id })).toBe(1);
    const panel = await Panel.findOne({ driveId: drive._id }).lean();
    expect(panel).not.toBeNull();
    const vol1 = await User.findOne({ email: 'vol1@pcms.demo' }).lean();
    expect(panel.volunteerIds.map(String)).toContain(String(vol1._id));

    const entries = await QueueEntry.find({ driveId: drive._id }).sort({ position: 1, _id: 1 }).lean();
    expect(entries).toHaveLength(3);
    expect(entries.map((row) => row.status)).toEqual(['Ongoing', 'CalledToWaitingRoom', 'NotArrived']);

    expect(await AuditLog.countDocuments({ entityType: 'Application' })).toBeGreaterThan(0);
    expect(await AuditLog.countDocuments({ entityType: 'QueueEntry' })).toBeGreaterThan(0);
  });

  // D322: optional liveDriveStart pins showcase driveDate and round dateTime only.
  it('uses liveDriveStart for the showcase drive date and round when provided', async () => {
    const liveDriveStart = new Date('2026-12-02T08:30:00.000Z');
    await seedAll(FIXED_NOW, { liveDriveStart });

    const company = await Company.findOne({ name: 'DataBridge Analytics' }).lean();
    const drive = await Drive.findOne({ companyId: company._id, roleTitle: SHOWCASE_ROLE }).lean();
    expect(drive.dates.driveDate.toISOString()).toBe(liveDriveStart.toISOString());
    expect(drive.dates.registrationClosesAt.toISOString()).toBe(
      new Date(FIXED_NOW.getTime() - DAY_MS).toISOString()
    );

    const round = await InterviewRound.findOne({ driveId: drive._id }).lean();
    expect(round.dateTime.toISOString()).toBe(liveDriveStart.toISOString());
  });

  it('keeps showcase drive date at now plus 2 days without liveDriveStart', async () => {
    await seedAll(FIXED_NOW);

    const company = await Company.findOne({ name: 'DataBridge Analytics' }).lean();
    const drive = await Drive.findOne({ companyId: company._id, roleTitle: SHOWCASE_ROLE }).lean();
    expect(drive.dates.driveDate.toISOString()).toBe(
      new Date(FIXED_NOW.getTime() + 2 * DAY_MS).toISOString()
    );

    const round = await InterviewRound.findOne({ driveId: drive._id }).lean();
    expect(round.dateTime.toISOString()).toBe(new Date(FIXED_NOW.getTime() + 2 * DAY_MS).toISOString());
  });

  it('stores panel rooms as room numbers only', async () => {
    await seedAll(FIXED_NOW);

    const byName = Object.fromEntries(
      (await Panel.find({}).lean()).map((panel) => [panel.name, panel.room])
    );
    expect(byName['Panel A']).toBe('101');
    expect(byName['Panel B']).toBe('201');
    expect(byName['Panel C']).toBe('105');
  });

  it('a second run creates no new showcase applications or queue entries', async () => {
    await seedAll();
    const before = {
      applications: await Application.countDocuments(),
      rounds: await InterviewRound.countDocuments(),
      panels: await Panel.countDocuments(),
      entries: await QueueEntry.countDocuments(),
    };
    _resetPolicyCacheForTests();

    const summary = await seedAll();

    expect(summary.drives).toEqual({ created: 0, existing: DEMO_DRIVE_COUNT });
    expect(await Application.countDocuments()).toBe(before.applications);
    expect(await InterviewRound.countDocuments()).toBe(before.rounds);
    expect(await Panel.countDocuments()).toBe(before.panels);
    expect(await QueueEntry.countDocuments()).toBe(before.entries);
  });
});

describe('D320 fuller demo set', () => {
  const userId = async (email) => (await User.findOne({ email }).lean())._id;

  const isPlaced = async (email) => {
    const studentId = await userId(email);
    return Boolean(
      await Offer.exists({
        studentId,
        type: { $in: ['fulltime', 'ppo'] },
        status: { $ne: 'CancelledByCompany' },
      })
    );
  };

  it('seeds drive counts by status for a fixed now', async () => {
    await seedAll(FIXED_NOW);

    const counts = Object.fromEntries(
      await Promise.all(
        ['Draft', 'Open', 'Closed', 'InProgress', 'Completed'].map(async (status) => [
          status,
          await Drive.countDocuments({ status }),
        ])
      )
    );
    expect(counts).toEqual({ Draft: 1, Open: 4, Closed: 1, InProgress: 1, Completed: 2 });
    expect(await Drive.countDocuments()).toBe(DEMO_DRIVE_COUNT);
  });

  it('places students 5, 6 and 9 only among the free-demo set', async () => {
    await seedAll(FIXED_NOW);

    expect(await isPlaced('student5@pcms.demo')).toBe(true);
    expect(await isPlaced('student6@pcms.demo')).toBe(true);
    expect(await isPlaced('student9@pcms.demo')).toBe(true);
    for (const email of [
      'student1@pcms.demo',
      'student2@pcms.demo',
      'student3@pcms.demo',
      'student4@pcms.demo',
      'student7@pcms.demo',
      'student8@pcms.demo',
      'student10@pcms.demo',
    ]) {
      expect(await isPlaced(email)).toBe(false);
    }
  });

  it('keeps one Proposed debarment for student11', async () => {
    await seedAll(FIXED_NOW);

    const studentId = await userId('student11@pcms.demo');
    const rows = await Debarment.find({ studentId }).lean();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('Proposed');
    expect(rows[0].reason).toBe('withdrawal');
  });

  it('creates three experiences (two approved, one pending)', async () => {
    await seedAll(FIXED_NOW);

    expect(await InterviewExperience.countDocuments()).toBe(3);
    expect(await InterviewExperience.countDocuments({ moderationStatus: 'Approved' })).toBe(2);
    expect(await InterviewExperience.countDocuments({ moderationStatus: 'Pending' })).toBe(1);
  });

  it('creates three training sessions and registers students 1 and 4 on an upcoming one', async () => {
    await seedAll(FIXED_NOW);

    expect(await TrainingSession.countDocuments()).toBe(3);
    const upcoming = await TrainingSession.findOne({ title: 'Aptitude Booster Session' }).lean();
    expect(upcoming).not.toBeNull();
    const ids = (upcoming.attendees || []).map((row) => String(row.userId));
    expect(ids).toEqual(
      expect.arrayContaining([
        String(await userId('student1@pcms.demo')),
        String(await userId('student4@pcms.demo')),
      ])
    );
  });

  it('assigns coord1 to DataBridge and FinEdge and coord2 to TechNova', async () => {
    await seedAll(FIXED_NOW);

    const loadDrive = async (companyName, roleTitle) => {
      const company = await Company.findOne({ name: companyName }).lean();
      return Drive.findOne({ companyId: company._id, roleTitle }).lean();
    };

    const dataBridge = await loadDrive('DataBridge Analytics', 'Data Analyst');
    const finEdge = await loadDrive('FinEdge Capital', 'Associate Analyst');
    const techNova = await loadDrive('TechNova Solutions', 'Software Engineer');
    const coord1 = await userId('coord1@pcms.demo');
    const coord2 = await userId('coord2@pcms.demo');

    expect(await CoordinatorAssignment.exists({ userId: coord1, driveId: dataBridge._id, active: true })).toBeTruthy();
    expect(await CoordinatorAssignment.exists({ userId: coord1, driveId: finEdge._id, active: true })).toBeTruthy();
    expect(await CoordinatorAssignment.exists({ userId: coord2, driveId: techNova._id, active: true })).toBeTruthy();
  });

  it('a second run creates nothing new for the D320 extras', async () => {
    await seedAll(FIXED_NOW);
    const before = {
      companies: await Company.countDocuments(),
      drives: await Drive.countDocuments(),
      offers: await Offer.countDocuments(),
      debarments: await Debarment.countDocuments(),
      experiences: await InterviewExperience.countDocuments(),
      training: await TrainingSession.countDocuments(),
      assignments: await CoordinatorAssignment.countDocuments(),
    };
    _resetPolicyCacheForTests();

    const summary = await seedAll(FIXED_NOW);

    expect(summary.skipped).toEqual([]);
    expect(summary.companies).toEqual({ created: 0, existing: DEMO_COMPANY_COUNT });
    expect(summary.drives).toEqual({ created: 0, existing: DEMO_DRIVE_COUNT });
    expect(summary.assignments).toEqual({ created: 0, existing: 3 });
    expect(summary.experiences).toEqual({ created: 0, existing: 3 });
    expect(summary.trainingSessions).toEqual({ created: 0, existing: 3 });
    expect(await Company.countDocuments()).toBe(before.companies);
    expect(await Drive.countDocuments()).toBe(before.drives);
    expect(await Offer.countDocuments()).toBe(before.offers);
    expect(await Debarment.countDocuments()).toBe(before.debarments);
    expect(await InterviewExperience.countDocuments()).toBe(before.experiences);
    expect(await TrainingSession.countDocuments()).toBe(before.training);
    expect(await CoordinatorAssignment.countDocuments()).toBe(before.assignments);
  });
});

describe('login', () => {
  it('every demo user logs in through POST /api/auth/login and gets the right role', async () => {
    await seedAll(FIXED_NOW);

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
    await seedAll(FIXED_NOW);
    const before = await collectionCounts();
    const beforeApps = await Application.countDocuments();
    const beforeEntries = await QueueEntry.countDocuments();
    _resetPolicyCacheForTests();

    const summary = await seedAll(FIXED_NOW);

    expect(summary).toEqual(secondRunSummary);
    expect(await collectionCounts()).toEqual(before);
    expect(await StudentProfile.countDocuments()).toBe(DEMO_PROFILE_COUNT);
    expect(await Application.countDocuments()).toBe(beforeApps);
    expect(await QueueEntry.countDocuments()).toBe(beforeEntries);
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
    expect(await User.countDocuments({ email: { $ne: SYSTEM_EMAIL } })).toBe(DEMO_USER_COUNT + 1);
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
    expect(await User.countDocuments({ email: { $ne: SYSTEM_EMAIL } })).toBe(0);
    expect(await PolicyRule.countDocuments()).toBe(0);
  });

  it('the error message never contains the password', async () => {
    process.env.SEED_DEMO_PASSWORD = 'abc1234';

    const err = await seedAll().catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err.message).not.toContain('abc1234');
  });
});
