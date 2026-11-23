/**
 * Day 11 prompt 3 — the 11 demo scenarios (synopsis 18.3) as one automated suite.
 *
 * Follows: AGENTS.md rules 1, 5, 6, 9, 12, 13, 17;
 * synopsis 18.2 / 18.3; state_sequence A.1–A.3, A.5, B.1–B.5 and T-O1–T-O8, T-B1–T-B3, T-Q1;
 * testing_roadmap Day 11; decisions D111–D150, D175–D176, D216, D219
 * (D284 is not present in docs/decisions.md).
 *
 * Acts only through REST (supertest) with real tokens. Models seed starting data and
 * move stored dates into the past; they never change a status, offer or debarment.
 */
const request = require('supertest');
const { io: ioClient } = require('socket.io-client');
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
const Debarment = require('../src/models/Debarment');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const InterviewRound = require('../src/models/InterviewRound');
const Panel = require('../src/models/Panel');
const QueueEntry = require('../src/models/QueueEntry');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { SYSTEM_EMAIL } = require('../src/services/systemUser');
const { FALLBACK_NOTE } = require('../src/services/offerChoiceService');
const { closeExpiredDrives } = require('../src/services/driveLifecycleService');
const { runRegistrationClose } = require('../src/jobs/registrationCloseJob');
const { resetRateLimitersForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { setIo } = require('../src/sockets/ioRegistry');
const { createUser, authHeader, tokenFor } = require('./helpers/auth');
const { startSocketTestServer } = require('./helpers/socketServer');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildStudentProfile,
  buildApplication,
  buildCoordinatorAssignment,
  buildPanel,
  buildQueueEntry,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REASON = 'Company decision recorded carefully';
const QUEUE_KEYS = ['driveId', 'panelId', 'roundId', 'entryId', 'status', 'action', 'at'];
const ROUND_AT = new Date('2026-12-10T04:30:00.000Z');

const eligibility = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/eligibility`).set(authHeader(actor));
const applyTo = (actor, driveId) =>
  request(app).post(`/api/drives/${driveId}/apply`).set(authHeader(actor));
const getDrive = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}`).set(authHeader(actor));
const closeDrive = (actor, driveId) =>
  request(app).post(`/api/drives/${driveId}/close`).set(authHeader(actor)).send({});
const select = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/select`).set(authHeader(actor)).send(body);
const changeAppStatus = (actor, id, body) =>
  request(app).patch(`/api/applications/${id}/status`).set(authHeader(actor)).send(body);
const review = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/review`).set(authHeader(actor)).send(body);
const withdrawFrom = (actor, id, body) => {
  const req = request(app).post(`/api/applications/${id}/withdraw`).set(authHeader(actor));
  return body === undefined ? req : req.send(body);
};
const putOfferStatus = (actor, id, body) =>
  request(app).put(`/api/offers/${id}/status`).set(authHeader(actor)).send(body);
const declineOffer = (actor, id, body) =>
  request(app).post(`/api/offers/${id}/decline`).set(authHeader(actor)).send(body);
const listStudentOffers = (actor, userId) =>
  request(app).get(`/api/students/${userId}/offers`).set(authHeader(actor));
const listDriveOffers = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/offers`).set(authHeader(actor));
const listApplicants = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/applicants`).set(authHeader(actor));
const decideDebarment = (actor, id, body) =>
  request(app).post(`/api/debarments/${id}/decision`).set(authHeader(actor)).send(body);
const listMineDebarments = (actor) => request(app).get('/api/debarments/mine').set(authHeader(actor));
const overview = (actor, query = {}) =>
  request(app).get('/api/analytics/overview').query(query).set(authHeader(actor));
const driveBoard = (actor, driveId) =>
  request(app).get(`/api/interviews/drives/${driveId}/board`).set(authHeader(actor));
const panelBoard = (actor, panelId) =>
  request(app).get(`/api/interviews/panels/${panelId}/board`).set(authHeader(actor));
const patchQueueStatus = (actor, id, body) =>
  request(app).patch(`/api/interviews/entries/${id}/status`).set(authHeader(actor)).send(body);
const importResults = (actor, driveId, csv = 'enrollmentNo,status\nENR0001,Shortlisted\n') =>
  request(app)
    .post(`/api/drives/${driveId}/results/import`)
    .set(authHeader(actor))
    .attach('file', Buffer.from(csv), 'results.csv');

const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();
const reasonCodes = (res) => (res.body.data.reasons || []).map((r) => r.code);
const detailCodes = (res) => (res.body.details || []).map((r) => r.code);

let admin;
let deptA;
let deptB;
let catTech;
let catMgmt;
let progTech;
let progMgmt;
let progOther;
let session;
let company;
let enrollmentSeq = 0;

const currentDates = (overrides = {}) => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
    ...overrides,
  };
};

const targetFor = (prog, overrides = {}) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'InProgress',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      packageLpa: 12.5,
      location: 'Pune',
      dates: currentDates(),
      targets: [targetFor(progTech)],
      ...overrides,
    })
  );

const createOpenDrive = (overrides = {}) =>
  createDrive({
    status: 'Open',
    ...overrides,
  });

const createStudentWithProfile = async (prog = progTech, profileOverrides = {}) => {
  const user = await createUser({
    role: 'student',
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
  });
  await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      tenthPercent: 90,
      twelfthPercent: 85,
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      ...profileOverrides,
    })
  );
  return user;
};

const makeApplication = async ({
  student,
  drive,
  prog = progTech,
  status = 'Shortlisted',
  held = false,
  targetIndex = 0,
  snapshot = {},
  ...rest
}) => {
  const owner = student || (await createStudentWithProfile(prog));
  enrollmentSeq += 1;
  return Application.create(
    buildApplication({
      studentId: owner._id,
      driveId: drive._id,
      targetIndex,
      status,
      statusHistory: [{ status: 'Applied', by: owner._id, at: new Date('2026-11-01T05:00:00Z'), note: 'Applied' }],
      eligibilityResult: held
        ? { status: 'RequiresReview', reasons: ['The profile has not been verified yet'] }
        : { status: 'Eligible', reasons: [] },
      review: { status: held ? 'Pending' : 'NotRequired' },
      profileSnapshot: {
        name: owner.name,
        email: owner.email,
        enrollmentNo: `ENR${String(enrollmentSeq).padStart(4, '0')}`,
        programmeId: prog._id,
        departmentId: prog.departmentId,
        categoryId: prog.categoryId,
        batch: 2027,
        completedSemesters: 2,
        cgpa: 8.2,
        tenthPercent: 90,
        twelfthPercent: 85,
        activeBacklogs: 0,
        clearedBacklogs: 0,
        skills: ['Java'],
        projects: [{ title: 'Portal', description: 'A placement portal', link: 'https://example.com/p' }],
        links: ['https://github.com/example'],
        verified: !held,
        capturedAt: new Date('2026-11-01T05:00:00Z'),
        ...snapshot,
      },
      appliedAt: new Date('2026-11-01T05:00:00Z'),
      ...rest,
    })
  );
};

const createPo = (dept, cat) =>
  createUser({ role: 'po', departmentId: dept._id, ...(cat ? { categoryId: cat._id } : {}) });

const assign = (user, drive, scope, overrides = {}) =>
  CoordinatorAssignment.create(
    buildCoordinatorAssignment({
      userId: user._id,
      driveId: drive._id,
      assignedBy: admin._id,
      functions: ['results_status', 'interview_rooms'],
      ...(scope === undefined ? {} : { scope }),
      ...overrides,
    })
  );

const selectFulltime = async (student, drive, prog = progTech) => {
  const application = await makeApplication({ student, drive, prog, status: 'Shortlisted' });
  const res = await select(admin, application._id, { type: 'fulltime' });
  expect(res.status).toBe(201);
  return { application, offer: res.body.data.offer };
};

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
    Debarment.init(),
    CoordinatorAssignment.init(),
    InterviewRound.init(),
    Panel.init(),
    QueueEntry.init(),
    AuditLog.init(),
    Notification.init(),
  ]);
});

beforeEach(async () => {
  resetRateLimitersForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();
  enrollmentSeq = 0;

  [deptA, deptB] = await Promise.all([
    Department.create(buildDepartment({ name: 'Dept A' })),
    Department.create(buildDepartment({ name: 'Dept B' })),
  ]);
  [catTech, catMgmt] = await Promise.all([
    Category.create(buildCategory({ name: 'Technical' })),
    Category.create(buildCategory({ name: 'Management' })),
  ]);
  [progTech, progMgmt, progOther] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catTech._id, name: 'BTech IT' })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catMgmt._id, name: 'MBA' })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: catTech._id, name: 'BTech CS' })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Acme Corp' }));
  admin = await createUser({ role: 'admin', name: 'Scenario Admin' });
});

describe('The 11 demo scenarios', () => {
  describe('Scenario 1: A selected student is blocked from a normal drive but can apply to a dream drive', () => {
    it('blocks normal apply after selection and allows dream apply', async () => {
      const student = await createStudentWithProfile();
      const selectDrive = await createDrive();
      await selectFulltime(student, selectDrive);

      const normal = await createOpenDrive({ isDream: false });
      const dream = await createOpenDrive({ isDream: true });

      const normalElig = await eligibility(student, normal._id);
      expect(normalElig.status).toBe(200);
      expect(normalElig.body.data.status).toBe('NotEligible');
      expect(reasonCodes(normalElig)).toEqual(['ONE_OFFER_BLOCKED']);

      const normalApply = await applyTo(student, normal._id);
      expect(normalApply.status).toBe(403);
      expect(normalApply.body.code).toBe('NOT_ELIGIBLE');
      expect(detailCodes(normalApply)).toContain('ONE_OFFER_BLOCKED');
      expect(await Application.countDocuments({ studentId: student._id, driveId: normal._id })).toBe(0);

      const dreamElig = await eligibility(student, dream._id);
      expect(dreamElig.status).toBe(200);
      expect(dreamElig.body.data.status).toBe('Eligible');
      expect(reasonCodes(dreamElig)).toContain('DREAM_EXCEPTION');

      const dreamApply = await applyTo(student, dream._id);
      expect(dreamApply.status).toBe(201);
      expect(dreamApply.body.data.application.eligibilityResult).toEqual({
        status: 'Eligible',
        reasons: ['Dream company exception applied'],
      });

      const [applyAudit] = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, {
        entityId: dreamApply.body.data.application.id,
      });
      expect(applyAudit).toMatchObject({
        before: null,
        after: { status: 'Applied', review: { status: 'NotRequired' } },
      });
      expect(String(applyAudit.actorId)).toBe(String(student._id));
    });
  });

  describe('Scenario 2: An application already in progress continues after a selection', () => {
    it('keeps drive B Applied and lets staff shortlist and move it on', async () => {
      const student = await createUser({
        role: 'student',
        departmentId: progTech.departmentId,
        categoryId: progTech.categoryId,
      });
      const driveA = await createDrive({ roleTitle: 'Drive A' });
      const driveB = await createDrive({ status: 'Closed', roleTitle: 'Drive B' });
      const appA = await makeApplication({ student, drive: driveA, status: 'Shortlisted' });
      const appB = await makeApplication({ student, drive: driveB, status: 'Applied' });

      expect((await select(admin, appA._id, { type: 'fulltime' })).status).toBe(201);
      expect((await Application.findById(appB._id).lean()).status).toBe('Applied');

      const shortlist = await changeAppStatus(admin, appB._id, { status: 'Shortlisted' });
      expect(shortlist.status).toBe(200);
      expect(shortlist.body.data.application.status).toBe('Shortlisted');

      const inRound = await changeAppStatus(admin, appB._id, { status: 'InRound' });
      expect(inRound.status).toBe(200);
      expect(inRound.body.data.application.status).toBe('InRound');

      const stored = await Application.findById(appB._id).lean();
      expect(stored.statusHistory.map((h) => h.status)).toEqual(['Applied', 'Shortlisted', 'InRound']);
      expect(String(stored.statusHistory.at(-1).by)).toBe(String(admin._id));

      const statusAudits = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: appB._id });
      expect(statusAudits.length).toBeGreaterThanOrEqual(2);
      expect(statusAudits.some((a) => a.after?.status === 'Shortlisted')).toBe(true);
      expect(statusAudits.some((a) => a.after?.status === 'InRound')).toBe(true);
    });
  });

  describe('Scenario 3: With two offers and no choice by the deadline, the earliest joining date wins', () => {
    it('GET offers applies fallback once with system history, audit and notification', async () => {
      const student = await createStudentWithProfile();
      const company2 = await Company.create(buildCompany({ name: 'Beta Inc' }));
      const drive1 = await createDrive({ roleTitle: 'Role A' });
      const drive2 = await createDrive({ roleTitle: 'Role B', companyId: company2._id });

      const { offer: o1 } = await selectFulltime(student, drive1);
      const { offer: o2 } = await selectFulltime(student, drive2);

      expect(
        (await putOfferStatus(admin, o1.id, { status: 'OfferLetterReceived', joiningDate: '2027-02-01' })).status
      ).toBe(200);
      expect(
        (await putOfferStatus(admin, o2.id, { status: 'OfferLetterReceived', joiningDate: '2027-01-15' })).status
      ).toBe(200);

      const past = new Date('2026-01-01T00:00:00.000Z');
      await Offer.updateMany({ studentId: student._id }, { $set: { choiceDeadline: past } });

      const first = await listStudentOffers(student, student._id);
      expect(first.status).toBe(200);
      expect(first.body.data.choice.pending).toBe(false);

      const winner = await Offer.findById(o2.id).lean();
      const loser = await Offer.findById(o1.id).lean();
      expect(winner.isFinal).toBe(true);
      expect(winner.status).toBe('OfferLetterReceived');
      expect(loser.status).toBe('Declined');
      expect(loser.history.at(-1).note).toBe(FALLBACK_NOTE);

      const system = await User.findOne({ email: SYSTEM_EMAIL }).lean();
      expect(String(loser.history.at(-1).by)).toBe(String(system._id));

      expect(await audits(AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED, { entityId: o2.id })).toHaveLength(1);
      expect(await notificationsOf(student, { type: 'offer_fallback_applied' })).toHaveLength(1);

      const second = await listStudentOffers(student, student._id);
      expect(second.status).toBe(200);
      expect((await Offer.findById(o2.id).lean()).isFinal).toBe(true);
      expect((await Offer.findById(o1.id).lean()).status).toBe('Declined');
      expect(await audits(AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED, { entityId: o2.id })).toHaveLength(1);
      expect(await notificationsOf(student, { type: 'offer_fallback_applied' })).toHaveLength(1);
    });
  });

  describe('Scenario 4: A student who declines an offer stays placed and blocked', () => {
    it('decline keeps one-offer block and analytics placed with no package', async () => {
      const student = await createStudentWithProfile();
      const selectDrive = await createDrive();
      const { offer } = await selectFulltime(student, selectDrive);

      const declined = await declineOffer(student, offer.id, { reason: 'Not joining this role' });
      expect(declined.status).toBe(200);
      expect(declined.body.data.offer.status).toBe('Declined');

      const stored = await Offer.findById(offer.id).lean();
      expect(stored.status).toBe('Declined');
      expect(stored.history.at(-1)).toMatchObject({ status: 'Declined', note: 'Not joining this role' });
      expect(String(stored.history.at(-1).by)).toBe(String(student._id));
      const [declineAudit] = await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED, {
        entityId: offer.id,
        'after.status': 'Declined',
      });
      expect(declineAudit).toMatchObject({
        before: { status: 'Selected' },
        after: { status: 'Declined' },
        reason: 'Not joining this role',
      });
      expect(String(declineAudit.actorId)).toBe(String(student._id));

      const normal = await createOpenDrive();
      const elig = await eligibility(student, normal._id);
      expect(elig.body.data.status).toBe('NotEligible');
      expect(reasonCodes(elig)).toContain('ONE_OFFER_BLOCKED');

      const analytics = await overview(admin);
      expect(analytics.status).toBe(200);
      expect(analytics.body.data.totals.placed).toBe(1);
      expect(analytics.body.data.totals.averageLpa).toBeNull();
    });
  });

  describe('Scenario 5: A company cancelling an offer unblocks the student', () => {
    it('cancelling the only offer unblocks; cancelling one of two keeps the block', async () => {
      const studentOne = await createStudentWithProfile();
      const driveOne = await createDrive();
      const { offer: only } = await selectFulltime(studentOne, driveOne);

      const cancel = await putOfferStatus(admin, only.id, { status: 'CancelledByCompany', reason: REASON });
      expect(cancel.status).toBe(200);
      expect(cancel.body.data.offer.status).toBe('CancelledByCompany');

      const [cancelAudit] = await audits(AUDIT_ACTIONS.COMPANY_OFFER_CANCELLED, { entityId: only.id });
      expect(cancelAudit).toMatchObject({
        before: { status: 'Selected' },
        after: { status: 'CancelledByCompany' },
        reason: REASON,
      });
      expect(String(cancelAudit.actorId)).toBe(String(admin._id));

      const open1 = await createOpenDrive();
      const elig1 = await eligibility(studentOne, open1._id);
      expect(elig1.body.data.status).toBe('Eligible');
      expect(reasonCodes(elig1)).not.toContain('ONE_OFFER_BLOCKED');

      const studentTwo = await createStudentWithProfile();
      const d1 = await createDrive({ roleTitle: 'First' });
      const d2 = await createDrive({ roleTitle: 'Second' });
      const { offer: keep } = await selectFulltime(studentTwo, d1);
      const { offer: drop } = await selectFulltime(studentTwo, d2);
      expect(
        (await putOfferStatus(admin, drop.id, { status: 'CancelledByCompany', reason: REASON })).status
      ).toBe(200);
      expect((await Offer.findById(keep.id).lean()).status).toBe('Selected');

      const open2 = await createOpenDrive();
      const elig2 = await eligibility(studentTwo, open2._id);
      expect(elig2.body.data.status).toBe('NotEligible');
      expect(reasonCodes(elig2)).toContain('ONE_OFFER_BLOCKED');
    });
  });

  describe('Scenario 6: Withdrawing mid-process proposes a debarment that the PO confirms', () => {
    it('withdrawal proposes, PO confirms, then student is blocked and sees debarment only after decision', async () => {
      const student = await createStudentWithProfile();
      const po = await createPo(deptA, catTech);
      const drive = await createDrive({ status: 'InProgress' });
      const application = await makeApplication({ student, drive, status: 'Shortlisted' });

      const withdrawn = await withdrawFrom(student, application._id);
      expect(withdrawn.status).toBe(200);
      expect(withdrawn.body.data.application.status).toBe('Withdrawn');
      expect(JSON.stringify(withdrawn.body)).not.toMatch(/Proposed|debarment/i);

      const [withdrawAudit] = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, {
        entityId: application._id,
        'after.status': 'Withdrawn',
      });
      expect(String(withdrawAudit.actorId)).toBe(String(student._id));
      expect(withdrawAudit.before).toMatchObject({ status: 'Shortlisted' });
      expect(withdrawAudit.after).toMatchObject({ status: 'Withdrawn' });

      const debarments = await Debarment.find({ studentId: student._id }).lean();
      expect(debarments).toHaveLength(1);
      expect(debarments[0]).toMatchObject({ status: 'Proposed', reason: 'withdrawal', driveId: drive._id });
      expect(await audits(AUDIT_ACTIONS.DEBARMENT_PROPOSED, { entityId: debarments[0]._id })).toHaveLength(1);
      expect(await notificationsOf(po, { type: 'debarment_set' })).toHaveLength(1);

      const beforeDecision = await listMineDebarments(student);
      expect(beforeDecision.status).toBe(200);
      expect(beforeDecision.body.data.items).toEqual([]);

      const decided = await decideDebarment(po, debarments[0]._id, {
        decision: 'confirm',
        reason: 'Confirmed after reviewing the withdrawal',
      });
      expect(decided.status).toBe(200);
      expect(decided.body.data.debarment.status).toBe('Confirmed');
      expect(decided.body.data.debarment.drivesRemaining).toBe(3);

      const [decideAudit] = await audits(AUDIT_ACTIONS.DEBARMENT_DECIDED, { entityId: debarments[0]._id });
      expect(decideAudit).toMatchObject({
        before: { status: 'Proposed', drivesRemaining: null },
        after: { status: 'Confirmed', drivesRemaining: 3 },
        reason: 'Confirmed after reviewing the withdrawal',
      });
      expect(String(decideAudit.actorId)).toBe(String(po._id));

      const afterDecision = await listMineDebarments(student);
      expect(afterDecision.body.data.items).toHaveLength(1);
      expect(afterDecision.body.data.items[0].status).toBe('Confirmed');

      const normal = await createOpenDrive();
      const elig = await eligibility(student, normal._id);
      expect(elig.body.data.status).toBe('NotEligible');
      expect(reasonCodes(elig)).toContain('DEBARRED');
    });
  });

  describe('Scenario 7: An unverified profile returns Requires Review', () => {
    it('held apply, PO approve, then shortlist works', async () => {
      const student = await createStudentWithProfile(progTech, { verified: false });
      const po = await createPo(deptA, catTech);
      const drive = await createOpenDrive();

      const elig = await eligibility(student, drive._id);
      expect(elig.status).toBe(200);
      expect(elig.body.data.status).toBe('RequiresReview');
      expect(reasonCodes(elig)).toContain('PROFILE_UNVERIFIED');

      const applied = await applyTo(student, drive._id);
      expect(applied.status).toBe(201);
      expect(applied.body.data.application).toMatchObject({
        status: 'Applied',
        review: { status: 'Pending' },
        eligibilityResult: { status: 'RequiresReview', reasons: ['The profile has not been verified yet'] },
      });

      const [applyAudit] = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, {
        entityId: applied.body.data.application.id,
      });
      expect(applyAudit.after).toEqual({ status: 'Applied', review: { status: 'Pending' } });

      expect((await closeDrive(admin, drive._id)).status).toBe(200);

      const approved = await review(po, applied.body.data.application.id, {
        decision: 'approve',
        reason: 'Documents checked in person',
      });
      expect(approved.status).toBe(200);
      expect(approved.body.data.application).toMatchObject({
        status: 'Applied',
        review: { status: 'Approved', reason: 'Documents checked in person' },
      });

      const [reviewAudit] = await audits(AUDIT_ACTIONS.ELIGIBILITY_REVIEWED, {
        entityId: applied.body.data.application.id,
      });
      expect(reviewAudit).toMatchObject({
        before: { status: 'Applied', review: { status: 'Pending' } },
        after: { status: 'Applied', review: { status: 'Approved', reason: 'Documents checked in person' } },
        reason: 'Documents checked in person',
      });
      expect(String(reviewAudit.actorId)).toBe(String(po._id));

      const shortlisted = await changeAppStatus(admin, applied.body.data.application.id, {
        status: 'Shortlisted',
      });
      expect(shortlisted.status).toBe(200);
      expect(shortlisted.body.data.application.status).toBe('Shortlisted');
    });
  });

  describe('Scenario 8: Registration closes automatically at the deadline', () => {
    it('lazy GET and the job close once each with REGISTRATION_CLOSED_AUTO', async () => {
      const student = await createStudentWithProfile();
      const now = Date.now();
      const pastDates = {
        registrationOpensAt: new Date(now - 3 * DAY),
        registrationClosesAt: new Date(now - HOUR),
        driveDate: new Date(now + 5 * DAY),
      };

      const lazyDrive = await createOpenDrive({ dates: pastDates, roleTitle: 'Lazy Close' });
      const firstGet = await getDrive(admin, lazyDrive._id);
      expect(firstGet.status).toBe(200);
      expect(firstGet.body.data.drive.status).toBe('Closed');

      const [lazyAudit] = await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, { entityId: lazyDrive._id });
      expect(lazyAudit).toMatchObject({
        before: { status: 'Open' },
        after: { status: 'Closed' },
        reason: 'Registration deadline passed',
      });
      const system = await User.findOne({ email: SYSTEM_EMAIL }).lean();
      expect(String(lazyAudit.actorId)).toBe(String(system._id));

      const applyRes = await applyTo(student, lazyDrive._id);
      expect(applyRes.status).toBe(409);
      expect(applyRes.body.message).toBe('Registration is closed');

      const jobDrive = await createOpenDrive({ dates: pastDates, roleTitle: 'Job Close' });
      expect(await closeExpiredDrives(new Date())).toBe(1);
      expect((await Drive.findById(jobDrive._id).lean()).status).toBe('Closed');
      expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, { entityId: jobDrive._id })).toHaveLength(1);

      expect(await closeExpiredDrives(new Date())).toBe(0);
      expect(await runRegistrationClose(new Date())).toBe(0);
      expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, { entityId: lazyDrive._id })).toHaveLength(1);
      expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, { entityId: jobDrive._id })).toHaveLength(1);

      const again = await getDrive(admin, lazyDrive._id);
      expect(again.body.data.drive.status).toBe('Closed');
      expect(await audits(AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, { entityId: lazyDrive._id })).toHaveLength(1);
    });
  });

  describe('Scenario 9: A coordinator is denied access outside their assignment', () => {
    it('allows scoped reads on drive X and returns 403 everywhere else', async () => {
      const driveX = await createDrive({
        status: 'InProgress',
        roleTitle: 'Drive X',
        targets: [targetFor(progTech), targetFor(progOther)],
      });
      const driveY = await createDrive({
        status: 'InProgress',
        roleTitle: 'Drive Y',
        targets: [targetFor(progTech)],
      });

      const studentIn = await createStudentWithProfile(progTech);
      const studentOut = await createStudentWithProfile(progOther);
      const appIn = await makeApplication({ student: studentIn, drive: driveX, prog: progTech, targetIndex: 0 });
      await makeApplication({
        student: studentOut,
        drive: driveX,
        prog: progOther,
        targetIndex: 1,
        status: 'Applied',
      });
      const appY = await makeApplication({ student: studentIn, drive: driveY, prog: progTech });

      expect((await select(admin, appIn._id, { type: 'fulltime' })).status).toBe(201);
      expect((await select(admin, appY._id, { type: 'fulltime' })).status).toBe(201);

      const coordinator = await createUser({ role: 'coordinator', name: 'Assigned Coord' });
      await assign(coordinator, driveX, {
        departmentId: deptA._id,
        categoryId: catTech._id,
        programmeIds: [progTech._id],
      });

      const applicantsX = await listApplicants(coordinator, driveX._id);
      expect(applicantsX.status).toBe(200);
      expect(applicantsX.body.data.map((a) => String(a.studentId))).toEqual([String(studentIn._id)]);

      const offersX = await listDriveOffers(coordinator, driveX._id);
      expect(offersX.status).toBe(200);
      expect(offersX.body.data.items).toHaveLength(1);

      const studentOffersIn = await listStudentOffers(coordinator, studentIn._id);
      expect(studentOffersIn.status).toBe(200);

      expect((await listApplicants(coordinator, driveY._id)).status).toBe(403);
      expect((await listDriveOffers(coordinator, driveY._id)).status).toBe(403);
      expect((await importResults(coordinator, driveY._id)).status).toBe(403);
      expect((await driveBoard(coordinator, driveY._id)).status).toBe(403);

      const roundY = await InterviewRound.create({
        driveId: driveY._id,
        name: 'Round Y',
        mode: 'offline',
        dateTime: ROUND_AT,
        createdBy: admin._id,
      });
      const panelY = await Panel.create(
        buildPanel({ roundId: roundY._id, driveId: driveY._id, createdBy: admin._id })
      );
      const entryY = await QueueEntry.create(
        buildQueueEntry({
          studentId: studentIn._id,
          panelId: panelY._id,
          roundId: roundY._id,
          driveId: driveY._id,
          position: 1,
          updatedBy: admin._id,
        })
      );
      expect((await patchQueueStatus(coordinator, entryY._id, { status: 'CalledToWaitingRoom' })).status).toBe(
        403
      );
      expect((await panelBoard(coordinator, panelY._id)).status).toBe(403);

      const missingId = oid();
      expect((await listApplicants(coordinator, missingId)).status).toBe(403);
      expect((await listDriveOffers(coordinator, missingId)).status).toBe(403);
      expect((await importResults(coordinator, missingId)).status).toBe(403);
      expect((await driveBoard(coordinator, missingId)).status).toBe(403);
      expect((await patchQueueStatus(coordinator, missingId, { status: 'CalledToWaitingRoom' })).status).toBe(
        403
      );

      expect((await listStudentOffers(coordinator, studentOut._id)).status).toBe(403);

      const unassigned = await createUser({ role: 'coordinator', name: 'Unassigned Coord' });
      for (const actor of [unassigned]) {
        expect((await listApplicants(actor, driveX._id)).status).toBe(403);
        expect((await listDriveOffers(actor, driveX._id)).status).toBe(403);
        expect((await importResults(actor, driveX._id)).status).toBe(403);
        expect((await driveBoard(actor, driveX._id)).status).toBe(403);
        expect((await listStudentOffers(actor, studentIn._id)).status).toBe(403);
        expect((await listApplicants(actor, driveY._id)).status).toBe(403);
        expect((await listDriveOffers(actor, driveY._id)).status).toBe(403);
        expect((await importResults(actor, driveY._id)).status).toBe(403);
        expect((await driveBoard(actor, driveY._id)).status).toBe(403);
        expect((await patchQueueStatus(actor, entryY._id, { status: 'CalledToWaitingRoom' })).status).toBe(403);
        expect((await listApplicants(actor, missingId)).status).toBe(403);
        expect((await listDriveOffers(actor, missingId)).status).toBe(403);
      }
    });
  });

  describe('Scenario 10: One cross-category drive shows different criteria for technical and management students', () => {
    it('same CGPA yields different eligibility and POs see their own targetIndex', async () => {
      const drive = await createOpenDrive({
        level: 'university',
        targets: [
          targetFor(progTech, { minCgpa: 7 }),
          targetFor(progMgmt, { minCgpa: 6 }),
        ],
      });

      const techStudent = await createStudentWithProfile(progTech, { cgpa: 6.5 });
      const mgmtStudent = await createStudentWithProfile(progMgmt, { cgpa: 6.5 });

      const techElig = await eligibility(techStudent, drive._id);
      expect(techElig.status).toBe(200);
      expect(techElig.body.data.status).toBe('NotEligible');
      expect(reasonCodes(techElig)).toContain('CGPA_BELOW');

      const mgmtElig = await eligibility(mgmtStudent, drive._id);
      expect(mgmtElig.status).toBe(200);
      expect(mgmtElig.body.data.status).toBe('Eligible');
      expect(reasonCodes(mgmtElig)).not.toContain('CGPA_BELOW');

      const poTech = await createPo(deptA, catTech);
      const poMgmt = await createPo(deptA, catMgmt);

      const techView = await getDrive(poTech, drive._id);
      expect(techView.status).toBe(200);
      expect(techView.body.data.drive.targets).toHaveLength(1);
      expect(techView.body.data.drive.targets[0]).toMatchObject({
        targetIndex: 0,
        programmeId: String(progTech._id),
        minCgpa: 7,
      });

      const mgmtView = await getDrive(poMgmt, drive._id);
      expect(mgmtView.status).toBe(200);
      expect(mgmtView.body.data.drive.targets).toHaveLength(1);
      expect(mgmtView.body.data.drive.targets[0]).toMatchObject({
        targetIndex: 1,
        programmeId: String(progMgmt._id),
        minCgpa: 6,
      });

      const adminView = await getDrive(admin, drive._id);
      expect(adminView.status).toBe(200);
      expect(adminView.body.data.drive.targets.map((t) => t.targetIndex)).toEqual([0, 1]);
    });
  });

  describe('Scenario 11: A queue status change reaches an authorized second screen in real time', () => {
    let harness;
    const openClients = [];

    afterEach(async () => {
      while (openClients.length > 0) {
        const client = openClients.pop();
        client.removeAllListeners();
        if (client.connected) client.disconnect();
        client.close();
      }
      setIo(null);
      if (harness) {
        await harness.close();
        harness = null;
      }
    });

    function track(client) {
      openClients.push(client);
      return client;
    }

    function connectClient(user) {
      return new Promise((resolve, reject) => {
        const socket = track(
          ioClient(harness.url, {
            transports: ['websocket'],
            forceNew: true,
            reconnection: false,
            auth: { token: tokenFor(user) },
          })
        );
        const onConnect = () => {
          cleanup();
          resolve(socket);
        };
        const onError = (err) => {
          cleanup();
          socket.close();
          reject(err);
        };
        const cleanup = () => {
          socket.off('connect', onConnect);
          socket.off('connect_error', onError);
        };
        socket.on('connect', onConnect);
        socket.on('connect_error', onError);
      });
    }

    function emitAck(socket, event, payload) {
      return new Promise((resolve) => {
        socket.emit(event, payload, (ack) => resolve(ack));
      });
    }

    async function joinRoom(socket, room) {
      const ack = await emitAck(socket, 'join', { room });
      expect(ack).toEqual({ ok: true });
    }

    function waitForEvent(socket, event, timeoutMs = 2000) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.off(event, onEvent);
          reject(new Error(`Timeout waiting for ${event}`));
        }, timeoutMs);
        const onEvent = (payload) => {
          clearTimeout(timer);
          resolve(payload);
        };
        socket.once(event, onEvent);
      });
    }

    function expectNoEvent(socket, event, ms = 500) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.off(event, onEvent);
          resolve();
        }, ms);
        const onEvent = (payload) => {
          clearTimeout(timer);
          socket.off(event, onEvent);
          reject(new Error(`Unexpected ${event}: ${JSON.stringify(payload)}`));
        };
        socket.on(event, onEvent);
      });
    }

    it('authorized clients get queue:updated; unauthorized get nothing', async () => {
      harness = await startSocketTestServer();
      setIo(harness.io);

      const drive = await createDrive({ status: 'InProgress' });
      const coordinator = await createUser({ role: 'coordinator', name: 'Queue Coord' });
      const volunteer = await createUser({ role: 'volunteer', name: 'Panel Vol' });
      const otherVolunteer = await createUser({ role: 'volunteer', name: 'Other Vol' });
      await assign(coordinator, drive, {
        departmentId: deptA._id,
        categoryId: catTech._id,
        programmeIds: [progTech._id],
      });
      await assign(volunteer, drive, undefined, { functions: ['interview_rooms'] });
      await assign(otherVolunteer, drive, undefined, { functions: ['interview_rooms'] });

      const round = await InterviewRound.create({
        driveId: drive._id,
        name: 'Technical Round',
        mode: 'offline',
        dateTime: ROUND_AT,
        createdBy: admin._id,
      });
      const panel = await Panel.create(
        buildPanel({
          roundId: round._id,
          driveId: drive._id,
          name: 'Panel A',
          room: 'Lab 1',
          volunteerIds: [volunteer._id],
          createdBy: admin._id,
        })
      );
      const otherPanel = await Panel.create(
        buildPanel({
          roundId: round._id,
          driveId: drive._id,
          name: 'Panel B',
          room: 'Lab 2',
          volunteerIds: [otherVolunteer._id],
          createdBy: admin._id,
        })
      );

      const student = await createStudentWithProfile(progTech);
      const otherStudent = await createStudentWithProfile(progTech);
      await makeApplication({ student, drive, status: 'Shortlisted' });
      await makeApplication({ student: otherStudent, drive, status: 'Shortlisted' });

      const entry = await QueueEntry.create(
        buildQueueEntry({
          studentId: student._id,
          panelId: panel._id,
          roundId: round._id,
          driveId: drive._id,
          status: 'NotArrived',
          position: 1,
          updatedBy: admin._id,
        })
      );
      await QueueEntry.create(
        buildQueueEntry({
          studentId: otherStudent._id,
          panelId: otherPanel._id,
          roundId: round._id,
          driveId: drive._id,
          status: 'NotArrived',
          position: 1,
          updatedBy: admin._id,
        })
      );

      const coordClient = await connectClient(coordinator);
      const volClient = await connectClient(volunteer);
      const otherVolClient = await connectClient(otherVolunteer);
      const otherStudentClient = await connectClient(otherStudent);
      const studentClient = await connectClient(student);

      await joinRoom(coordClient, `drive:${drive._id}`);
      await joinRoom(volClient, `panel:${panel._id}`);
      await joinRoom(otherVolClient, `panel:${otherPanel._id}`);

      const coordProbe = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timeout waiting for coordinator queue:updated')), 2000);
        coordClient.once('queue:updated', async (payload) => {
          try {
            const dbEntry = await QueueEntry.findById(entry._id).lean();
            const audit = await AuditLog.findOne({
              action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
              entityId: entry._id,
              'after.status': 'CalledToWaitingRoom',
            }).lean();
            clearTimeout(timer);
            resolve({ payload, dbEntry, audit });
          } catch (err) {
            clearTimeout(timer);
            reject(err);
          }
        });
      });

      const studentQueueEvent = waitForEvent(studentClient, 'queue:updated', 2000);
      const studentNotifEvent = waitForEvent(studentClient, 'notification:new', 2000);
      const noneOtherVol = expectNoEvent(otherVolClient, 'queue:updated', 500);
      const noneOtherStudent = expectNoEvent(otherStudentClient, 'queue:updated', 500);

      const res = await patchQueueStatus(volunteer, entry._id, { status: 'CalledToWaitingRoom' });
      expect(res.status).toBe(200);

      const called = await coordProbe;
      expect(Object.keys(called.payload).sort()).toEqual([...QUEUE_KEYS].sort());
      expect(called.payload).toMatchObject({
        driveId: String(drive._id).toLowerCase(),
        panelId: String(panel._id).toLowerCase(),
        roundId: String(round._id).toLowerCase(),
        entryId: String(entry._id).toLowerCase(),
        status: 'CalledToWaitingRoom',
        action: 'status',
      });
      expect(typeof called.payload.at).toBe('string');
      expect(called.dbEntry.status).toBe('CalledToWaitingRoom');
      expect(called.audit).toBeTruthy();
      expect(String(called.audit.actorId)).toBe(String(volunteer._id));
      expect(called.audit.before).toMatchObject({ status: 'NotArrived' });
      expect(called.audit.after).toMatchObject({ status: 'CalledToWaitingRoom' });

      const [studentPayload, notifPayload] = await Promise.all([studentQueueEvent, studentNotifEvent]);
      expect(Object.keys(studentPayload).sort()).toEqual([...QUEUE_KEYS].sort());
      expect(studentPayload.status).toBe('CalledToWaitingRoom');
      expect(Object.keys(notifPayload).sort()).toEqual(['at', 'type'].sort());
      expect(notifPayload.type).toBe('queue_status');

      await Promise.all([noneOtherVol, noneOtherStudent]);
      void volClient;
    });
  });
});
