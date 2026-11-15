const mongoose = require('mongoose');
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
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const PolicyRule = require('../src/models/PolicyRule');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { getSystemUserId } = require('../src/services/systemUser');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const offerChoice = require('../src/services/offerChoiceService');
const { FALLBACK_NOTE } = offerChoice;
const logger = require('../src/utils/logger');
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
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const REASON = 'Company confirmed a later joining date works better';
const oid = () => new mongoose.Types.ObjectId();

const select = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/select`).set(authHeader(actor)).send(body);
const putStatus = (actor, id, body) =>
  request(app).put(`/api/offers/${id}/status`).set(authHeader(actor)).send(body);
const decline = (actor, id, body) =>
  request(app).post(`/api/offers/${id}/decline`).set(authHeader(actor)).send(body);
const choose = (actor, body) =>
  request(app).post('/api/offers/choose').set(authHeader(actor)).send(body);
const override = (actor, id, body) =>
  request(app).post(`/api/offers/${id}/override`).set(authHeader(actor)).send(body);
const eligibility = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/eligibility`).set(authHeader(actor));
const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();
const reasonCodes = (res) => (res.body.data.reasons || []).map((r) => r.code);

let admin;
let deptA;
let deptB;
let catX;
let catY;
let progAX;
let progBX;
let progAY;
let session;
let company;
let enrollmentSeq = 0;

const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const targetFor = (prog) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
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
      targets: [targetFor(progAX), targetFor(progBX), targetFor(progAY)],
      ...overrides,
    })
  );

const createStudentUser = (prog = progAX) =>
  createUser({ role: 'student', departmentId: prog.departmentId, categoryId: prog.categoryId });

const createStudentWithProfile = async (prog = progAX, profileOverrides = {}) => {
  const user = await createStudentUser(prog);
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
  prog = progAX,
  status = 'Shortlisted',
  held = false,
  snapshot = {},
  ...rest
}) => {
  const owner = student || (await createStudentUser(prog));
  enrollmentSeq += 1;
  return Application.create(
    buildApplication({
      studentId: owner._id,
      driveId: drive._id,
      targetIndex: 0,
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
        projects: [{ title: 'Secret project', description: 'Hidden', link: 'https://example.com/p' }],
        links: ['https://github.com/hidden'],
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
      functions: ['results_status'],
      ...(scope === undefined ? {} : { scope }),
      ...overrides,
    })
  );

const selectFulltime = async (student, drive) => {
  const application = await makeApplication({ student, drive, status: 'Shortlisted' });
  const res = await select(admin, application._id, { type: 'fulltime' });
  expect(res.status).toBe(201);
  return Offer.findById(res.body.data.offer.id).lean();
};

const twoFulltimeOffers = async (student) => {
  const drive1 = await createDrive({ roleTitle: 'Role A' });
  const company2 = await Company.create(buildCompany({ name: `Co ${Date.now()}` }));
  const drive2 = await createDrive({ roleTitle: 'Role B', companyId: company2._id });
  const o1 = await selectFulltime(student, drive1);
  const o2 = await selectFulltime(student, drive2);
  return { drive1, drive2, o1, o2 };
};

// Build real fallback state: past deadlines + joining dates, then resolveExpiredChoices.
const applyFallback = async (student, offers, joiningDates) => {
  const past = new Date('2026-01-01T00:00:00.000Z');
  for (let i = 0; i < offers.length; i += 1) {
    await Offer.collection.updateOne(
      { _id: offers[i]._id },
      {
        $set: {
          choiceDeadline: past,
          joiningDate: joiningDates[i],
          createdAt: new Date(`2026-11-0${i + 1}T00:00:00.000Z`),
        },
      }
    );
  }
  await offerChoice.resolveExpiredChoices({ studentId: student._id, now: new Date() });
  const reloaded = await Offer.find({ studentId: student._id }).lean();
  const winner = reloaded.find((o) => o.isFinal === true);
  const declined = reloaded.filter((o) => o.status === 'Declined');
  return { winner, declined, offers: reloaded };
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
    CoordinatorAssignment.init(),
    AuditLog.init(),
    Notification.init(),
    PolicyRule.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  [deptA, deptB] = await Promise.all([Department.create(buildDepartment()), Department.create(buildDepartment())]);
  [catX, catY] = await Promise.all([Category.create(buildCategory()), Category.create(buildCategory())]);
  [progAX, progBX, progAY] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: catX._id })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: catY._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('POST /api/offers/:id/override happy path (T-O7, D161)', () => {
  async function expectSuccessfulOverride(actor, targetId, student, previousStatus) {
    const beforeAudits = await audits(AUDIT_ACTIONS.OFFER_OVERRIDDEN);
    const res = await override(actor, targetId, { reason: REASON });
    expect(res.status).toBe(200);
    expect(res.body.data.offers).toEqual(expect.any(Array));

    const restored = await Offer.findById(targetId).lean();
    expect(restored.status).toBe(previousStatus);
    expect(restored.isFinal).toBe(true);
    expect(restored.choiceDeadline).toBeFalsy();
    expect(restored.history.at(-1)).toMatchObject({
      status: previousStatus,
      note: `Override: ${REASON}`,
    });
    expect(String(restored.history.at(-1).by)).toBe(String(actor._id));

    const finals = await Offer.find({ studentId: student._id, isFinal: true }).lean();
    expect(finals).toHaveLength(1);
    expect(String(finals[0]._id)).toBe(String(targetId));

    const declined = await Offer.find({
      studentId: student._id,
      status: 'Declined',
      isFinal: false,
    }).lean();
    expect(declined.length).toBeGreaterThanOrEqual(1);
    const oldWinner = declined.find((o) =>
      (o.history || []).some((h) => h.note === REASON && String(h.by) === String(actor._id))
    );
    expect(oldWinner).toBeTruthy();
    expect(oldWinner.history.at(-1)).toMatchObject({ status: 'Declined', note: REASON });
    expect(String(oldWinner.history.at(-1).by)).toBe(String(actor._id));
    expect(oldWinner.choiceDeadline).toBeFalsy();

    const overrideAudits = await audits(AUDIT_ACTIONS.OFFER_OVERRIDDEN);
    expect(overrideAudits.length - beforeAudits.length).toBe(2);
    const fresh = overrideAudits.slice(beforeAudits.length);
    expect(fresh.every((a) => a.reason === REASON)).toBe(true);
    expect(fresh.every((a) => String(a.actorId) === String(actor._id))).toBe(true);

    const notes = await notificationsOf(student, { type: 'result' });
    expect(notes.some((n) => /placement cell changed your final offer/i.test(n.message))).toBe(true);

    const normalDrive = await createDrive({
      status: 'Open',
      isDream: false,
      companyId: (await Company.create(buildCompany({ name: `Block ${Date.now()}` })))._id,
    });
    const elig = await eligibility(student, normalDrive._id);
    expect(elig.status).toBe(200);
    expect(reasonCodes(elig)).toContain('ONE_OFFER_BLOCKED');

    return { restored, oldWinner, res };
  }

  it('admin restores Selected after fallback', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { winner, declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    expect(winner).toBeTruthy();
    expect(declined).toHaveLength(1);
    expect(declined[0].status).toBe('Declined');
    const before = declined[0].history[declined[0].history.length - 2].status;
    expect(before).toBe('Selected');
    await expectSuccessfulOverride(admin, declined[0]._id, student, 'Selected');
  });

  it('PO in scope restores OfferLetterReceived after fallback', async () => {
    const student = await createStudentWithProfile(progAX);
    const { o1, o2 } = await twoFulltimeOffers(student);
    await putStatus(admin, o1._id, { status: 'OfferLetterReceived', joiningDate: '2027-02-01' });
    await putStatus(admin, o2._id, { status: 'OfferLetterReceived', joiningDate: '2027-01-01' });
    const reloaded = await Offer.find({ studentId: student._id }).lean();
    const { declined } = await applyFallback(
      student,
      reloaded,
      [new Date('2027-02-01T00:00:00.000Z'), new Date('2027-01-01T00:00:00.000Z')]
    );
    expect(declined).toHaveLength(1);
    expect(declined[0].history[declined[0].history.length - 2].status).toBe('OfferLetterReceived');
    const po = await createPo(deptA, catX);
    await expectSuccessfulOverride(po, declined[0]._id, student, 'OfferLetterReceived');
  });

  it('coordinator with results_status and scope restores Accepted after fallback', async () => {
    const student = await createStudentWithProfile(progAX);
    const { drive1, drive2, o1, o2 } = await twoFulltimeOffers(student);
    await putStatus(admin, o1._id, { status: 'OfferLetterReceived', joiningDate: '2027-02-01' });
    await putStatus(admin, o2._id, { status: 'OfferLetterReceived', joiningDate: '2027-01-01' });
    await request(app).post(`/api/offers/${o1._id}/accept`).set(authHeader(student)).send({});
    await request(app).post(`/api/offers/${o2._id}/accept`).set(authHeader(student)).send({});
    const reloaded = await Offer.find({ studentId: student._id }).lean();
    const { declined } = await applyFallback(
      student,
      reloaded,
      [new Date('2027-02-01T00:00:00.000Z'), new Date('2027-01-01T00:00:00.000Z')]
    );
    expect(declined).toHaveLength(1);
    expect(declined[0].history[declined[0].history.length - 2].status).toBe('Accepted');

    const coordinator = await createUser({ role: 'coordinator' });
    const targetDriveId = declined[0].driveId;
    await assign(coordinator, { _id: targetDriveId }, { departmentId: deptA._id, categoryId: catX._id });
    // Also assign on the other drive so setup is realistic; access is checked on the target only.
    const otherDriveId = String(targetDriveId) === String(drive1._id) ? drive2._id : drive1._id;
    await assign(coordinator, { _id: otherDriveId }, { departmentId: deptA._id, categoryId: catX._id });

    await expectSuccessfulOverride(coordinator, declined[0]._id, student, 'Accepted');
  });
});

describe('POST /api/offers/:id/override 409 cases (D161)', () => {
  it('target is not Declined', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { winner } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    expect((await override(admin, winner._id, { reason: REASON })).status).toBe(409);
  });

  it('target declined by the student with a reason', async () => {
    const student = await createStudentWithProfile();
    const { o1 } = await twoFulltimeOffers(student);
    expect((await decline(student, o1._id, { reason: 'I am not interested now' })).status).toBe(200);
    expect((await override(admin, o1._id, { reason: REASON })).status).toBe(409);
  });

  it('target declined by choose ("Not chosen") after the student chose', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    expect((await choose(student, { offerId: String(o1._id) })).status).toBe(200);
    expect((await override(admin, o2._id, { reason: REASON })).status).toBe(409);
  });

  it('final offer came from the student choose (no fallback audit)', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    expect((await choose(student, { offerId: String(o1._id) })).status).toBe(200);
    const systemUserId = await getSystemUserId();
    // Forge fallback-looking history on the declined offer while the final came from choose.
    await Offer.findByIdAndUpdate(o2._id, {
      $set: {
        history: [
          { status: 'Selected', by: admin._id, at: new Date('2026-11-01T00:00:00Z') },
          { status: 'Declined', by: systemUserId, at: new Date(), note: FALLBACK_NOTE },
        ],
      },
    });
    expect((await override(admin, o2._id, { reason: REASON })).status).toBe(409);
  });

  it('override of the old winner after a first override (last history by the actor)', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { winner, declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    expect((await override(admin, declined[0]._id, { reason: REASON })).status).toBe(200);
    // Old winner is now Declined by the actor; overriding it again must fail.
    expect((await override(admin, winner._id, { reason: 'Trying to reverse again after override' })).status).toBe(
      409
    );
  });

  it('student with no final offer', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const systemUserId = await getSystemUserId();
    await Offer.findByIdAndUpdate(o1._id, {
      $set: {
        status: 'Declined',
        isFinal: false,
        history: [
          { status: 'Selected', by: admin._id, at: new Date('2026-11-01T00:00:00Z') },
          { status: 'Declined', by: systemUserId, at: new Date(), note: FALLBACK_NOTE },
        ],
      },
      $unset: { choiceDeadline: 1 },
    });
    await Offer.findByIdAndUpdate(o2._id, {
      $set: { status: 'Declined', isFinal: false },
      $unset: { choiceDeadline: 1 },
    });
    expect((await override(admin, o1._id, { reason: REASON })).status).toBe(409);
  });

  it('internship offers are never targets', async () => {
    const student = await createStudentWithProfile();
    const drive = await createDrive();
    const app = await makeApplication({ student, drive, status: 'Shortlisted' });
    const res = await select(admin, app._id, {
      type: 'internship',
      startDate: '2026-12-01',
      endDate: '2027-03-01',
    });
    expect(res.status).toBe(201);
    const internId = res.body.data.offer.id;
    expect((await override(admin, internId, { reason: REASON })).status).toBe(409);
  });
});

describe('POST /api/offers/:id/override validation 400', () => {
  it('missing reason, too short, too long, and unknown field', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    const id = declined[0]._id;

    expect((await override(admin, id, {})).status).toBe(400);
    expect((await override(admin, id, { reason: 'abcd' })).status).toBe(400);
    expect((await override(admin, id, { reason: 'x'.repeat(501) })).status).toBe(400);
    expect((await override(admin, id, { reason: REASON, extra: true })).status).toBe(400);
  });
});

describe('POST /api/offers/:id/override access 403 (D136, D28)', () => {
  it('student, volunteer and training get 403', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    const volunteer = await createUser({ role: 'volunteer' });
    const training = await createUser({ role: 'training' });
    for (const actor of [student, volunteer, training]) {
      expect((await override(actor, declined[0]._id, { reason: REASON })).status).toBe(403);
    }
  });

  it('PO out of scope 403', async () => {
    const student = await createStudentWithProfile(progAX);
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    const poOut = await createPo(deptB, catX);
    expect((await override(poOut, declined[0]._id, { reason: REASON })).status).toBe(403);
  });

  it('coordinator without results_status, without scope, and unassigned (same for existing and missing)', async () => {
    const student = await createStudentWithProfile(progAX);
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    const targetId = declined[0]._id;
    const targetDriveId = declined[0].driveId;
    const missingId = oid();

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(wrongFn, { _id: targetDriveId }, { departmentId: deptA._id }, { functions: ['registration_verification'] });
    expect((await override(wrongFn, targetId, { reason: REASON })).status).toBe(403);
    expect((await override(wrongFn, missingId, { reason: REASON })).status).toBe(403);

    const noScope = await createUser({ role: 'coordinator' });
    await assign(noScope, { _id: targetDriveId });
    expect((await override(noScope, targetId, { reason: REASON })).status).toBe(403);
    expect((await override(noScope, missingId, { reason: REASON })).status).toBe(403);

    const unassigned = await createUser({ role: 'coordinator' });
    const existingRes = await override(unassigned, targetId, { reason: REASON });
    const missingRes = await override(unassigned, missingId, { reason: REASON });
    expect(existingRes.status).toBe(403);
    expect(missingRes.status).toBe(403);
    expect(existingRes.body.code).toBe(missingRes.body.code);
  });

  it('self-mutation (the offer student is the caller) gives 403', async () => {
    const po = await createPo(deptA, catX);
    await StudentProfile.create(
      buildStudentProfile({
        userId: po._id,
        programmeId: progAX._id,
        departmentId: deptA._id,
        categoryId: catX._id,
        batch: 2027,
        completedSemesters: 2,
        cgpa: 8.2,
        tenthPercent: 90,
        twelfthPercent: 85,
        verified: true,
        declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      })
    );
    const { o1, o2 } = await twoFulltimeOffers(po);
    const { declined } = await applyFallback(po, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    const res = await override(po, declined[0]._id, { reason: REASON });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/own record/i);
  });
});

describe('POST /api/offers/:id/override concurrency', () => {
  it('two simultaneous overrides of different declined offers: one 200 and one 409', async () => {
    const student = await createStudentWithProfile();
    const drives = [];
    const offers = [];
    for (let i = 0; i < 3; i += 1) {
      const co = await Company.create(buildCompany({ name: `Conc ${i}` }));
      drives.push(await createDrive({ companyId: co._id, roleTitle: `R${i}` }));
      offers.push(await selectFulltime(student, drives[i]));
    }
    const { declined } = await applyFallback(student, offers, [
      new Date('2027-03-01T00:00:00.000Z'),
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    expect(declined).toHaveLength(2);

    const [a, b] = await Promise.all([
      override(admin, declined[0]._id, { reason: REASON }),
      override(admin, declined[1]._id, { reason: 'Alternate company timeline works better' }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const finals = await Offer.find({ studentId: student._id, isFinal: true }).lean();
    expect(finals).toHaveLength(1);
  });
});

describe('POST /api/offers/:id/override compensation (D161)', () => {
  it('step 2 failure reverts the final offer and writes no OFFER_OVERRIDDEN', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { winner, declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);
    const targetId = declined[0]._id;
    const previousFinalStatus = winner.status;

    const original = Offer.findOneAndUpdate.bind(Offer);
    jest.spyOn(Offer, 'findOneAndUpdate').mockImplementation((filter, update, options) => {
      if (
        filter &&
        filter.status === 'Declined' &&
        filter.isFinal === false &&
        String(filter._id) === String(targetId)
      ) {
        return { lean: async () => null };
      }
      return original(filter, update, options);
    });

    const before = await audits(AUDIT_ACTIONS.OFFER_OVERRIDDEN);
    const res = await override(admin, targetId, { reason: REASON });
    expect(res.status).toBe(409);

    const restoredFinal = await Offer.findById(winner._id).lean();
    expect(restoredFinal.status).toBe(previousFinalStatus);
    expect(restoredFinal.isFinal).toBe(true);
    expect(restoredFinal.history.at(-1).note).toBe('Override reverted');
    expect(String(restoredFinal.history.at(-1).by)).toBe(String(admin._id));

    const after = await audits(AUDIT_ACTIONS.OFFER_OVERRIDDEN);
    expect(after.length).toBe(before.length);

    const stillDeclined = await Offer.findById(targetId).lean();
    expect(stillDeclined.status).toBe('Declined');
    expect(stillDeclined.isFinal).toBe(false);
  });
});

describe('POST /api/offers/:id/override lazy resolve failure (D156)', () => {
  it('a failed lazy resolve is logged and the override continues', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const { declined } = await applyFallback(student, [o1, o2], [
      new Date('2027-02-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    ]);

    jest.spyOn(offerChoice, 'resolveExpiredChoices').mockRejectedValueOnce(
      Object.assign(new Error('lazy fail'), { name: 'LazyFailError' })
    );
    const error = jest.spyOn(logger, 'error');
    const res = await override(admin, declined[0]._id, { reason: REASON });
    expect(res.status).toBe(200);
    expect(error).toHaveBeenCalled();
    const logged = error.mock.calls.map((c) => c.map(String).join(' ')).join(' ');
    expect(logged).toContain('LazyFailError');
  });
});
