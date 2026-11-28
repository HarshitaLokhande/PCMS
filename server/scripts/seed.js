// Idempotent seed (D9, D20, D34, D90, D292–D294): inserts only what is missing,
// refreshes untouched Draft demo drives, never overwrites edited records or passwords,
// and runs showcase actions through services so history and audit entries exist.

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
const Application = require('../src/models/Application');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const QueueEntry = require('../src/models/QueueEntry');
const { getPolicy, seedDefaultPolicy } = require('../src/services/policyService');
const { createDrive, updateDrive } = require('../src/services/driveService');
const { publish, closeIfExpired } = require('../src/services/driveLifecycleService');
const { apply } = require('../src/services/applicationService');
const { changeStatus } = require('../src/services/applicationResultService');
const { createAssignment } = require('../src/services/assignmentService');
const { createRound, createPanel } = require('../src/services/interviewService');
const { addEntries, updateStatus } = require('../src/services/queueService');
const { getSystemUserId } = require('../src/services/systemUser');
const { AppError } = require('../src/utils/AppError');
const { parseDateToUtc } = require('../src/utils/dates');
const { escapeRegex } = require('../src/utils/escapeRegex');

const BCRYPT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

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

// Fixed session calendar (kept on purpose). Date-only values are midnight IST → UTC (rule 15, D38).
const SESSION = {
  name: '2026-27',
  eligibleBatches: [2027],
  startDate: '2026-07-01',
  endDate: '2027-06-30',
  guidelinesVersion: 'CPC 2026-27',
};

const DEMO_USERS = [
  { name: 'Dr. Meenal Kulkarni', email: 'admin@pcms.demo', role: 'admin' },
  {
    name: 'Prof. Sanjay Bhosale',
    email: 'po.tech@pcms.demo',
    role: 'po',
    department: 'Information Technology',
    category: 'Technical',
  },
  {
    name: 'Prof. Kavita Nair',
    email: 'po.mgmt@pcms.demo',
    role: 'po',
    department: 'Management Studies',
    category: 'Management',
  },
  { name: 'Amit Pawar', email: 'coord1@pcms.demo', role: 'coordinator', department: 'Information Technology' },
  { name: 'Pooja Shinde', email: 'coord2@pcms.demo', role: 'coordinator', department: 'Information Technology' },
  { name: 'Rahul Gaikwad', email: 'vol1@pcms.demo', role: 'volunteer', department: 'Information Technology' },
  { name: 'Isha More', email: 'vol2@pcms.demo', role: 'volunteer', department: 'Information Technology' },
  { name: 'Suresh Iyer', email: 'training@pcms.demo', role: 'training' },
  { name: 'Aarav Kulkarni', email: 'student1@pcms.demo', role: 'student' },
  { name: 'Neha Joshi', email: 'student2@pcms.demo', role: 'student' },
  { name: 'Rohan Patil', email: 'student3@pcms.demo', role: 'student' },
  { name: 'Sneha Deshmukh', email: 'student4@pcms.demo', role: 'student' },
  { name: 'Karan Mehta', email: 'student5@pcms.demo', role: 'student' },
  { name: 'Divya Rao', email: 'student6@pcms.demo', role: 'student' },
  { name: 'Varun Singh', email: 'student7@pcms.demo', role: 'student' },
  { name: 'Ananya Das', email: 'student8@pcms.demo', role: 'student' },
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
  {
    email: 'student5@pcms.demo',
    programme: 'MBA (2-year)',
    enrollmentNo: 'MG22005',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.0,
    tenthPercent: 82,
    twelfthPercent: 80,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Finance', 'Excel'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
  {
    email: 'student6@pcms.demo',
    programme: 'Integrated MBA (5-year)',
    enrollmentNo: 'MG21006',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 7.9,
    tenthPercent: 81,
    twelfthPercent: 79,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Strategy', 'Communication'],
    verifiedBy: 'po.mgmt@pcms.demo',
  },
  {
    email: 'student7@pcms.demo',
    programme: 'M.Tech IT (2-year)',
    enrollmentNo: 'IT22007',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.2,
    tenthPercent: 86,
    twelfthPercent: 84,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Python', 'Machine Learning'],
    verifiedBy: 'po.tech@pcms.demo',
  },
  {
    email: 'student8@pcms.demo',
    programme: 'B.Tech + M.Tech IT (5-year integrated)',
    enrollmentNo: 'IT21008',
    batch: 2027,
    completedSemesters: 8,
    cgpa: 8.9,
    tenthPercent: 91,
    twelfthPercent: 89,
    activeBacklogs: 0,
    clearedBacklogs: 0,
    skills: ['Java', 'Data Structures', 'SQL'],
    verifiedBy: 'po.tech@pcms.demo',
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

// D90 / D292: three open demo drives (published). Department and category come from each programme.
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

const SHOWCASE = {
  company: 'DataBridge Analytics',
  roleTitle: 'Data Analyst',
  level: 'university',
  isDream: false,
  packageLpa: 10,
  location: 'Pune',
  requiredSkills: ['SQL', 'Python', 'Excel'],
  instructions: { dressCode: 'Business formals', venue: 'Data Lab 2' },
  // Criteria make student2 Not Eligible (CGPA / backlogs) while student3 stays Requires Review.
  targets: [
    {
      programme: 'M.Tech IT (2-year)',
      yearOfPassing: 2027,
      minCgpa: 7.5,
      minTenth: 60,
      minTwelfth: 60,
      maxActiveBacklogs: 0,
    },
    {
      programme: 'B.Tech + M.Tech IT (5-year integrated)',
      yearOfPassing: 2027,
      minCgpa: 7.5,
      minTenth: 65,
      minTwelfth: 65,
      maxActiveBacklogs: 0,
    },
  ],
  applicants: [
    { email: 'student1@pcms.demo', expect: 'Eligible' },
    { email: 'student2@pcms.demo', expect: 'NotEligible' },
    { email: 'student3@pcms.demo', expect: 'RequiresReview' },
    { email: 'student7@pcms.demo', expect: 'Eligible' },
    { email: 'student8@pcms.demo', expect: 'Eligible' },
  ],
  // D295: shortlist and queue use student1, student8, student7; student3 stays pending review.
  shortlistEmails: ['student1@pcms.demo', 'student8@pcms.demo', 'student7@pcms.demo'],
  queueEmails: ['student1@pcms.demo', 'student8@pcms.demo', 'student7@pcms.demo'],
  roundName: 'Technical Interview',
  panelName: 'Panel A',
  panelRoom: 'Room 101',
};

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

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

function toActor(user) {
  return {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    departmentId: user.departmentId ? String(user.departmentId) : null,
    categoryId: user.categoryId ? String(user.categoryId) : null,
  };
}

// D292: open drives — registration opened 1 hour ago, closes in 3 days, drive date in 10 days.
function openDriveDates(now) {
  return {
    registrationOpensAt: new Date(now.getTime() - HOUR_MS),
    registrationClosesAt: new Date(now.getTime() + 3 * DAY_MS),
    driveDate: new Date(now.getTime() + 10 * DAY_MS),
  };
}

// D292 / D294: showcase — registration already closed yesterday, drive date in 2 days.
function showcaseDriveDates(now) {
  return {
    registrationOpensAt: new Date(now.getTime() - 5 * DAY_MS),
    registrationClosesAt: new Date(now.getTime() - 1 * DAY_MS),
    driveDate: new Date(now.getTime() + 2 * DAY_MS),
  };
}

function listEqual(a = [], b = []) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function criteriaEqual(stored, expected) {
  const fields = ['minCgpa', 'minTenth', 'minTwelfth', 'maxActiveBacklogs'];
  return fields.every((field) => (stored[field] ?? null) === (expected[field] ?? null));
}

function driveMatchesTemplate(drive, template, programmesById) {
  if (drive.level !== template.level) return false;
  if (Boolean(drive.isDream) !== Boolean(template.isDream)) return false;
  if ((drive.location ?? '') !== (template.location ?? '')) return false;
  if ((drive.packageLpa ?? null) !== (template.packageLpa ?? null)) return false;
  if (!listEqual(drive.requiredSkills || [], template.requiredSkills || [])) return false;
  if ((drive.targets || []).length !== template.targets.length) return false;

  for (let i = 0; i < template.targets.length; i += 1) {
    const stored = drive.targets[i];
    const expected = template.targets[i];
    const programme = programmesById.get(String(stored.programmeId));
    if (!programme || programme.name !== expected.programme) return false;
    if (stored.yearOfPassing !== expected.yearOfPassing) return false;
    if (!criteriaEqual(stored, expected)) return false;
  }
  return true;
}

function resolveTargetInputs(targets, programmes) {
  return targets.map(({ programme, ...criteria }) => ({
    programmeId: programmes[programme]._id,
    ...criteria,
  }));
}

async function ensureDemoUser(spec, password, departmentIds, categoryIds, counts) {
  const existing = await User.findOne({ email: spec.email }).select('+passwordHash');
  if (!existing) {
    const doc = new User({
      name: spec.name,
      email: spec.email,
      role: spec.role,
      passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
      departmentId: spec.department ? departmentIds[spec.department] : undefined,
      categoryId: spec.category ? categoryIds[spec.category] : undefined,
      active: true,
    });
    await doc.save();
    counts.created += 1;
    return doc;
  }

  counts.existing += 1;
  // D293: rename only when the stored name still starts with "Demo ".
  if (typeof existing.name === 'string' && existing.name.startsWith('Demo ') && existing.name !== spec.name) {
    existing.name = spec.name;
    await existing.save();
  }
  return existing;
}

async function ensureOpenDrive(template, ctx, now, counts) {
  const companyId = ctx.companies[template.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: template.roleTitle };
  const existing = await Drive.findOne(filter);
  const actor = toActor(ctx.users[template.createdBy]);
  const dates = openDriveDates(now);
  const targetInputs = resolveTargetInputs(template.targets, ctx.programmes);

  if (!existing) {
    const created = await createDrive(
      {
        companyId,
        sessionId: ctx.session._id,
        level: template.level,
        ownerDepartmentId: template.ownerDepartment ? ctx.departmentIds[template.ownerDepartment] : undefined,
        roleTitle: template.roleTitle,
        location: template.location,
        packageLpa: template.packageLpa,
        requiredSkills: template.requiredSkills || [],
        isDream: template.isDream === true,
        instructions: template.instructions,
        dates,
        targets: targetInputs,
      },
      actor
    );
    await publish(created.id, actor, now);
    counts.created += 1;
    return;
  }

  counts.existing += 1;
  // D293: refresh only an untouched Draft, then publish.
  if (existing.status !== 'Draft') return;
  if (!driveMatchesTemplate(existing, template, ctx.programmesById)) return;

  await updateDrive(String(existing._id), { dates }, actor);
  await publish(String(existing._id), actor, now);
}

async function ensureShowcase(ctx, now, counts) {
  const companyId = ctx.companies[SHOWCASE.company]._id;
  const filter = { companyId, sessionId: ctx.session._id, roleTitle: SHOWCASE.roleTitle };
  const existing = await Drive.findOne(filter);
  const systemUser = await User.findById(await getSystemUserId()).lean();
  const systemActor = toActor(systemUser);
  const dates = showcaseDriveDates(now);
  // Publish while registration is still open relative to this past clock.
  const publishNow = new Date(now.getTime() - 4 * DAY_MS);
  const applyNow = new Date(now.getTime() - 2 * DAY_MS);

  let driveId;
  if (!existing) {
    const created = await createDrive(
      {
        companyId,
        sessionId: ctx.session._id,
        level: SHOWCASE.level,
        roleTitle: SHOWCASE.roleTitle,
        location: SHOWCASE.location,
        packageLpa: SHOWCASE.packageLpa,
        requiredSkills: SHOWCASE.requiredSkills,
        isDream: false,
        instructions: SHOWCASE.instructions,
        dates,
        targets: resolveTargetInputs(SHOWCASE.targets, ctx.programmes),
      },
      systemActor
    );
    await publish(created.id, systemActor, publishNow);
    driveId = created.id;
    counts.created += 1;
  } else {
    counts.existing += 1;
    driveId = existing._id;
  }

  if (await Application.exists({ driveId })) return;

  const applicationsByEmail = {};
  for (const { email, expect } of SHOWCASE.applicants) {
    const actor = toActor(ctx.users[email]);
    if (expect === 'NotEligible') {
      try {
        await apply(driveId, actor, applyNow);
        throw new Error(`Expected NotEligible for ${email}, but apply succeeded`);
      } catch (err) {
        if (!(err instanceof AppError) || err.code !== 'NOT_ELIGIBLE') throw err;
      }
      continue;
    }

    const application = await apply(driveId, actor, applyNow);
    applicationsByEmail[email] = application;
  }

  const held = applicationsByEmail['student3@pcms.demo'];
  if (!held || held.review?.status !== 'Pending') {
    throw new Error('Showcase seed expected student3 to be held for review');
  }

  // D295: close by date first, then shortlist (first shortlist moves Closed → InProgress).
  await closeIfExpired(driveId, now);

  for (const email of SHOWCASE.shortlistEmails) {
    const application = applicationsByEmail[email];
    await changeStatus({
      user: systemActor,
      applicationId: application.id,
      status: 'Shortlisted',
      note: 'Showcase shortlist',
      now,
    });
  }

  const round = await createRound({
    user: systemActor,
    body: {
      driveId: String(driveId),
      name: SHOWCASE.roundName,
      mode: 'offline',
      dateTime: dates.driveDate,
      location: SHOWCASE.panelRoom,
    },
    now,
  });

  if (!(await CoordinatorAssignment.exists({ userId: ctx.users['vol1@pcms.demo']._id, driveId }))) {
    await createAssignment({
      user: systemActor,
      body: {
        userId: String(ctx.users['vol1@pcms.demo']._id),
        driveId: String(driveId),
        functions: ['interview_rooms'],
      },
      now,
    });
  }

  const panel = await createPanel({
    user: systemActor,
    body: {
      roundId: round.id,
      name: SHOWCASE.panelName,
      room: SHOWCASE.panelRoom,
      volunteerIds: [String(ctx.users['vol1@pcms.demo']._id)],
    },
    now,
  });

  const studentIds = SHOWCASE.queueEmails.map((email) => String(ctx.users[email]._id));
  const added = await addEntries({
    user: systemActor,
    panelId: panel.id,
    body: { studentIds },
    now,
  });
  if (added.succeeded !== 3) {
    throw new Error(`Showcase queue expected 3 entries, got ${added.succeeded}`);
  }

  const entries = await QueueEntry.find({ panelId: panel.id }).sort({ position: 1, _id: 1 }).lean();
  // Allowed QUEUE transitions: NotArrived → CalledToWaitingRoom → Ongoing.
  await updateStatus({
    user: systemActor,
    id: String(entries[0]._id),
    body: { status: 'CalledToWaitingRoom', note: 'Please wait in the room' },
    now,
  });
  await updateStatus({
    user: systemActor,
    id: String(entries[0]._id),
    body: { status: 'Ongoing', note: 'Interview started' },
    now,
  });
  await updateStatus({
    user: systemActor,
    id: String(entries[1]._id),
    body: { status: 'CalledToWaitingRoom', note: 'Next candidate' },
    now,
  });
  // entries[2] stays NotArrived
}

async function seedAll(now = new Date()) {
  const password = readDemoPassword();
  const clock = now instanceof Date ? now : new Date(now);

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
  const programmesById = new Map(Object.values(programmes).map((doc) => [String(doc._id), doc]));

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
  for (const spec of DEMO_USERS) {
    users[spec.email] = await ensureDemoUser(spec, password, departmentIds, categoryIds, summary.users);
  }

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
        verifiedAt: verifiedBy ? clock : undefined,
        declaration: { sessionId: session._id, choice: 'agree', at: clock },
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

  // Policy is loaded so missing registrationWindowDays still fails loudly for other paths (rule 3).
  const { registrationWindowDays } = await getPolicy();
  if (typeof registrationWindowDays !== 'number' || !Number.isFinite(registrationWindowDays)) {
    throw new Error('The registrationWindowDays policy setting is missing');
  }

  const ctx = { users, companies, programmes, programmesById, departmentIds, session };

  for (const template of DEMO_DRIVES) {
    await ensureOpenDrive(template, ctx, clock, summary.drives);
  }

  await ensureShowcase(ctx, clock, summary.drives);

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
