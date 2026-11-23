// Load-test seed: ~500 students, 20 Open drives, applications (D286, NFR-6).
// Refuses anything that is not a _dev / _loadtest database. Never prints the URI.

const bcrypt = require('bcryptjs');
const { databaseNameFromUri, isSafeDatabaseName } = require('./lib/dbSafety');
const { LOAD_EMAIL_DOMAIN, LOAD_COMPANY_PREFIX, removeLoadData } = require('./lib/loadDataCleanup');

const BCRYPT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;
const STUDENT_COUNT = 500;
const DRIVE_COUNT = 20;
const BATCH_SIZE = 100;
const APPLY_RATIO = 0.4;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const DEMO_ADMIN_EMAIL = 'admin@pcms.demo';
const DEMO_PO_EMAIL = 'po.tech@pcms.demo';

function hasYesFlag(argv) {
  return argv.includes('--yes');
}

function readDemoPassword() {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (password === undefined || password.trim() === '') {
    throw new Error(
      `SEED_DEMO_PASSWORD is not set. Add it to server/.env (at least ${MIN_PASSWORD_LENGTH} characters).`
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_DEMO_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }
  return password;
}

function assertSafeToRun(argv) {
  if (!hasYesFlag(argv)) {
    console.error('Refusing to run: pass --yes to confirm (npm run seed:load).');
    process.exit(1);
  }

  const uri = process.env.MONGODB_URI;
  const dbName = databaseNameFromUri(uri || '');
  if (!isSafeDatabaseName(dbName)) {
    console.error(
      'Refusing to run: the database name from MONGODB_URI must end with _dev or _loadtest and must not contain "prod".'
    );
    process.exit(1);
  }
}

async function insertInBatches(Model, docs) {
  let inserted = 0;
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const chunk = docs.slice(i, i + BATCH_SIZE);
    const result = await Model.insertMany(chunk, { ordered: true });
    inserted += result.length;
  }
  return inserted;
}

async function requireDemoStructure() {
  const User = require('../src/models/User');
  const Department = require('../src/models/Department');
  const Programme = require('../src/models/Programme');
  const Session = require('../src/models/Session');

  const admin = await User.findOne({ email: DEMO_ADMIN_EMAIL, role: 'admin' }).lean();
  const po = await User.findOne({ email: DEMO_PO_EMAIL, role: 'po' }).lean();
  const departments = await Department.find().lean();
  const programmes = await Programme.find({ active: true }).lean();
  const session = await Session.findOne({
    active: true,
    eligibleBatches: 2027,
  })
    .sort({ startDate: -1, _id: -1 })
    .lean();

  if (!admin || !po || departments.length === 0 || programmes.length === 0 || !session) {
    throw new Error('run the normal seed first on the development database');
  }

  return { admin, po, programmes, session };
}

function pad3(n) {
  return String(n).padStart(3, '0');
}

function buildStudents(programmes, passwordHash, adminId) {
  const users = [];
  const profiles = [];
  const now = new Date();

  for (let i = 1; i <= STUDENT_COUNT; i += 1) {
    const programme = programmes[(i - 1) % programmes.length];
    const num = pad3(i);
    const email = `load.student${num}@${LOAD_EMAIL_DOMAIN}`;

    users.push({
      name: `Load Student ${num}`,
      email,
      passwordHash,
      role: 'student',
      departmentId: programme.departmentId,
      categoryId: programme.categoryId,
      active: true,
      _loadIndex: i,
      _programme: programme,
    });

    profiles.push({
      _loadIndex: i,
      enrollmentNo: `LOAD${num}`,
      programmeId: programme._id,
      departmentId: programme.departmentId,
      categoryId: programme.categoryId,
      batch: 2027,
      completedSemesters: Math.max(programme.placementStartsAfterSemester || 0, programme.durationSemesters - 2),
      cgpa: 7.5 + ((i % 25) / 10),
      tenthPercent: 75 + (i % 20),
      twelfthPercent: 72 + (i % 25),
      activeBacklogs: 0,
      clearedBacklogs: 0,
      skills: ['JavaScript', 'SQL'],
      verified: true,
      verifiedBy: adminId,
      verifiedAt: now,
    });
  }

  return { users, profiles };
}

async function seedLoadAll() {
  const mongoose = require('mongoose');
  const User = require('../src/models/User');
  const StudentProfile = require('../src/models/StudentProfile');
  const Company = require('../src/models/Company');
  const Drive = require('../src/models/Drive');
  const Application = require('../src/models/Application');
  const Offer = require('../src/models/Offer');
  const Notification = require('../src/models/Notification');

  const password = readDemoPassword();
  const removed = await removeLoadData();

  const { admin, programmes, session } = await requireDemoStructure();
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const now = new Date();

  const { users: userDrafts, profiles: profileDrafts } = buildStudents(programmes, passwordHash, admin._id);

  const userDocs = userDrafts.map(({ _loadIndex, _programme, ...rest }) => rest);
  const insertedUsers = [];
  for (let i = 0; i < userDocs.length; i += BATCH_SIZE) {
    const chunk = userDocs.slice(i, i + BATCH_SIZE);
    const result = await User.insertMany(chunk, { ordered: true });
    insertedUsers.push(...result);
  }

  const byIndex = new Map();
  for (let i = 0; i < insertedUsers.length; i += 1) {
    byIndex.set(i + 1, {
      user: insertedUsers[i],
      programme: userDrafts[i]._programme,
      profileDraft: profileDrafts[i],
    });
  }

  const profileDocs = [];
  for (let i = 1; i <= STUDENT_COUNT; i += 1) {
    const { user, profileDraft } = byIndex.get(i);
    const { _loadIndex, ...rest } = profileDraft;
    profileDocs.push({
      ...rest,
      userId: user._id,
      declaration: { sessionId: session._id, choice: 'agree', at: now },
    });
  }
  await insertInBatches(StudentProfile, profileDocs);

  const kinds = [
    { level: 'department', isDream: false },
    { level: 'university', isDream: true },
    { level: 'university', isDream: false },
  ];

  const registrationOpensAt = new Date(now.getTime() - 2 * DAY_MS);
  const registrationClosesAt = new Date(now.getTime() + 14 * DAY_MS);
  const driveDate = new Date(registrationClosesAt.getTime() + 3 * DAY_MS);

  const companyDocs = [];
  for (let n = 1; n <= DRIVE_COUNT; n += 1) {
    companyDocs.push({
      name: `${LOAD_COMPANY_PREFIX} ${n}`,
      details: 'Generated for load testing only.',
      contacts: [{ name: 'Load HR', email: `hr${n}@load.pcms.local` }],
    });
  }
  const companies = await Company.insertMany(companyDocs, { ordered: true });

  const driveDocs = [];
  for (let n = 1; n <= DRIVE_COUNT; n += 1) {
    const kind = kinds[(n - 1) % kinds.length];
    const ownerProgramme = programmes[(n - 1) % programmes.length];
    let targets;
    if (kind.level === 'department') {
      const deptProgrammes = programmes.filter(
        (p) => String(p.departmentId) === String(ownerProgramme.departmentId)
      );
      const pool = deptProgrammes.length > 0 ? deptProgrammes : [ownerProgramme];
      targets = pool.map((p) => ({
        programmeId: p._id,
        departmentId: p.departmentId,
        categoryId: p.categoryId,
        yearOfPassing: 2027,
        minCgpa: 6,
        minTenth: 50,
        minTwelfth: 50,
        maxActiveBacklogs: 2,
      }));
    } else {
      targets = programmes.map((p) => ({
        programmeId: p._id,
        departmentId: p.departmentId,
        categoryId: p.categoryId,
        yearOfPassing: 2027,
        minCgpa: 6,
        minTenth: 50,
        minTwelfth: 50,
        maxActiveBacklogs: 2,
      }));
    }

    driveDocs.push({
      companyId: companies[n - 1]._id,
      sessionId: session._id,
      level: kind.level,
      ownerDepartmentId: kind.level === 'department' ? ownerProgramme.departmentId : undefined,
      createdBy: admin._id,
      roleTitle: `Load Role ${n}`,
      location: 'Load City',
      packageLpa: 6 + (n % 10),
      requiredSkills: ['JavaScript'],
      isDream: kind.isDream,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: now,
      dates: { registrationOpensAt, registrationClosesAt, driveDate },
      instructions: { dressCode: 'Formals', venue: 'Load Hall' },
      targets,
    });
  }
  const drives = await Drive.insertMany(driveDocs, { ordered: true });

  const applicationDocs = [];
  const offerDocs = [];
  const notificationDocs = [];
  let shortlisted = 0;
  let selected = 0;
  let offers = 0;

  for (let d = 0; d < drives.length; d += 1) {
    const drive = drives[d];
    const matching = [];
    for (let i = 1; i <= STUDENT_COUNT; i += 1) {
      const entry = byIndex.get(i);
      const targetIndex = drive.targets.findIndex(
        (t) =>
          String(t.programmeId) === String(entry.programme._id) && t.yearOfPassing === 2027
      );
      if (targetIndex >= 0) matching.push({ entry, targetIndex, index: i });
    }

    const applyCount = Math.max(1, Math.floor(matching.length * APPLY_RATIO));
    for (let a = 0; a < applyCount; a += 1) {
      const { entry, targetIndex } = matching[a];
      const appId = new mongoose.Types.ObjectId();
      let status = 'Applied';
      const history = [{ status: 'Applied', by: admin._id, at: now }];

      // A few shortlisted / selected per drive so analytics and offers are not empty.
      if (a < 3) {
        status = 'Shortlisted';
        history.push({ status: 'Shortlisted', by: admin._id, at: now, note: 'load' });
        shortlisted += 1;
      }
      if (a < 2) {
        status = 'Selected';
        history.push({ status: 'Selected', by: admin._id, at: now, note: 'load' });
        selected += 1;
        offerDocs.push({
          studentId: entry.user._id,
          driveId: drive._id,
          applicationId: appId,
          type: 'fulltime',
          status: 'Selected',
          role: drive.roleTitle,
          packageLpa: drive.packageLpa,
          isFinal: false,
          recordedBy: admin._id,
          history: [{ status: 'Selected', by: admin._id, at: now }],
        });
        offers += 1;
      }

      const snapshot = {
        name: entry.user.name,
        email: entry.user.email,
        enrollmentNo: entry.profileDraft.enrollmentNo,
        programmeId: entry.programme._id,
        departmentId: entry.programme.departmentId,
        categoryId: entry.programme.categoryId,
        batch: 2027,
        completedSemesters: entry.profileDraft.completedSemesters,
        cgpa: entry.profileDraft.cgpa,
        tenthPercent: entry.profileDraft.tenthPercent,
        twelfthPercent: entry.profileDraft.twelfthPercent,
        activeBacklogs: 0,
        clearedBacklogs: 0,
        skills: ['JavaScript', 'SQL'],
        projects: [],
        links: [],
        verified: true,
        declaration: { sessionId: session._id, choice: 'agree', at: now },
        capturedAt: now,
      };

      applicationDocs.push({
        _id: appId,
        studentId: entry.user._id,
        driveId: drive._id,
        targetIndex,
        status,
        statusHistory: history,
        eligibilityResult: { status: 'Eligible', reasons: [] },
        profileSnapshot: snapshot,
        review: { status: 'NotRequired' },
        rounds: [],
        appliedAt: now,
      });

      if (a % 10 === 0) {
        notificationDocs.push({
          userId: entry.user._id,
          type: 'drive_new',
          message: `Load drive ${d + 1} is open`,
          data: { driveId: String(drive._id) },
          read: false,
        });
      }
    }
  }

  await insertInBatches(Application, applicationDocs);
  if (offerDocs.length > 0) await insertInBatches(Offer, offerDocs);
  if (notificationDocs.length > 0) await insertInBatches(Notification, notificationDocs);

  return {
    removed,
    users: insertedUsers.length,
    profiles: profileDocs.length,
    companies: companies.length,
    drives: drives.length,
    applications: applicationDocs.length,
    shortlisted,
    selected,
    offers,
    notifications: notificationDocs.length,
  };
}

function printCounts(summary) {
  console.log('Load seed complete.');
  console.log(
    `Removed earlier load data — users: ${summary.removed.users}, profiles: ${summary.removed.profiles}, companies: ${summary.removed.companies}, drives: ${summary.removed.drives}, applications: ${summary.removed.applications}, offers: ${summary.removed.offers}, notifications: ${summary.removed.notifications}, queueEntries: ${summary.removed.queueEntries}`
  );
  console.log(
    `Created — users: ${summary.users}, profiles: ${summary.profiles}, companies: ${summary.companies}, drives: ${summary.drives}, applications: ${summary.applications}, shortlisted: ${summary.shortlisted}, selected: ${summary.selected}, offers: ${summary.offers}, notifications: ${summary.notifications}`
  );
}

async function main() {
  try {
    require('../src/config/env');
  } catch (err) {
    console.error(`Configuration error: ${err.message}`);
    process.exit(1);
  }

  assertSafeToRun(process.argv);

  const { connectDB, disconnectDB } = require('../src/config/db');
  let exitCode = 0;
  try {
    await connectDB();
    printCounts(await seedLoadAll());
  } catch (err) {
    console.error(`Load seed failed: ${err.message}`);
    exitCode = 1;
  } finally {
    await disconnectDB().catch(() => {});
  }
  process.exit(exitCode);
}

if (require.main === module) {
  main();
}

module.exports = { seedLoadAll, assertSafeToRun, hasYesFlag };
