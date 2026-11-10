// Idempotent seed (D9, D20, D34): inserts only what is missing, never overwrites
// existing records, edits or passwords, and saves through the models so hooks run.

const logger = require('../src/utils/logger');

if (require.main === module) {
  try {
    require('../src/config/env');
  } catch (err) {
    logger.error(`Configuration error: ${err.message}`);
    process.exit(1);
  }
}

const bcrypt = require('bcryptjs');
const Category = require('../src/models/Category');
const Company = require('../src/models/Company');
const Department = require('../src/models/Department');
const Drive = require('../src/models/Drive');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const StudentProfile = require('../src/models/StudentProfile');
const User = require('../src/models/User');
const { getPolicy, seedDefaultPolicy } = require('../src/services/policyService');
const { parseDateToUtc } = require('../src/utils/dates');
const { escapeRegex } = require('../src/utils/escapeRegex');

const BCRYPT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DRIVE_DATE_AFTER_CLOSE_DAYS = 3;

const CATEGORIES = ['Technical', 'Management'];

const DEPARTMENTS = ['Information Technology', 'Management Studies'];

// placementStartsAfterSemester is left to the model default (durationSemesters - 2).
const PROGRAMMES = [
  {
    name: 'B.Tech + M.Tech IT (5-year integrated)',
    department: 'Information Technology',
    category: 'Technical',
    durationSemesters: 10,
  },
  { name: 'M.Tech IT (2-year)', department: 'Information Technology', category: 'Technical', durationSemesters: 4 },
  { name: 'MBA (2-year)', department: 'Management Studies', category: 'Management', durationSemesters: 4 },
  {
    name: 'Integrated MBA (5-year)',
    department: 'Management Studies',
    category: 'Management',
    durationSemesters: 10,
  },
];

// Date-only values are read as midnight IST and stored in UTC (AGENTS rule 15, D38).
const SESSION = {
  name: '2026-27',
  eligibleBatches: [2027],
  startDate: '2026-07-01',
  endDate: '2027-06-30',
  guidelinesVersion: 'CPC 2026-27',
};

const DEMO_USERS = [
  { name: 'Demo Admin', email: 'admin@pcms.demo', role: 'admin' },
  {
    name: 'Demo PO Technical',
    email: 'po.tech@pcms.demo',
    role: 'po',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    name: 'Demo PO Management',
    email: 'po.mgmt@pcms.demo',
    role: 'po',
    department: 'Management Studies',
    category: 'Management',
  },
  { name: 'Demo Coordinator 1', email: 'coord1@pcms.demo', role: 'coordinator', department: 'Information Technology' },
  { name: 'Demo Coordinator 2', email: 'coord2@pcms.demo', role: 'coordinator', department: 'Information Technology' },
  { name: 'Demo Volunteer 1', email: 'vol1@pcms.demo', role: 'volunteer', department: 'Information Technology' },
  { name: 'Demo Volunteer 2', email: 'vol2@pcms.demo', role: 'volunteer', department: 'Information Technology' },
  { name: 'Demo Training Officer', email: 'training@pcms.demo', role: 'training' },
  { name: 'Demo Student 1', email: 'student1@pcms.demo', role: 'student' },
  { name: 'Demo Student 2', email: 'student2@pcms.demo', role: 'student' },
  { name: 'Demo Student 3', email: 'student3@pcms.demo', role: 'student' },
  { name: 'Demo Student 4', email: 'student4@pcms.demo', role: 'student' },
];

// Department and category come from the programme (D50). verifiedBy is the PO's email.
const DEMO_PROFILES = [
  {
    email: 'student1@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21001',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 8.4,
    tenthPercent: 88.5,
    twelfthPercent: 85.2,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['JavaScript', 'React', 'Node.js'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student2@pcms.demo',
    programme: 'M.Tech IT (2-year)',
    enrollmentNo: 'IT22002',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 6.9,
    tenthPercent: 72,
    twelfthPercent: 70,
    activeBacklogs: 1,
    clearedBacklogs: 2,
    skills: ['Python', 'SQL'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student3@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21003',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 7.8,
    tenthPercent: 80,
    twelfthPercent: 78,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Java'],
    verifiedBy: null,
  },
  {
    email: 'student4@pcms.demo',
    programme: 'MBA (2-year)',
    enrollmentNo: 'MG22004',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.1,
    tenthPercent: 84,
    twelfthPercent: 82,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Excel', 'Marketing'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
];

const DEMO_COMPANIES = [
  {
    name: 'TechNova Solutions',
    details: 'Product engineering company building web and cloud platforms.',
    contacts: [{ name: 'Priya Sharma', email: 'hr@technova.example', phone: '+91 20 4000 1001' }],
  },
  {
    name: 'DataBridge Analytics',
    details: 'Data engineering and business intelligence consultancy.',
    contacts: [{ name: 'Rahul Mehta', email: 'careers@databridge.example', phone: '+91 22 4000 1002' }],
  },
  {
    name: 'FinEdge Capital',
    details: 'Investment and financial services firm.',
    contacts: [{ name: 'Anita Desai', email: 'campus@finedge.example', phone: '+91 22 4000 1003' }],
  },
  {
    name: 'BrightWave Consulting',
    details: 'Management and strategy consulting firm.',
    contacts: [{ name: 'Vikram Rao', email: 'talent@brightwave.example', phone: '+91 80 4000 1004' }],
  },
  {
    name: 'Orbit Aerospace',
    details: 'Satellite systems and aerospace engineering company.',
    contacts: [{ name: 'Meera Iyer', email: 'hiring@orbitaero.example', phone: '+91 80 4000 1005' }],
  },
];

// D90: a normal department drive, a dream university drive and a cross-category
// university drive (demo scenario 10). Department and category come from each programme.
const DEMO_DRIVES = [
  {
    company: 'TechNova Solutions',
    roleTitle: 'Software Engineer',
    level: 'department',
    ownerDepartment: 'Information Technology',
    createdBy: 'po.tech@pcms.demo',
    isDream: false,
    packageLpa: 6,
    location: 'Pune',
    requiredSkills: ['JavaScript', 'Node.js'],
    instructions: { dressCode: 'Business formals', venue: 'IT Department Seminar Hall' },
    targets: [
      { programme: 'M.Tech IT (2-year)', yearOfPassing: 2027, minCgpa: 7, minTenth: 60, minTwelfth: 60, maxActiveBacklogs: 0 },
      {
        programme: 'B.Tech + M.Tech IT (5-year integrated)',
        yearOfPassing: 2027,
        minCgpa: 7.5,
        minTenth: 65,
        minTwelfth: 65,
        maxActiveBacklogs: 0,
      },
    ],
  },
  {
    company: 'Orbit Aerospace',
    roleTitle: 'Systems Engineer',
    level: 'university',
    createdBy: 'admin@pcms.demo',
    isDream: true,
    packageLpa: 24,
    location: 'Bengaluru',
    instructions: { dressCode: 'Business formals', venue: 'Central Placement Auditorium' },
    targets: PROGRAMMES.map(({ name }) => ({ programme: name, yearOfPassing: 2027, minCgpa: 6.5 })),
  },
  {
    company: 'FinEdge Capital',
    roleTitle: 'Associate Analyst',
    level: 'university',
    createdBy: 'admin@pcms.demo',
    isDream: false,
    packageLpa: 8,
    location: 'Mumbai',
    instructions: { dressCode: 'Business formals', venue: 'Management Block Conference Room' },
    targets: [
      { programme: 'M.Tech IT (2-year)', yearOfPassing: 2027, minCgpa: 7.0, minTenth: 60, minTwelfth: 60 },
      {
        programme: 'B.Tech + M.Tech IT (5-year integrated)',
        yearOfPassing: 2027,
        minCgpa: 7.0,
        minTenth: 65,
        minTwelfth: 65,
      },
      { programme: 'MBA (2-year)', yearOfPassing: 2027, minCgpa: 6.5, minTenth: 55, minTwelfth: 55, maxActiveBacklogs: 1 },
      {
        programme: 'Integrated MBA (5-year)',
        yearOfPassing: 2027,
        minCgpa: 6.5,
        minTenth: 55,
        minTwelfth: 55,
        maxActiveBacklogs: 1,
      },
    ],
  },
];

function readDemoPassword() {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (password === undefined || password.trim() === '') {
    throw new Error(
      `SEED_DEMO_PASSWORD is not set. Add it to server/.env (at least ${MIN_PASSWORD_LENGTH} characters) before seeding.`
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_DEMO_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }
  return password;
}

// Loads the record matching `filter`, or saves a new one built from `build()`.
async function findOrCreate(Model, filter, build, counts) {
  const existing = await Model.findOne(filter);
  if (existing) {
    counts.existing += 1;
    return existing;
  }
  const doc = new Model(await build());
  await doc.save();
  counts.created += 1;
  return doc;
}

const newCounts = () => ({ created: 0, existing: 0 });

const exactNameIgnoringCase = (name) => new RegExp(`^${escapeRegex(name)}$`, 'i');

// Opens one day after the run (rounded up to a whole UTC hour) and closes after the
// registrationWindowDays setting (AGENTS rule 3).
async function demoDriveDates(now) {
  const { registrationWindowDays } = await getPolicy();
  if (typeof registrationWindowDays !== 'number' || !Number.isFinite(registrationWindowDays)) {
    throw new Error('The registrationWindowDays policy setting is missing');
  }
  const registrationOpensAt = new Date(Math.ceil((now.getTime() + DAY_MS) / HOUR_MS) * HOUR_MS);
  const registrationClosesAt = new Date(registrationOpensAt.getTime() + registrationWindowDays * DAY_MS);
  const driveDate = new Date(registrationClosesAt.getTime() + DRIVE_DATE_AFTER_CLOSE_DAYS * DAY_MS);
  return { registrationOpensAt, registrationClosesAt, driveDate };
}

async function seedAll() {
  const password = readDemoPassword();

  const summary = {
    policyRules: newCounts(),
    categories: newCounts(),
    departments: newCounts(),
    programmes: newCounts(),
    sessions: newCounts(),
    users: newCounts(),
    profiles: newCounts(),
    companies: newCounts(),
    drives: newCounts(),
  };

  const policy = await seedDefaultPolicy();
  summary.policyRules = { created: policy.inserted, existing: policy.skipped };

  const categoryIds = {};
  for (const name of CATEGORIES) {
    const doc = await findOrCreate(Category, { name }, () => ({ name }), summary.categories);
    categoryIds[name] = doc._id;
  }

  const departmentIds = {};
  for (const name of DEPARTMENTS) {
    const doc = await findOrCreate(Department, { name }, () => ({ name }), summary.departments);
    departmentIds[name] = doc._id;
  }

  const programmes = {};
  for (const { name, department, category, durationSemesters } of PROGRAMMES) {
    const departmentId = departmentIds[department];
    programmes[name] = await findOrCreate(
      Programme,
      { departmentId, name },
      () => ({ name, departmentId, categoryId: categoryIds[category], durationSemesters }),
      summary.programmes
    );
  }

  const session = await findOrCreate(
    Session,
    { name: SESSION.name },
    () => ({
      ...SESSION,
      startDate: parseDateToUtc(SESSION.startDate),
      endDate: parseDateToUtc(SESSION.endDate),
    }),
    summary.sessions
  );

  const users = {};
  for (const { name, email, role, department, category } of DEMO_USERS) {
    users[email] = await findOrCreate(
      User,
      { email },
      async () => ({
        name,
        email,
        role,
        passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
        departmentId: department ? departmentIds[department] : undefined,
        categoryId: category ? categoryIds[category] : undefined,
        active: true,
      }),
      summary.users
    );
  }

  const now = new Date();
  for (const { email, programme, verifiedBy, ...values } of DEMO_PROFILES) {
    const user = users[email];
    const { _id: programmeId, departmentId, categoryId } = programmes[programme];
    const profile = await findOrCreate(
      StudentProfile,
      { userId: user._id },
      () => ({
        ...values,
        userId: user._id,
        programmeId,
        departmentId,
        categoryId,
        verified: Boolean(verifiedBy),
        verifiedBy: verifiedBy ? users[verifiedBy]._id : undefined,
        verifiedAt: verifiedBy ? now : undefined,
        declaration: { sessionId: session._id, choice: 'agree', at: now },
      }),
      summary.profiles
    );

    if (!user.departmentId || !user.categoryId) {
      if (!user.departmentId) user.departmentId = profile.departmentId;
      if (!user.categoryId) user.categoryId = profile.categoryId;
      await user.save();
    }
  }

  const companies = {};
  for (const { name, details, contacts } of DEMO_COMPANIES) {
    companies[name] = await findOrCreate(
      Company,
      { name: exactNameIgnoringCase(name) },
      () => ({ name, details, contacts }),
      summary.companies
    );
  }

  const dates = await demoDriveDates(now);
  for (const { company, ownerDepartment, createdBy, targets, ...values } of DEMO_DRIVES) {
    const companyId = companies[company]._id;
    await findOrCreate(
      Drive,
      { companyId, sessionId: session._id, roleTitle: values.roleTitle },
      () => ({
        ...values,
        companyId,
        sessionId: session._id,
        ownerDepartmentId: ownerDepartment ? departmentIds[ownerDepartment] : undefined,
        createdBy: users[createdBy]._id,
        status: 'Draft',
        criteriaLocked: false,
        dates,
        targets: targets.map(({ programme, ...criteria }) => {
          const { _id: programmeId, departmentId, categoryId } = programmes[programme];
          return { ...criteria, programmeId, departmentId, categoryId };
        }),
      }),
      summary.drives
    );
  }

  return summary;
}

function printSummary(summary) {
  for (const [type, { created, existing }] of Object.entries(summary)) {
    logger.info(`${type}: ${created} created, ${existing} already present.`);
  }
}

async function main() {
  const { connectDB, disconnectDB } = require('../src/config/db');
  let exitCode = 0;
  try {
    readDemoPassword();
    await connectDB();
    printSummary(await seedAll());
  } catch (err) {
    logger.error(`Seed failed: ${err.message}`);
    exitCode = 1;
  } finally {
    await disconnectDB().catch(() => {});
  }
  process.exit(exitCode);
}

if (require.main === module) {
  main();
}

module.exports = { seedAll };
