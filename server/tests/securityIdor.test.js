/**
 * Day 11 IDOR sweep (D279, AUTH-6, AUTH-8, blueprint items 12–13).
 * Student A must not read or write student B's resources; staff stay inside scope.
 */
const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const StudentProfile = require('../src/models/StudentProfile');
const Application = require('../src/models/Application');
const Offer = require('../src/models/Offer');
const Notification = require('../src/models/Notification');
const QueueEntry = require('../src/models/QueueEntry');
const InterviewRound = require('../src/models/InterviewRound');
const Panel = require('../src/models/Panel');
const InterviewExperience = require('../src/models/InterviewExperience');
const TrainingSession = require('../src/models/TrainingSession');
const Debarment = require('../src/models/Debarment');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { _resetPolicyCacheForTests, seedDefaultPolicy } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const {
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildStudentProfile,
  buildApplication,
  buildOffer,
  buildNotification,
  buildQueueEntry,
  buildPanel,
  buildCoordinatorAssignment,
  buildDebarment,
  buildInterviewExperience,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DENY = [403, 404];

const B_NAME = 'Bina Kapoor';
const B_ENROLLMENT = 'IT/2024_B99';
const B_SKILL = 'UniqueSkillXYZ';
const B_RESUME = 'RESUME_TEXT_SECRET_FOR_BINA_ONLY';

let fixtures;

function secretsOfB() {
  return [B_NAME, fixtures.studentB.email, B_ENROLLMENT, B_SKILL, B_RESUME];
}

function bodyLeaksB(res) {
  const text = JSON.stringify(res.body || {});
  return secretsOfB().filter((secret) => text.includes(secret));
}

async function snapshotDocs() {
  const {
    profileB,
    applicationB,
    offerB,
    notificationB,
    queueB,
    experienceB,
    training,
    debarmentB,
  } = fixtures;
  const [profile, application, offer, notification, queue, experience, session, debarment] =
    await Promise.all([
      StudentProfile.findById(profileB._id).lean(),
      Application.findById(applicationB._id).lean(),
      Offer.findById(offerB._id).lean(),
      Notification.findById(notificationB._id).lean(),
      QueueEntry.findById(queueB._id).lean(),
      InterviewExperience.findById(experienceB._id).lean(),
      TrainingSession.findById(training._id).lean(),
      Debarment.findById(debarmentB._id).lean(),
    ]);
  return {
    profile,
    application,
    offer,
    notification,
    queue,
    experience,
    session,
    debarment,
  };
}

async function runCase(testCase) {
  const before = testCase.write ? await snapshotDocs() : null;
  let req = request(app)[testCase.method.toLowerCase()](testCase.path);
  req = req.set(authHeader(testCase.actor));
  if (testCase.body !== undefined) {
    req = req.set('Content-Type', 'application/json').send(testCase.body);
  }
  const res = await req;

  expect(res.status).not.toBe(500);
  expect(DENY).toContain(res.status);
  expect(testCase.expected).toContain(res.status);

  const leaks = bodyLeaksB(res);
  expect(leaks).toEqual([]);

  if (testCase.write) {
    const after = await snapshotDocs();
    expect(after).toEqual(before);
  }
}

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    Company.init(),
    Drive.init(),
    StudentProfile.init(),
    Application.init(),
    Offer.init(),
    Notification.init(),
    QueueEntry.init(),
    InterviewRound.init(),
    Panel.init(),
    InterviewExperience.init(),
    TrainingSession.init(),
    Debarment.init(),
    CoordinatorAssignment.init(),
  ]);
});

beforeEach(async () => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  const dept = await Department.create(buildDepartment({ name: 'Information Technology' }));
  const tech = await Category.create(buildCategory({ name: 'Technical' }));
  const mgmt = await Category.create(buildCategory({ name: 'Management' }));
  const progTech = await Programme.create(
    buildProgramme({
      name: 'MTech IT',
      departmentId: dept._id,
      categoryId: tech._id,
      durationSemesters: 4,
    })
  );
  const progMgmt = await Programme.create(
    buildProgramme({
      name: 'MBA IT',
      departmentId: dept._id,
      categoryId: mgmt._id,
      durationSemesters: 4,
    })
  );
  const session = await Session.create(
    buildSession({ name: '2026-27', eligibleBatches: [2027], active: true })
  );
  const company = await Company.create(buildCompany({ name: 'Acme Corp' }));
  const admin = await createUser({ role: 'admin', name: 'Admin User' });

  const studentA = await createUser({ role: 'student', name: 'Asha Patil' });
  const studentB = await createUser({
    role: 'student',
    name: B_NAME,
    email: 'bina.kapoor.unique@college.edu',
  });

  const profileA = await StudentProfile.create(
    buildStudentProfile({
      userId: studentA._id,
      enrollmentNo: 'IT/2024_A01',
      programmeId: progTech._id,
      departmentId: dept._id,
      categoryId: tech._id,
      batch: 2027,
      verified: true,
      skills: ['Java'],
    })
  );
  const profileB = await StudentProfile.create(
    buildStudentProfile({
      userId: studentB._id,
      enrollmentNo: B_ENROLLMENT,
      programmeId: progTech._id,
      departmentId: dept._id,
      categoryId: tech._id,
      batch: 2027,
      verified: true,
      skills: [B_SKILL, 'Python'],
      resume: { text: B_RESUME, parsedAt: new Date() },
    })
  );

  const target = {
    departmentId: dept._id,
    programmeId: progTech._id,
    categoryId: tech._id,
    yearOfPassing: 2027,
    minCgpa: 6,
  };
  const dates = {
    registrationOpensAt: new Date(Date.now() - HOUR),
    registrationClosesAt: new Date(Date.now() + 2 * DAY),
    driveDate: new Date(Date.now() + 5 * DAY),
  };

  const drive1 = await Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'InProgress',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      packageLpa: 12,
      dates,
      targets: [target],
    })
  );
  const drive2 = await Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'InProgress',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Analyst',
      packageLpa: 10,
      dates,
      targets: [target],
    })
  );

  const snapshot = {
    batch: 2027,
    cgpa: 8.2,
    verified: true,
    departmentId: dept._id,
    categoryId: tech._id,
    programmeId: progTech._id,
    enrollmentNo: B_ENROLLMENT,
  };

  const applicationB = await Application.create(
    buildApplication({
      studentId: studentB._id,
      driveId: drive1._id,
      targetIndex: 0,
      status: 'Applied',
      eligibilityResult: { status: 'Eligible', reasons: [] },
      profileSnapshot: snapshot,
      review: { status: 'Pending' },
    })
  );
  const applicationB2 = await Application.create(
    buildApplication({
      studentId: studentB._id,
      driveId: drive2._id,
      targetIndex: 0,
      status: 'Shortlisted',
      eligibilityResult: { status: 'Eligible', reasons: [] },
      profileSnapshot: snapshot,
      review: { status: 'NotRequired' },
    })
  );

  const offerB = await Offer.create(
    buildOffer({
      studentId: studentB._id,
      driveId: drive1._id,
      applicationId: applicationB._id,
      type: 'fulltime',
      status: 'OfferLetterReceived',
      recordedBy: admin._id,
      joiningDate: new Date(Date.now() + 30 * DAY),
    })
  );

  const notificationB = await Notification.create(
    buildNotification({
      userId: studentB._id,
      type: 'drive_new',
      message: 'Private note for Bina',
      read: false,
    })
  );

  const round1 = await InterviewRound.create({
    driveId: drive1._id,
    name: 'Technical Round',
    mode: 'offline',
    dateTime: new Date(Date.now() + DAY),
    location: 'Lab 1',
    createdBy: admin._id,
  });
  const round2 = await InterviewRound.create({
    driveId: drive2._id,
    name: 'HR Round',
    mode: 'offline',
    dateTime: new Date(Date.now() + 2 * DAY),
    location: 'Lab 2',
    createdBy: admin._id,
  });

  const poTech = await createUser({
    role: 'po',
    name: 'Tech PO',
    departmentId: dept._id,
    categoryId: tech._id,
  });
  const poMgmt = await createUser({
    role: 'po',
    name: 'Mgmt PO',
    departmentId: dept._id,
    categoryId: mgmt._id,
  });
  const coordinator = await createUser({
    role: 'coordinator',
    name: 'Coord One',
    departmentId: dept._id,
    categoryId: tech._id,
  });
  const volunteer = await createUser({
    role: 'volunteer',
    name: 'Vol One',
    departmentId: dept._id,
    categoryId: tech._id,
  });

  await CoordinatorAssignment.create(
    buildCoordinatorAssignment({
      userId: coordinator._id,
      driveId: drive1._id,
      functions: ['registration_verification', 'results_status', 'interview_rooms'],
      assignedBy: admin._id,
      active: true,
      scope: {
        departmentId: dept._id,
        categoryId: tech._id,
        programmeIds: [progTech._id],
      },
    })
  );
  await CoordinatorAssignment.create(
    buildCoordinatorAssignment({
      userId: volunteer._id,
      driveId: drive1._id,
      functions: ['interview_rooms'],
      assignedBy: admin._id,
      active: true,
      scope: {
        departmentId: dept._id,
        categoryId: tech._id,
        programmeIds: [progTech._id],
      },
    })
  );

  const panel1 = await Panel.create(
    buildPanel({
      roundId: round1._id,
      driveId: drive1._id,
      name: 'Panel A',
      room: 'R1',
      volunteerIds: [volunteer._id],
      createdBy: admin._id,
    })
  );
  const panel2 = await Panel.create(
    buildPanel({
      roundId: round2._id,
      driveId: drive2._id,
      name: 'Panel B',
      room: 'R2',
      volunteerIds: [],
      createdBy: admin._id,
    })
  );

  const queueB = await QueueEntry.create(
    buildQueueEntry({
      studentId: studentB._id,
      panelId: panel1._id,
      roundId: round1._id,
      driveId: drive1._id,
      position: 1,
      status: 'NotArrived',
    })
  );
  const queueB2 = await QueueEntry.create(
    buildQueueEntry({
      studentId: studentB._id,
      panelId: panel2._id,
      roundId: round2._id,
      driveId: drive2._id,
      position: 1,
      status: 'NotArrived',
    })
  );

  const experienceB = await InterviewExperience.create(
    buildInterviewExperience({
      authorId: studentB._id,
      company: 'Acme',
      role: 'SDE',
      year: 2026,
      tips: 'Bina tip',
      moderationStatus: 'Pending',
      anonymous: true,
    })
  );

  const training = await TrainingSession.create({
    title: 'Aptitude Bootcamp',
    schedule: {
      start: new Date(Date.now() + DAY),
      end: new Date(Date.now() + DAY + HOUR),
    },
    venue: 'Hall 1',
    capacity: 40,
    attendees: [{ userId: studentB._id, registeredAt: new Date(), attended: false }],
    createdBy: admin._id,
  });

  const debarmentB = await Debarment.create(
    buildDebarment({
      studentId: studentB._id,
      driveId: drive1._id,
      reason: 'no_show',
      status: 'Proposed',
    })
  );

  fixtures = {
    dept,
    tech,
    mgmt,
    progTech,
    progMgmt,
    session,
    company,
    admin,
    studentA,
    studentB,
    profileA,
    profileB,
    drive1,
    drive2,
    applicationB,
    applicationB2,
    offerB,
    notificationB,
    queueB,
    queueB2,
    panel1,
    panel2,
    round1,
    round2,
    experienceB,
    training,
    debarmentB,
    poTech,
    poMgmt,
    coordinator,
    volunteer,
  };
});

describe('IDOR: student A with student B ids (D279)', () => {
  it('denies every student-owned read/write that uses B ids and never leaks B secrets', async () => {
    const {
      studentA,
      studentB,
      applicationB,
      offerB,
      notificationB,
      queueB,
      experienceB,
      training,
      debarmentB,
    } = fixtures;

    const cases = [
      {
        name: 'profile read',
        method: 'GET',
        path: `/api/students/${studentB._id}`,
        actor: studentA,
        expected: DENY,
        write: false,
      },
      {
        name: 'profile update',
        method: 'PATCH',
        path: `/api/students/${studentB._id}`,
        body: { skills: ['Hacked'] },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'declaration',
        method: 'PUT',
        path: `/api/students/${studentB._id}/declaration`,
        body: { choice: 'agree' },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'verification (student role)',
        method: 'POST',
        path: `/api/students/${studentB._id}/verify`,
        body: {},
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'offers list of B',
        method: 'GET',
        path: `/api/students/${studentB._id}/offers`,
        actor: studentA,
        expected: DENY,
        write: false,
      },
      {
        name: 'offer accept',
        method: 'POST',
        path: `/api/offers/${offerB._id}/accept`,
        body: {},
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'offer decline',
        method: 'POST',
        path: `/api/offers/${offerB._id}/decline`,
        body: { reason: 'Not interested now' },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'offer choose',
        method: 'POST',
        path: '/api/offers/choose',
        body: { offerId: String(offerB._id) },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'application withdraw',
        method: 'POST',
        path: `/api/applications/${applicationB._id}/withdraw`,
        body: {},
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'application review (student)',
        method: 'POST',
        path: `/api/applications/${applicationB._id}/review`,
        body: { decision: 'approve', reason: 'Looks fine enough' },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'notification mark-as-read',
        method: 'POST',
        path: `/api/notifications/${notificationB._id}/read`,
        body: {},
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'queue entry status (student role)',
        method: 'PATCH',
        path: `/api/interviews/entries/${queueB._id}/status`,
        body: { status: 'CalledToWaitingRoom' },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'experience moderation (student)',
        method: 'PATCH',
        path: `/api/experiences/${experienceB._id}/moderation`,
        body: { action: 'approve' },
        actor: studentA,
        expected: DENY,
        write: true,
      },
      {
        name: 'training getOne (staff-only, has B attendee)',
        method: 'GET',
        path: `/api/training/${training._id}`,
        actor: studentA,
        expected: DENY,
        write: false,
      },
      {
        name: 'debarment decision (student)',
        method: 'POST',
        path: `/api/debarments/${debarmentB._id}/decision`,
        body: { decision: 'waive', reason: 'Please clear this case' },
        actor: studentA,
        expected: DENY,
        write: true,
      },
    ];

    for (const testCase of cases) {
      await runCase(testCase);
    }
  });

  it('own-only list/read routes never include B secrets for student A', async () => {
    const { studentA, training } = fixtures;

    const reads = [
      await request(app).get('/api/notifications').set(authHeader(studentA)),
      await request(app).get('/api/experiences/mine').set(authHeader(studentA)),
      await request(app).get('/api/debarments/mine').set(authHeader(studentA)),
      await request(app).get('/api/resume').set(authHeader(studentA)),
      await request(app).get('/api/interviews/mine').set(authHeader(studentA)),
      await request(app).get('/api/training').set(authHeader(studentA)),
      await request(app)
        .post(`/api/training/${training._id}/register`)
        .set(authHeader(studentA))
        .send({}),
      await request(app)
        .post(`/api/training/${training._id}/cancel`)
        .set(authHeader(studentA))
        .send({}),
    ];

    for (const res of reads) {
      expect(res.status).not.toBe(500);
      expect(bodyLeaksB(res)).toEqual([]);
      if (res.status === 200 || res.status === 201) {
        const text = JSON.stringify(res.body || {});
        expect(text).not.toContain(B_NAME);
        expect(text).not.toContain(B_ENROLLMENT);
        expect(text).not.toContain(B_RESUME);
      }
    }

    // Cancel after register would remove A's seat only; B remains registered.
    const session = await TrainingSession.findById(fixtures.training._id).lean();
    expect(session.attendees.some((row) => String(row.userId) === String(fixtures.studentB._id))).toBe(
      true
    );
  });
});

describe('IDOR: staff outside scope (D279, D27)', () => {
  it('Management PO cannot access Technical student resources', async () => {
    const { poMgmt, studentB, applicationB, offerB, queueB, debarmentB } = fixtures;

    const cases = [
      {
        name: 'profile',
        method: 'GET',
        path: `/api/students/${studentB._id}`,
        actor: poMgmt,
        expected: DENY,
        write: false,
      },
      {
        name: 'offers',
        method: 'GET',
        path: `/api/students/${studentB._id}/offers`,
        actor: poMgmt,
        expected: DENY,
        write: false,
      },
      {
        name: 'application review',
        method: 'POST',
        path: `/api/applications/${applicationB._id}/review`,
        body: { decision: 'approve', reason: 'Outside scope attempt' },
        actor: poMgmt,
        expected: DENY,
        write: true,
      },
      {
        name: 'offer status',
        method: 'PUT',
        path: `/api/offers/${offerB._id}/status`,
        body: { status: 'Declined', reason: 'Outside scope attempt' },
        actor: poMgmt,
        expected: DENY,
        write: true,
      },
      {
        name: 'queue status',
        method: 'PATCH',
        path: `/api/interviews/entries/${queueB._id}/status`,
        body: { status: 'CalledToWaitingRoom' },
        actor: poMgmt,
        expected: DENY,
        write: true,
      },
      {
        name: 'debarment decision',
        method: 'POST',
        path: `/api/debarments/${debarmentB._id}/decision`,
        body: { decision: 'waive', reason: 'Outside scope attempt' },
        actor: poMgmt,
        expected: DENY,
        write: true,
      },
      {
        name: 'drive applicants',
        method: 'GET',
        path: `/api/drives/${fixtures.drive1._id}/applicants`,
        actor: poMgmt,
        expected: DENY,
        write: false,
      },
    ];

    for (const testCase of cases) {
      await runCase(testCase);
    }
  });

  it('coordinator cannot access another drive applicants, offers or results', async () => {
    const { coordinator, drive2, applicationB2 } = fixtures;

    const cases = [
      {
        name: 'applicants other drive',
        method: 'GET',
        path: `/api/drives/${drive2._id}/applicants`,
        actor: coordinator,
        expected: DENY,
        write: false,
      },
      {
        name: 'offers other drive',
        method: 'GET',
        path: `/api/drives/${drive2._id}/offers`,
        actor: coordinator,
        expected: DENY,
        write: false,
      },
    ];

    for (const testCase of cases) {
      await runCase(testCase);
    }

    // CSV middleware runs before the handler; attach a file so the scope check is reached.
    const before = await snapshotDocs();
    const importRes = await request(app)
      .post(`/api/drives/${drive2._id}/results/import`)
      .set(authHeader(coordinator))
      .attach('file', Buffer.from('enrollmentNo,result\nIT/2024_B99,Selected\n'), 'results.csv');
    expect(DENY).toContain(importRes.status);
    expect(importRes.status).not.toBe(500);
    expect(bodyLeaksB(importRes)).toEqual([]);
    expect(await snapshotDocs()).toEqual(before);
    expect(await Application.findById(applicationB2._id).lean()).toMatchObject({
      status: applicationB2.status,
    });
  });

  it('volunteer cannot access another panel board or entries', async () => {
    const { volunteer, panel2, queueB2 } = fixtures;

    const cases = [
      {
        name: 'other panel board',
        method: 'GET',
        path: `/api/interviews/panels/${panel2._id}/board`,
        actor: volunteer,
        expected: DENY,
        write: false,
      },
      {
        name: 'other panel entry status',
        method: 'PATCH',
        path: `/api/interviews/entries/${queueB2._id}/status`,
        body: { status: 'CalledToWaitingRoom' },
        actor: volunteer,
        expected: DENY,
        write: true,
      },
      {
        name: 'other drive board',
        method: 'GET',
        path: `/api/interviews/drives/${fixtures.drive2._id}/board`,
        actor: volunteer,
        expected: DENY,
        write: false,
      },
    ];

    for (const testCase of cases) {
      await runCase(testCase);
    }
  });
});
