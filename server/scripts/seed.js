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
const Department = require('../src/models/Department');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const User = require('../src/models/User');
const { seedDefaultPolicy } = require('../src/services/policyService');
const { parseDateToUtc } = require('../src/utils/dates');

const BCRYPT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;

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

async function seedAll() {
  const password = readDemoPassword();

  const summary = {
    policyRules: newCounts(),
    categories: newCounts(),
    departments: newCounts(),
    programmes: newCounts(),
    sessions: newCounts(),
    users: newCounts(),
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

  for (const { name, department, category, durationSemesters } of PROGRAMMES) {
    const departmentId = departmentIds[department];
    await findOrCreate(
      Programme,
      { departmentId, name },
      () => ({ name, departmentId, categoryId: categoryIds[category], durationSemesters }),
      summary.programmes
    );
  }

  await findOrCreate(
    Session,
    { name: SESSION.name },
    () => ({
      ...SESSION,
      startDate: parseDateToUtc(SESSION.startDate),
      endDate: parseDateToUtc(SESSION.endDate),
    }),
    summary.sessions
  );

  for (const { name, email, role, department, category } of DEMO_USERS) {
    await findOrCreate(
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
