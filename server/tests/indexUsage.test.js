/**
 * Day 11 index usage (D282, NFR-7, blueprint §3).
 * Main list/lookup queries must use an index scan (no COLLSCAN) unless allow-listed.
 */
const User = require('../src/models/User');
const StudentProfile = require('../src/models/StudentProfile');
const Application = require('../src/models/Application');
const Offer = require('../src/models/Offer');
const Notification = require('../src/models/Notification');
const QueueEntry = require('../src/models/QueueEntry');
const AuditLog = require('../src/models/AuditLog');
const Drive = require('../src/models/Drive');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const Debarment = require('../src/models/Debarment');
const InterviewExperience = require('../src/models/InterviewExperience');
const TrainingSession = require('../src/models/TrainingSession');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Panel = require('../src/models/Panel');
const InterviewRound = require('../src/models/InterviewRound');
const { oid } = require('./helpers/builders');

const DOC_COUNT = 220;

// Queries that may COLLSCAN because the collection stays tiny in practice.
const ALLOWED_COLLSCAN = Object.freeze([
  {
    name: 'sessions by active sorted by startDate',
    reason: 'Placement sessions stay a handful of rows per college.',
  },
]);

function collectStages(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (typeof node.stage === 'string') out.push(node.stage);
  if (node.inputStage) collectStages(node.inputStage, out);
  if (Array.isArray(node.inputStages)) {
    for (const child of node.inputStages) collectStages(child, out);
  }
  if (node.shards) {
    for (const shard of node.shards) {
      if (shard.winningPlan) collectStages(shard.winningPlan, out);
      if (shard.executionStages) collectStages(shard.executionStages, out);
    }
  }
  return out;
}

function winningStages(explanation) {
  const plan =
    explanation?.queryPlanner?.winningPlan ||
    explanation?.queryPlanner?.winningPlan?.queryPlan ||
    explanation?.executionStats?.executionStages ||
    explanation;
  return collectStages(plan);
}

function assertIndexScan(explanation, label) {
  const stages = winningStages(explanation);
  const allowed = new Set(['IXSCAN', 'COUNT_SCAN', 'IDHACK', 'EXPRESS_IXSCAN', 'EXPRESS_CLUSTERED_IXSCAN']);
  const hasIndex = stages.some((stage) => allowed.has(stage) || stage.includes('IXSCAN'));
  const hasCollScan = stages.includes('COLLSCAN');

  if (hasCollScan) {
    const allowedEntry = ALLOWED_COLLSCAN.find((entry) => entry.name === label);
    if (allowedEntry) return;
  }

  expect({ label, stages, hasCollScan }).toEqual(
    expect.objectContaining({ label, hasCollScan: false })
  );
  expect(hasIndex).toBe(true);
}

async function explainFind(Model, filter, sort) {
  let cursor = Model.find(filter);
  if (sort) cursor = cursor.sort(sort);
  return cursor.explain('executionStats');
}

beforeAll(async () => {
  await Promise.all([
    User.init(),
    StudentProfile.init(),
    Application.init(),
    Offer.init(),
    Notification.init(),
    QueueEntry.init(),
    AuditLog.init(),
    Drive.init(),
    CoordinatorAssignment.init(),
    Debarment.init(),
    InterviewExperience.init(),
    TrainingSession.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Company.init(),
    Panel.init(),
    InterviewRound.init(),
  ]);
});

describe('index usage for main queries (D282)', () => {
  it('builds sample data and asserts IXSCAN on service query shapes', async () => {
    const deptId = oid();
    const catId = oid();
    const progId = oid();
    const sessionId = oid();
    const companyId = oid();
    const adminId = oid();

    await Department.create({ _id: deptId, name: 'Index Dept' });
    await Category.create({ _id: catId, name: 'Index Cat' });
    await Programme.create({
      _id: progId,
      name: 'Index Prog',
      departmentId: deptId,
      categoryId: catId,
      durationSemesters: 4,
    });
    await Session.create({
      _id: sessionId,
      name: 'Index Session',
      eligibleBatches: [2027],
      startDate: new Date('2026-07-01T00:00:00Z'),
      endDate: new Date('2027-06-30T00:00:00Z'),
      active: true,
    });
    await Company.create({ _id: companyId, name: 'Index Co' });

    const users = [];
    const profiles = [];
    for (let i = 0; i < DOC_COUNT; i += 1) {
      const id = oid();
      users.push({
        _id: id,
        name: `User ${i}`,
        email: `idx.user${i}@college.edu`,
        passwordHash: 'hash',
        role: i % 10 === 0 ? 'po' : 'student',
        active: i % 17 !== 0,
        departmentId: deptId,
        categoryId: catId,
      });
      profiles.push({
        userId: id,
        enrollmentNo: `IDX${String(i).padStart(5, '0')}`,
        programmeId: progId,
        categoryId: catId,
        departmentId: deptId,
        batch: 2025 + (i % 3),
        completedSemesters: 2,
        cgpa: 7 + (i % 30) / 10,
        tenthPercent: 80,
        twelfthPercent: 80,
      });
    }
    await User.insertMany(users);
    await StudentProfile.insertMany(profiles);

    const drives = [];
    for (let i = 0; i < DOC_COUNT; i += 1) {
      drives.push({
        companyId,
        sessionId,
        level: 'university',
        createdBy: adminId,
        status: i % 2 === 0 ? 'Open' : 'InProgress',
        roleTitle: `Role ${i}`,
        packageLpa: 10,
        dates: {
          registrationOpensAt: new Date(Date.UTC(2026, 10, 1)),
          registrationClosesAt: new Date(Date.UTC(2026, 10, 10 + (i % 5))),
          driveDate: new Date(Date.UTC(2026, 11, 1)),
        },
        targets: [
          {
            departmentId: deptId,
            programmeId: progId,
            categoryId: catId,
            yearOfPassing: 2027,
            minCgpa: 6,
          },
        ],
      });
    }
    const driveDocs = await Drive.insertMany(drives);
    const driveIds = driveDocs.map((row) => row._id);

    const applications = [];
    const offers = [];
    const notifications = [];
    const audits = [];
    const debarments = [];
    const experiences = [];
    const assignments = [];
    const trainings = [];
    const rounds = [];
    const panels = [];
    const queues = [];

    for (let i = 0; i < DOC_COUNT; i += 1) {
      const studentId = users[i]._id;
      const driveId = driveIds[i % driveIds.length];
      const appId = oid();
      applications.push({
        _id: appId,
        studentId,
        driveId,
        targetIndex: 0,
        status: i % 3 === 0 ? 'Applied' : 'Shortlisted',
        eligibilityResult: { status: 'Eligible', reasons: [] },
        profileSnapshot: { batch: 2027, cgpa: 8, verified: true },
        appliedAt: new Date(Date.UTC(2026, 10, 1 + (i % 20))),
      });
      offers.push({
        studentId,
        driveId,
        applicationId: appId,
        type: 'fulltime',
        status: 'Selected',
        recordedBy: adminId,
      });
      notifications.push({
        userId: studentId,
        type: 'drive_new',
        message: `Hello ${i}`,
        read: i % 2 === 0,
        createdAt: new Date(Date.UTC(2026, 10, 1 + (i % 25))),
      });
      audits.push({
        actorId: studentId,
        action: 'TEST_ACTION',
        entityType: 'Application',
        entityId: appId,
        at: new Date(Date.UTC(2026, 10, 1 + (i % 30))),
      });
      debarments.push({
        studentId,
        reason: 'no_show',
        status: i % 2 === 0 ? 'Proposed' : 'Confirmed',
        drivesRemaining: 2,
      });
      experiences.push({
        authorId: studentId,
        company: `Co${i % 40}`,
        role: 'SDE',
        year: 2026,
        moderationStatus: i % 4 === 0 ? 'Pending' : 'Approved',
        anonymous: true,
        createdAt: new Date(Date.UTC(2026, 9, 1 + (i % 28))),
      });
      assignments.push({
        userId: users[(i + 1) % users.length]._id,
        driveId,
        functions: ['interview_rooms'],
        assignedBy: adminId,
        active: true,
      });
      trainings.push({
        title: `Session ${i}`,
        schedule: {
          start: new Date(Date.UTC(2026, 11, 1 + (i % 10), 10)),
          end: new Date(Date.UTC(2026, 11, 1 + (i % 10), 12)),
        },
        venue: 'Hall',
        capacity: 50,
        attendees: [],
        createdBy: adminId,
      });

      const roundId = oid();
      const panelId = oid();
      rounds.push({
        _id: roundId,
        driveId,
        name: `Round ${i}`,
        mode: 'offline',
        dateTime: new Date(Date.UTC(2026, 11, 15)),
        createdBy: adminId,
      });
      panels.push({
        _id: panelId,
        roundId,
        driveId,
        name: `Panel ${i}`,
        room: `R${i}`,
        volunteerIds: [],
        createdBy: adminId,
      });
      queues.push({
        studentId,
        panelId,
        roundId,
        driveId,
        position: i % 50,
        status: 'NotArrived',
      });
    }

    // Assignments unique on userId+driveId — use distinct pairs.
    const uniqueAssignments = [];
    const seenAssign = new Set();
    for (const row of assignments) {
      const key = `${row.userId}:${row.driveId}`;
      if (seenAssign.has(key)) continue;
      seenAssign.add(key);
      uniqueAssignments.push(row);
    }

    await Promise.all([
      Application.insertMany(applications),
      Offer.insertMany(offers),
      Notification.insertMany(notifications),
      AuditLog.insertMany(audits),
      Debarment.insertMany(debarments),
      InterviewExperience.insertMany(experiences),
      CoordinatorAssignment.insertMany(uniqueAssignments),
      TrainingSession.insertMany(trainings),
      InterviewRound.insertMany(rounds),
      Panel.insertMany(panels),
      QueueEntry.insertMany(queues),
    ]);

    await Promise.all([
      User.syncIndexes(),
      StudentProfile.syncIndexes(),
      Application.syncIndexes(),
      Offer.syncIndexes(),
      Notification.syncIndexes(),
      QueueEntry.syncIndexes(),
      AuditLog.syncIndexes(),
      Drive.syncIndexes(),
      CoordinatorAssignment.syncIndexes(),
      Debarment.syncIndexes(),
      InterviewExperience.syncIndexes(),
      TrainingSession.syncIndexes(),
      Panel.syncIndexes(),
    ]);

    const sampleStudent = users[3]._id;
    const sampleDrive = driveIds[3];
    const samplePanel = panels[3]._id;
    const sampleActor = users[5]._id;
    const now = new Date(Date.UTC(2026, 11, 5));

    const queries = [
      {
        name: 'applications by driveId and status',
        run: () => explainFind(Application, { driveId: sampleDrive, status: 'Applied' }),
      },
      {
        name: 'my applications by studentId sorted by appliedAt',
        run: () => explainFind(Application, { studentId: sampleStudent }, { appliedAt: -1, _id: -1 }),
      },
      {
        name: 'offers by studentId',
        run: () => explainFind(Offer, { studentId: sampleStudent }, { createdAt: -1, _id: -1 }),
      },
      {
        name: 'offers by driveId',
        run: () => explainFind(Offer, { driveId: sampleDrive }, { createdAt: -1, _id: -1 }),
      },
      {
        name: 'notifications by userId and read sorted by createdAt',
        run: () =>
          explainFind(
            Notification,
            { userId: sampleStudent, read: false },
            { createdAt: -1, _id: -1 }
          ),
      },
      {
        name: 'queue entries by panelId sorted by position',
        run: () => explainFind(QueueEntry, { panelId: samplePanel }, { position: 1, _id: 1 }),
      },
      {
        name: 'queue entries by studentId',
        run: () => explainFind(QueueEntry, { studentId: sampleStudent }),
      },
      {
        // Empty filter + sort can COLLSCAN on some engines; the real list always filters (actor/drive/entity).
        name: 'audit by at descending',
        run: () => explainFind(AuditLog, { at: { $gte: new Date(Date.UTC(2026, 9, 1)) } }, { at: -1, _id: -1 }),
      },
      {
        name: 'audit by actorId and at',
        run: () => explainFind(AuditLog, { actorId: sampleActor }, { at: -1, _id: -1 }),
      },
      {
        name: 'drives by status and registrationClosesAt',
        run: () =>
          explainFind(Drive, {
            status: 'Open',
            'dates.registrationClosesAt': { $lte: now },
          }),
      },
      {
        name: 'student profiles by department and category',
        run: () => explainFind(StudentProfile, { departmentId: deptId, categoryId: catId }),
      },
      {
        name: 'student profiles by programme and batch',
        run: () => explainFind(StudentProfile, { programmeId: progId, batch: 2027 }),
      },
      {
        name: 'users by email',
        run: () => explainFind(User, { email: 'idx.user3@college.edu' }),
      },
      {
        name: 'users by role and active',
        run: () => explainFind(User, { role: 'student', active: true }),
      },
      {
        name: 'assignments by userId and driveId',
        run: () =>
          explainFind(CoordinatorAssignment, {
            userId: uniqueAssignments[0].userId,
            driveId: uniqueAssignments[0].driveId,
          }),
      },
      {
        name: 'debarments by studentId and status',
        run: () => explainFind(Debarment, { studentId: sampleStudent, status: 'Proposed' }),
      },
      {
        name: 'experiences by moderationStatus sorted by createdAt',
        run: () =>
          explainFind(
            InterviewExperience,
            { moderationStatus: 'Pending' },
            { createdAt: -1, _id: -1 }
          ),
      },
      {
        name: 'training sessions by schedule.end',
        run: () => explainFind(TrainingSession, { 'schedule.end': { $gte: now } }),
      },
      {
        name: 'panels by driveId',
        run: () => explainFind(Panel, { driveId: sampleDrive }, { room: 1, name: 1, _id: 1 }),
      },
    ];

    for (const query of queries) {
      const explanation = await query.run();
      assertIndexScan(explanation, query.name);
    }

    // Documented tiny-collection query (allowed COLLSCAN).
    const sessionExplain = await explainFind(
      Session,
      { active: true },
      { startDate: -1, _id: -1 }
    );
    assertIndexScan(sessionExplain, 'sessions by active sorted by startDate');
  });
});
