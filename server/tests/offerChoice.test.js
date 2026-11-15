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
const { SYSTEM_EMAIL } = require('../src/services/systemUser');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const {
  seedDefaultPolicy,
  setPolicy,
  getPolicy,
  _resetPolicyCacheForTests,
} = require('../src/services/policyService');
const offerChoice = require('../src/services/offerChoiceService');
const { FALLBACK_NOTE } = offerChoice;
const notificationService = require('../src/services/notificationService');
const { runOfferFallback } = require('../src/jobs/offerFallbackJob');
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
  buildOffer,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const select = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/select`).set(authHeader(actor)).send(body);
const putStatus = (actor, id, body) =>
  request(app).put(`/api/offers/${id}/status`).set(authHeader(actor)).send(body);
const decline = (actor, id, body) =>
  request(app).post(`/api/offers/${id}/decline`).set(authHeader(actor)).send(body);
const choose = (actor, body) =>
  request(app).post('/api/offers/choose').set(authHeader(actor)).send(body);
const listStudentOffers = (actor, userId) =>
  request(app).get(`/api/students/${userId}/offers`).set(authHeader(actor));
const listDriveOffers = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/offers`).set(authHeader(actor));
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

const selectFulltime = async (student, drive, now) => {
  const application = await makeApplication({ student, drive, status: 'Shortlisted' });
  const res = await select(admin, application._id, { type: 'fulltime' });
  expect(res.status).toBe(201);
  const offer = await Offer.findById(res.body.data.offer.id).lean();
  if (now) {
    // keep createdAt controllable when needed via direct update in tests
  }
  return offer;
};

const twoFulltimeOffers = async (student, now = new Date()) => {
  const drive1 = await createDrive({ roleTitle: 'Role A' });
  const drive2 = await createDrive({ roleTitle: 'Role B', companyId: company._id });
  const company2 = await Company.create(buildCompany({ name: `Co ${Date.now()}` }));
  await Drive.findByIdAndUpdate(drive2._id, { companyId: company2._id });
  const o1 = await selectFulltime(student, drive1, now);
  const o2 = await selectFulltime(student, drive2, now);
  return { drive1, drive2, o1, o2 };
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

describe('choice deadline sync (D141, D153)', () => {
  it('two fulltime offers share now + offerChoiceDeadlineDays and notify once', async () => {
    const student = await createStudentWithProfile();
    const drive1 = await createDrive();
    const company2 = await Company.create(buildCompany({ name: 'TCS Choice' }));
    const drive2 = await createDrive({ companyId: company2._id, roleTitle: 'Analyst' });
    const app1 = await makeApplication({ student, drive: drive1, status: 'Shortlisted' });
    const app2 = await makeApplication({ student, drive: drive2, status: 'Shortlisted' });

    expect((await select(admin, app1._id, { type: 'fulltime' })).status).toBe(201);
    let offers = await Offer.find({ studentId: student._id }).lean();
    expect(offers).toHaveLength(1);
    expect(offers[0].choiceDeadline).toBeFalsy();

    const before = Date.now();
    expect((await select(admin, app2._id, { type: 'fulltime' })).status).toBe(201);
    const after = Date.now();
    offers = await Offer.find({ studentId: student._id }).lean();
    expect(offers).toHaveLength(2);
    const d0 = new Date(offers[0].choiceDeadline).getTime();
    const d1 = new Date(offers[1].choiceDeadline).getTime();
    expect(d0).toBe(d1);
    expect(d0).toBeGreaterThanOrEqual(before + 3 * DAY);
    expect(d0).toBeLessThanOrEqual(after + 3 * DAY);

    const notes = await notificationsOf(student, { type: 'offer_choice_deadline' });
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toMatch(/IST/);
  });

  it('setting offerChoiceDeadlineDays to 5 gives a 5-day deadline', async () => {
    const now = new Date('2026-11-10T10:00:00.000Z');
    await setPolicy({
      key: 'offerChoiceDeadlineDays',
      value: 5,
      actor: admin,
      reason: 'Test five day window',
    });
    const student = await createStudentWithProfile();
    const drive1 = await createDrive();
    const company2 = await Company.create(buildCompany({ name: 'FiveDay Co' }));
    const drive2 = await createDrive({ companyId: company2._id });
    const app1 = await makeApplication({ student, drive: drive1, status: 'Shortlisted' });
    const app2 = await makeApplication({ student, drive: drive2, status: 'Shortlisted' });
    expect((await select(admin, app1._id, { type: 'fulltime' })).status).toBe(201);
    expect((await select(admin, app2._id, { type: 'fulltime' })).status).toBe(201);

    await Offer.updateMany({ studentId: student._id }, { $unset: { choiceDeadline: 1 } });
    await offerChoice.syncChoiceDeadline(student._id, now);

    const offers = await Offer.find({ studentId: student._id }).lean();
    const expected = new Date(now.getTime() + 5 * DAY);
    expect(offers.every((o) => new Date(o.choiceDeadline).getTime() === expected.getTime())).toBe(true);
  });

  it('one offer alone or internship plus fulltime has no deadline', async () => {
    const student = await createStudentWithProfile();
    const drive1 = await createDrive();
    const app1 = await makeApplication({ student, drive: drive1, status: 'Shortlisted' });
    expect((await select(admin, app1._id, { type: 'fulltime' })).status).toBe(201);
    expect((await Offer.findOne({ studentId: student._id }).lean()).choiceDeadline).toBeFalsy();

    const student2 = await createStudentWithProfile();
    const dA = await createDrive();
    const company2 = await Company.create(buildCompany({ name: 'Intern Co' }));
    const dB = await createDrive({ companyId: company2._id });
    const a1 = await makeApplication({ student: student2, drive: dA, status: 'Shortlisted' });
    const a2 = await makeApplication({ student: student2, drive: dB, status: 'Shortlisted' });
    expect((await select(admin, a1._id, { type: 'internship', startDate: '2026-12-01', endDate: '2027-03-01' })).status).toBe(
      201
    );
    expect((await select(admin, a2._id, { type: 'fulltime' })).status).toBe(201);
    const offers = await Offer.find({ studentId: student2._id }).lean();
    expect(offers.every((o) => !o.choiceDeadline)).toBe(true);
  });

  it('a third offer inherits the existing deadline', async () => {
    const student = await createStudentWithProfile();
    const drives = [];
    for (let i = 0; i < 3; i += 1) {
      const co = await Company.create(buildCompany({ name: `Inherit ${i}` }));
      drives.push(await createDrive({ companyId: co._id, roleTitle: `R${i}` }));
    }
    const app1 = await makeApplication({ student, drive: drives[0], status: 'Shortlisted' });
    const app2 = await makeApplication({ student, drive: drives[1], status: 'Shortlisted' });
    expect((await select(admin, app1._id, { type: 'fulltime' })).status).toBe(201);
    expect((await select(admin, app2._id, { type: 'fulltime' })).status).toBe(201);

    const existing = (await Offer.find({ studentId: student._id }).lean())[0].choiceDeadline;
    const app3 = await makeApplication({ student, drive: drives[2], status: 'Shortlisted' });
    expect((await select(admin, app3._id, { type: 'fulltime' })).status).toBe(201);
    const offers = await Offer.find({ studentId: student._id }).lean();
    expect(offers).toHaveLength(3);
    expect(offers.every((o) => new Date(o.choiceDeadline).getTime() === new Date(existing).getTime())).toBe(true);
    expect(await Notification.countDocuments({ userId: student._id, type: 'offer_choice_deadline' })).toBe(1);
  });

  it('decline or cancel one of two clears the remaining deadline; cancel sets isFinal false', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    expect((await Offer.findById(o1._id).lean()).choiceDeadline).toBeTruthy();

    expect(
      (await putStatus(admin, o1._id, { status: 'Declined', reason: 'Student not interested enough' })).status
    ).toBe(200);
    expect((await Offer.findById(o2._id).lean()).choiceDeadline).toBeFalsy();

    const student2 = await createStudentWithProfile();
    const pair = await twoFulltimeOffers(student2);
    await Offer.findByIdAndUpdate(pair.o1._id, { isFinal: true });
    expect(
      (
        await putStatus(admin, pair.o1._id, {
          status: 'CancelledByCompany',
          reason: 'Company withdrew the offer',
        })
      ).status
    ).toBe(200);
    const cancelled = await Offer.findById(pair.o1._id).lean();
    expect(cancelled.isFinal).toBe(false);
    expect((await Offer.findById(pair.o2._id).lean()).choiceDeadline).toBeFalsy();
  });

  it('a new offer after a final choice clears isFinal and starts a fresh deadline', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    await Offer.findByIdAndUpdate(o2._id, { status: 'Declined', $unset: { choiceDeadline: 1 } });
    await Offer.findByIdAndUpdate(o1._id, { isFinal: true, $unset: { choiceDeadline: 1 } });

    const co = await Company.create(buildCompany({ name: 'Fresh Deadline Co' }));
    const drive3 = await createDrive({ companyId: co._id });
    const app3 = await makeApplication({ student, drive: drive3, status: 'Shortlisted' });
    const before = Date.now();
    expect((await select(admin, app3._id, { type: 'fulltime' })).status).toBe(201);
    const after = Date.now();

    const active = await Offer.find({
      studentId: student._id,
      status: { $in: ['Selected', 'OfferLetterReceived', 'Accepted'] },
    }).lean();
    expect(active).toHaveLength(2);
    expect(active.every((o) => o.isFinal === false)).toBe(true);
    const deadline = new Date(active[0].choiceDeadline).getTime();
    expect(active.every((o) => new Date(o.choiceDeadline).getTime() === deadline)).toBe(true);
    expect(deadline).toBeGreaterThanOrEqual(before + 3 * DAY);
    expect(deadline).toBeLessThanOrEqual(after + 3 * DAY);
  });
});

describe('POST /api/offers/choose (T-O5, D142)', () => {
  it('choose before the deadline finals the chosen offer and declines the other', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);

    const res = await choose(student, { offerId: String(o1._id) });
    expect(res.status).toBe(200);
    expect(res.body.data.offers).toHaveLength(2);

    const chosen = await Offer.findById(o1._id).lean();
    const other = await Offer.findById(o2._id).lean();
    expect(chosen.isFinal).toBe(true);
    expect(chosen.choiceDeadline).toBeFalsy();
    expect(other.status).toBe('Declined');
    expect(other.choiceDeadline).toBeFalsy();
    expect(other.history.at(-1)).toMatchObject({ status: 'Declined', note: 'Not chosen' });

    expect(await audits(AUDIT_ACTIONS.OFFER_CHOSEN, { entityId: o1._id })).toHaveLength(1);
    expect(await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED, { entityId: o2._id })).toEqual(
      expect.arrayContaining([expect.objectContaining({ after: { status: 'Declined' } })])
    );
    const notes = await notificationsOf(student, { type: 'result' });
    expect(notes.some((n) => /chose/i.test(n.message))).toBe(true);
  });

  it('choose after the deadline gives 409 because fallback already applied', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const past = new Date('2026-01-01T00:00:00.000Z');
    await Offer.updateMany(
      { _id: { $in: [o1._id, o2._id] } },
      {
        $set: {
          choiceDeadline: past,
          joiningDate: new Date('2027-01-15T00:00:00.000Z'),
        },
      }
    );
    await Offer.findByIdAndUpdate(o1._id, { joiningDate: new Date('2027-01-10T00:00:00.000Z') });

    const res = await choose(student, { offerId: String(o2._id) });
    expect(res.status).toBe(409);
    expect((await Offer.findById(o1._id).lean()).isFinal).toBe(true);
    expect((await Offer.findById(o2._id).lean()).status).toBe('Declined');
  });

  it('choose another student offer 404; outside set 409; one offer 409; staff 403', async () => {
    const student = await createStudentWithProfile();
    const other = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const drive = await createDrive();
    const app = await makeApplication({ student, drive, status: 'Shortlisted' });
    // Cannot select third fulltime while two exist without affecting set — use direct internship offer
    const internApp = await makeApplication({
      student,
      drive: await createDrive({ companyId: (await Company.create(buildCompany({ name: 'Intern Only' })))._id }),
      status: 'Selected',
    });
    const intern = await Offer.create(
      buildOffer({
        studentId: student._id,
        driveId: internApp.driveId,
        applicationId: internApp._id,
        type: 'internship',
        status: 'Selected',
        recordedBy: admin._id,
        startDate: new Date('2026-12-01'),
        endDate: new Date('2027-03-01'),
        history: [{ status: 'Selected', by: admin._id, at: new Date() }],
      })
    );

    expect((await choose(student, { offerId: String(o1._id) })).status).toBe(200);
    // o2 now Declined — choosing it is outside the set
    expect((await choose(student, { offerId: String(o2._id) })).status).toBe(409);
    expect((await choose(other, { offerId: String(o1._id) })).status).toBe(404);
    expect((await choose(student, { offerId: String(intern._id) })).status).toBe(409);

    const alone = await createStudentWithProfile();
    const aloneDrive = await createDrive({
      companyId: (await Company.create(buildCompany({ name: 'Alone Co' })))._id,
    });
    const aloneOffer = await selectFulltime(alone, aloneDrive);
    expect((await choose(alone, { offerId: String(aloneOffer._id) })).status).toBe(409);

    expect((await choose(admin, { offerId: String(o1._id) })).status).toBe(403);
    const volunteer = await createUser({ role: 'volunteer' });
    expect((await choose(volunteer, { offerId: String(o1._id) })).status).toBe(403);
    expect(app).toBeTruthy();
  });

  it('two simultaneous chooses of different offers: one 200 and one 409', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    const [a, b] = await Promise.all([
      choose(student, { offerId: String(o1._id) }),
      choose(student, { offerId: String(o2._id) }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    const finals = await Offer.find({ studentId: student._id, isFinal: true }).lean();
    expect(finals).toHaveLength(1);
    const declined = await Offer.find({ studentId: student._id, status: 'Declined' }).lean();
    expect(declined).toHaveLength(1);
  });
});

describe('offer fallback (T-O6, D143, D156)', () => {
  async function expiredPair(student, { join1, join2, createdSkewMs = 0 } = {}) {
    const { o1, o2 } = await twoFulltimeOffers(student);
    const past = new Date('2026-01-01T00:00:00.000Z');
    const created1 = new Date('2026-11-01T00:00:00.000Z');
    const created2 = new Date(created1.getTime() + createdSkewMs);
    const set1 = { choiceDeadline: past, createdAt: created1 };
    const set2 = { choiceDeadline: past, createdAt: created2 };
    if (join1 != null) set1.joiningDate = join1;
    if (join2 != null) set2.joiningDate = join2;
    await Offer.collection.updateOne({ _id: o1._id }, { $set: set1 });
    await Offer.collection.updateOne({ _id: o2._id }, { $set: set2 });
    if (join1 === null) await Offer.collection.updateOne({ _id: o1._id }, { $unset: { joiningDate: 1 } });
    if (join2 === null) await Offer.collection.updateOne({ _id: o2._id }, { $unset: { joiningDate: 1 } });
    return { o1, o2, past };
  }

  it('GET student offers applies earliest joiningDate fallback with system history and audits', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await expiredPair(student, {
      join1: new Date('2027-02-01T00:00:00.000Z'),
      join2: new Date('2027-01-15T00:00:00.000Z'),
    });

    const res = await listStudentOffers(student, student._id);
    expect(res.status).toBe(200);
    expect(res.body.data.choice.pending).toBe(false);

    const winner = await Offer.findById(o2._id).lean();
    const loser = await Offer.findById(o1._id).lean();
    expect(winner.isFinal).toBe(true);
    expect(loser.status).toBe('Declined');
    expect(loser.history.at(-1).note).toBe(FALLBACK_NOTE);

    const system = await User.findOne({ email: SYSTEM_EMAIL }).lean();
    expect(String(loser.history.at(-1).by)).toBe(String(system._id));

    expect(await audits(AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED, { entityId: o2._id })).toHaveLength(1);
    expect(await notificationsOf(student, { type: 'offer_fallback_applied' })).toHaveLength(1);
  });

  it('tie on joiningDate goes to earlier createdAt; missing joiningDate loses', async () => {
    const student = await createStudentWithProfile();
    const join = new Date('2027-01-20T00:00:00.000Z');
    const { o1, o2 } = await expiredPair(student, { join1: join, join2: join, createdSkewMs: 60_000 });
    await listStudentOffers(student, student._id);
    expect((await Offer.findById(o1._id).lean()).isFinal).toBe(true);
    expect((await Offer.findById(o2._id).lean()).status).toBe('Declined');

    const student2 = await createStudentWithProfile();
    const pair = await expiredPair(student2, {
      join1: null,
      join2: new Date('2027-03-01T00:00:00.000Z'),
    });
    await Offer.findByIdAndUpdate(pair.o1._id, { $unset: { joiningDate: 1 } });
    await listStudentOffers(student2, student2._id);
    expect((await Offer.findById(pair.o2._id).lean()).isFinal).toBe(true);
    expect((await Offer.findById(pair.o1._id).lean()).status).toBe('Declined');
  });

  it('job function and double resolve produce exactly one fallback', async () => {
    const student = await createStudentWithProfile();
    const { o2 } = await expiredPair(student, {
      join1: new Date('2027-02-01T00:00:00.000Z'),
      join2: new Date('2027-01-01T00:00:00.000Z'),
    });

    const first = await offerChoice.resolveExpiredChoices({ now: new Date() });
    expect(first.resolvedStudents).toBe(1);
    const second = await offerChoice.resolveExpiredChoices({ now: new Date() });
    expect(second.resolvedStudents).toBe(0);
    expect(await audits(AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED, { entityId: o2._id })).toHaveLength(1);

    const student2 = await createStudentWithProfile();
    const pair = await expiredPair(student2, {
      join1: new Date('2027-05-01T00:00:00.000Z'),
      join2: new Date('2027-04-01T00:00:00.000Z'),
    });
    const [r1, r2] = await Promise.all([
      offerChoice.resolveExpiredChoices({ studentId: student2._id, now: new Date() }),
      offerChoice.resolveExpiredChoices({ studentId: student2._id, now: new Date() }),
    ]);
    expect(r1.resolvedStudents + r2.resolvedStudents).toBe(1);
    expect(await audits(AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED, { entityId: pair.o2._id })).toHaveLength(1);

    const student3 = await createStudentWithProfile();
    const p3 = await expiredPair(student3, {
      join1: new Date('2027-06-01T00:00:00.000Z'),
      join2: new Date('2027-05-15T00:00:00.000Z'),
    });
    await runOfferFallback(new Date());
    expect((await Offer.findById(p3.o2._id).lean()).isFinal).toBe(true);
  });

  it('PUT status on a fallback-declined offer gives 409; internship+fulltime never falls back', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await expiredPair(student, {
      join1: new Date('2027-02-01T00:00:00.000Z'),
      join2: new Date('2027-01-01T00:00:00.000Z'),
    });
    await listStudentOffers(student, student._id);
    const declinedId = (await Offer.findById(o1._id).lean()).status === 'Declined' ? o1._id : o2._id;
    expect((await putStatus(admin, declinedId, { status: 'OfferLetterReceived', joiningDate: '2027-08-01' })).status).toBe(
      409
    );

    const student2 = await createStudentWithProfile();
    const dA = await createDrive();
    const co = await Company.create(buildCompany({ name: 'No Fallback Intern' }));
    const dB = await createDrive({ companyId: co._id });
    const a1 = await makeApplication({ student: student2, drive: dA, status: 'Shortlisted' });
    const a2 = await makeApplication({ student: student2, drive: dB, status: 'Shortlisted' });
    expect(
      (await select(admin, a1._id, { type: 'internship', startDate: '2026-12-01', endDate: '2027-03-01' })).status
    ).toBe(201);
    expect((await select(admin, a2._id, { type: 'fulltime' })).status).toBe(201);
    const past = new Date('2026-01-01T00:00:00.000Z');
    await Offer.updateMany({ studentId: student2._id }, { $set: { choiceDeadline: past } });
    const before = await Offer.find({ studentId: student2._id }).lean();
    await offerChoice.resolveExpiredChoices({ studentId: student2._id, now: new Date() });
    const after = await Offer.find({ studentId: student2._id }).lean();
    expect(after.map((o) => o.status).sort()).toEqual(before.map((o) => o.status).sort());
    expect(after.every((o) => o.isFinal === false)).toBe(true);
  });

  it('student remains blocked after fallback and after choosing', async () => {
    const student = await createStudentWithProfile();
    const { o2 } = await expiredPair(student, {
      join1: new Date('2027-02-01T00:00:00.000Z'),
      join2: new Date('2027-01-01T00:00:00.000Z'),
    });
    await listStudentOffers(student, student._id);
    expect((await Offer.findById(o2._id).lean()).isFinal).toBe(true);

    const normalDrive = await createDrive({
      status: 'Open',
      isDream: false,
      companyId: (await Company.create(buildCompany({ name: 'Block Check' })))._id,
    });
    const elig = await eligibility(student, normalDrive._id);
    expect(elig.status).toBe(200);
    expect(reasonCodes(elig)).toContain('ONE_OFFER_BLOCKED');

    const student2 = await createStudentWithProfile();
    const pair = await twoFulltimeOffers(student2);
    expect((await choose(student2, { offerId: String(pair.o1._id) })).status).toBe(200);
    const elig2 = await eligibility(
      student2,
      await createDrive({
        status: 'Open',
        companyId: (await Company.create(buildCompany({ name: 'Block After Choose' })))._id,
      }).then((d) => d._id)
    );
    expect(reasonCodes(elig2)).toContain('ONE_OFFER_BLOCKED');
  });
});

describe('offer reads scope (D154, D136, D60)', () => {
  it('student own 200, another student 403; admin 200; volunteer and training 403', async () => {
    const student = await createStudentWithProfile();
    const other = await createStudentWithProfile();
    await twoFulltimeOffers(student);

    expect((await listStudentOffers(student, student._id)).status).toBe(200);
    expect((await listStudentOffers(other, student._id)).status).toBe(403);
    expect((await listStudentOffers(admin, student._id)).status).toBe(200);
    expect((await listStudentOffers(await createUser({ role: 'volunteer' }), student._id)).status).toBe(403);
    expect((await listStudentOffers(await createUser({ role: 'training' }), student._id)).status).toBe(403);
  });

  it('PO in scope 200, out of scope 403', async () => {
    const student = await createStudentWithProfile(progAX);
    await twoFulltimeOffers(student);
    const poIn = await createPo(deptA, catX);
    const poOut = await createPo(deptB, catX);
    expect((await listStudentOffers(poIn, student._id)).status).toBe(200);
    expect((await listStudentOffers(poOut, student._id)).status).toBe(403);
  });

  it('coordinator with results_status and scope 200; without assignment/function/scope 403', async () => {
    const student = await createStudentWithProfile(progAX);
    const { drive1, drive2 } = await twoFulltimeOffers(student);
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, drive1, {
      departmentId: deptA._id,
      categoryId: catX._id,
      programmeIds: [progAX._id],
    });

    const res = await listStudentOffers(coordinator, student._id);
    expect(res.status).toBe(200);
    expect(res.body.data.offers).toHaveLength(1);
    expect(String(res.body.data.offers[0].driveId)).toBe(String(drive1._id));

    const noAssign = await createUser({ role: 'coordinator' });
    expect((await listStudentOffers(noAssign, student._id)).status).toBe(403);

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(
      wrongFn,
      drive2,
      { departmentId: deptA._id, categoryId: catX._id, programmeIds: [progAX._id] },
      { functions: ['registration_verification'] }
    );
    expect((await listStudentOffers(wrongFn, student._id)).status).toBe(403);

    const noScope = await createUser({ role: 'coordinator' });
    await assign(noScope, drive1, null);
    expect((await listStudentOffers(noScope, student._id)).status).toBe(403);
  });

  it('drive offers: PO and coordinator see only scoped offers; unassigned coordinator 403 for existing and missing', async () => {
    const studentIn = await createStudentWithProfile(progAX);
    const studentOut = await createStudentWithProfile(progBX);
    const drive = await createDrive();
    await selectFulltime(studentIn, drive);
    const co = await Company.create(buildCompany({ name: 'Drive Offers Co' }));
    // second offer on same drive is unique per student — use same drive different students
    const appOut = await makeApplication({ student: studentOut, drive, prog: progBX, status: 'Shortlisted' });
    expect((await select(admin, appOut._id, { type: 'fulltime' })).status).toBe(201);

    const po = await createPo(deptA, catX);
    const poRes = await listDriveOffers(po, drive._id);
    expect(poRes.status).toBe(200);
    expect(poRes.body.data.items).toHaveLength(1);
    expect(poRes.body.data.items[0].student.enrollmentNo).toBeTruthy();

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, drive, {
      departmentId: deptA._id,
      categoryId: catX._id,
      programmeIds: [progAX._id],
    });
    const cRes = await listDriveOffers(coordinator, drive._id);
    expect(cRes.status).toBe(200);
    expect(cRes.body.data.items).toHaveLength(1);

    const unassigned = await createUser({ role: 'coordinator' });
    expect((await listDriveOffers(unassigned, drive._id)).status).toBe(403);
    const missingId = '507f1f77bcf86cd799439011';
    expect((await listDriveOffers(unassigned, missingId)).status).toBe(403);
    expect((await listDriveOffers(admin, drive._id)).status).toBe(200);
  });
});

describe('job and lazy resolve wrappers (D89, D95, D156)', () => {
  it('startJobs returns [] in test; job calls resolver; thrown error does not escape', async () => {
    const { startJobs } = require('../src/jobs/registrationCloseJob');
    expect(startJobs()).toEqual([]);

    const spy = jest.spyOn(offerChoice, 'resolveExpiredChoices').mockResolvedValue({ resolvedStudents: 0 });
    await runOfferFallback(new Date('2026-11-15T00:00:00.000Z'));
    expect(spy).toHaveBeenCalledWith({ now: expect.any(Date) });

    spy.mockRejectedValueOnce(Object.assign(new Error('boom'), { name: 'FallbackBoom' }));
    const error = jest.spyOn(logger, 'error');
    await expect(runOfferFallback(new Date())).resolves.toEqual({ resolvedStudents: 0 });
    expect(error).toHaveBeenCalled();
  });

  it('failure inside lazy resolve is logged and the read still returns 200', async () => {
    const student = await createStudentWithProfile();
    await twoFulltimeOffers(student);
    jest.spyOn(offerChoice, 'resolveExpiredChoices').mockRejectedValueOnce(
      Object.assign(new Error('lazy fail'), { name: 'LazyFailError' })
    );
    const error = jest.spyOn(logger, 'error');
    const res = await listStudentOffers(student, student._id);
    expect(res.status).toBe(200);
    expect(error).toHaveBeenCalled();
    const logged = error.mock.calls[0].map(String).join(' ');
    expect(logged).toContain('LazyFailError');
  });
});

describe('policy guards for choice and fallback', () => {
  it('unset offerChoiceDeadlineDays throws; multiOfferFallback with another value throws', async () => {
    await PolicyRule.deleteOne({ key: 'offerChoiceDeadlineDays' });
    _resetPolicyCacheForTests();
    const student = await createStudentWithProfile();
    await expect(offerChoice.syncChoiceDeadline(student._id, new Date())).rejects.toThrow(
      /offerChoiceDeadlineDays/
    );

    await seedDefaultPolicy();
    _resetPolicyCacheForTests();
    await PolicyRule.updateOne({ key: 'multiOfferFallback' }, { $set: { value: 'randomPick' } });
    _resetPolicyCacheForTests();
    await expect(offerChoice.resolveExpiredChoices({ studentId: student._id, now: new Date() })).rejects.toThrow(
      /multiOfferFallback/
    );
    expect(await getPolicy()).toMatchObject({ multiOfferFallback: 'randomPick' });
  });
});

describe('choice sync guards (D158, D160, D125)', () => {
  const offerSnap = async (studentId) =>
    (await Offer.find({ studentId }).sort({ _id: 1 }).lean()).map((o) => ({
      id: String(o._id),
      status: o.status,
      isFinal: o.isFinal === true,
      choiceDeadline: o.choiceDeadline ? new Date(o.choiceDeadline).toISOString() : null,
    }));

  const buildMixedFinalSet = async (student, deadline = new Date('2026-12-15T06:00:00.000Z')) => {
    const drive1 = await createDrive({ roleTitle: 'Mixed Final A' });
    const co = await Company.create(buildCompany({ name: `MixedFinal ${Date.now()}` }));
    const drive2 = await createDrive({ companyId: co._id, roleTitle: 'Mixed Final B' });
    const app1 = await makeApplication({ student, drive: drive1, status: 'Selected' });
    const app2 = await makeApplication({ student, drive: drive2, status: 'Selected' });
    const history = [{ status: 'Selected', by: admin._id, at: new Date() }];
    const o1 = await Offer.create(
      buildOffer({
        studentId: student._id,
        driveId: drive1._id,
        applicationId: app1._id,
        type: 'fulltime',
        status: 'Selected',
        isFinal: true,
        choiceDeadline: deadline,
        recordedBy: admin._id,
        history,
      })
    );
    const o2 = await Offer.create(
      buildOffer({
        studentId: student._id,
        driveId: drive2._id,
        applicationId: app2._id,
        type: 'fulltime',
        status: 'Selected',
        isFinal: false,
        choiceDeadline: deadline,
        recordedBy: admin._id,
        history,
      })
    );
    return { o1, o2, deadline };
  };

  it('read and resolve leave a mixed final/non-final set unchanged (D158)', async () => {
    const student = await createStudentWithProfile();
    const { deadline } = await buildMixedFinalSet(student);
    const before = await offerSnap(student._id);

    expect((await listStudentOffers(student, student._id)).status).toBe(200);
    expect(await offerSnap(student._id)).toEqual(before);

    await offerChoice.resolveExpiredChoices({ studentId: student._id, now: new Date() });
    expect(await offerSnap(student._id)).toEqual(before);

    const stored = await Offer.find({ studentId: student._id }).lean();
    expect(stored.some((o) => o.isFinal === true)).toBe(true);
    expect(stored.some((o) => o.isFinal !== true)).toBe(true);
    expect(
      stored.every((o) => o.choiceDeadline && new Date(o.choiceDeadline).getTime() === deadline.getTime())
    ).toBe(true);
  });

  it('select after a final choice still clears isFinal and starts a fresh deadline (D158)', async () => {
    const student = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student);
    await Offer.findByIdAndUpdate(o2._id, { status: 'Declined', $unset: { choiceDeadline: 1 } });
    await Offer.findByIdAndUpdate(o1._id, { isFinal: true, $unset: { choiceDeadline: 1 } });

    const co = await Company.create(buildCompany({ name: 'Flag Reopen Co' }));
    const drive3 = await createDrive({ companyId: co._id });
    const app3 = await makeApplication({ student, drive: drive3, status: 'Shortlisted' });
    const before = Date.now();
    expect((await select(admin, app3._id, { type: 'fulltime' })).status).toBe(201);
    const after = Date.now();

    const active = await Offer.find({
      studentId: student._id,
      status: { $in: ['Selected', 'OfferLetterReceived', 'Accepted'] },
    }).lean();
    expect(active).toHaveLength(2);
    expect(active.every((o) => o.isFinal === false)).toBe(true);
    const deadlineMs = new Date(active[0].choiceDeadline).getTime();
    expect(active.every((o) => new Date(o.choiceDeadline).getTime() === deadlineMs)).toBe(true);
    expect(deadlineMs).toBeGreaterThanOrEqual(before + 3 * DAY);
    expect(deadlineMs).toBeLessThanOrEqual(after + 3 * DAY);
  });

  it('refused callers of student offers cause no write on expired choice set (D160)', async () => {
    const student = await createStudentWithProfile(progAX);
    const { o1, o2 } = await twoFulltimeOffers(student);
    const past = new Date('2026-01-01T00:00:00.000Z');
    await Offer.collection.updateOne(
      { _id: o1._id },
      { $set: { choiceDeadline: past, joiningDate: new Date('2027-02-01T00:00:00.000Z') } }
    );
    await Offer.collection.updateOne(
      { _id: o2._id },
      { $set: { choiceDeadline: past, joiningDate: new Date('2027-01-01T00:00:00.000Z') } }
    );

    const beforeOffers = await offerSnap(student._id);
    const beforeAudits = await AuditLog.countDocuments({
      $or: [{ entityId: o1._id }, { entityId: o2._id }],
    });
    const beforeNotes = await Notification.countDocuments({ userId: student._id });

    const other = await createStudentWithProfile();
    const volunteer = await createUser({ role: 'volunteer' });
    const poOut = await createPo(deptB, catX);

    expect((await listStudentOffers(other, student._id)).status).toBe(403);
    expect((await listStudentOffers(volunteer, student._id)).status).toBe(403);
    expect((await listStudentOffers(poOut, student._id)).status).toBe(403);

    expect(await offerSnap(student._id)).toEqual(beforeOffers);
    expect(
      await AuditLog.countDocuments({
        $or: [{ entityId: o1._id }, { entityId: o2._id }],
      })
    ).toBe(beforeAudits);
    expect(await Notification.countDocuments({ userId: student._id })).toBe(beforeNotes);
  });

  it('notification failure in syncChoiceDeadline does not throw; resolve continues (D125, D160)', async () => {
    jest.spyOn(notificationService, 'notify').mockImplementation(async () => {
      throw Object.assign(new Error('notify boom'), { name: 'NotifyBoom' });
    });

    const student1 = await createStudentWithProfile();
    const driveA = await createDrive({ roleTitle: 'Notify Sync A' });
    const coA = await Company.create(buildCompany({ name: `NotifySync ${Date.now()}` }));
    const driveB = await createDrive({ companyId: coA._id, roleTitle: 'Notify Sync B' });
    const appA = await makeApplication({ student: student1, drive: driveA, status: 'Selected' });
    const appB = await makeApplication({ student: student1, drive: driveB, status: 'Selected' });
    const history = [{ status: 'Selected', by: admin._id, at: new Date() }];
    await Offer.create(
      buildOffer({
        studentId: student1._id,
        driveId: driveA._id,
        applicationId: appA._id,
        type: 'fulltime',
        status: 'Selected',
        recordedBy: admin._id,
        history,
      })
    );
    await Offer.create(
      buildOffer({
        studentId: student1._id,
        driveId: driveB._id,
        applicationId: appB._id,
        type: 'fulltime',
        status: 'Selected',
        recordedBy: admin._id,
        history,
      })
    );

    const student2 = await createStudentWithProfile();
    const { o1, o2 } = await twoFulltimeOffers(student2);
    const past = new Date('2026-01-01T00:00:00.000Z');
    await Offer.collection.updateOne(
      { _id: o1._id },
      { $set: { choiceDeadline: past, joiningDate: new Date('2027-02-01T00:00:00.000Z') } }
    );
    await Offer.collection.updateOne(
      { _id: o2._id },
      { $set: { choiceDeadline: past, joiningDate: new Date('2027-01-01T00:00:00.000Z') } }
    );

    jest.spyOn(Offer, 'distinct').mockResolvedValue([student1._id, student2._id]);

    await expect(offerChoice.resolveExpiredChoices({ now: new Date() })).resolves.toEqual({
      resolvedStudents: 1,
    });

    const s1Offers = await Offer.find({ studentId: student1._id }).lean();
    expect(s1Offers).toHaveLength(2);
    expect(s1Offers.every((o) => o.choiceDeadline != null)).toBe(true);
    expect((await Offer.findById(o2._id).lean()).isFinal).toBe(true);
    expect((await Offer.findById(o1._id).lean()).status).toBe('Declined');
  });
});
