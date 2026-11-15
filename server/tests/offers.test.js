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
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { OFFER_TRANSITIONS } = require('../src/utils/transitions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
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
  buildOffer,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const ROUTE_STATUSES = ['OfferLetterReceived', 'Accepted', 'Declined', 'CancelledByCompany'];
const REASON = 'Company decision recorded';

const select = (actor, id, body) =>
  request(app).post(`/api/applications/${id}/select`).set(authHeader(actor)).send(body);
const putStatus = (actor, id, body) =>
  request(app).put(`/api/offers/${id}/status`).set(authHeader(actor)).send(body);
const accept = (actor, id, body = {}) =>
  request(app).post(`/api/offers/${id}/accept`).set(authHeader(actor)).send(body);
const decline = (actor, id, body) =>
  request(app).post(`/api/offers/${id}/decline`).set(authHeader(actor)).send(body);
const eligibility = (actor, driveId) =>
  request(app).get(`/api/drives/${driveId}/eligibility`).set(authHeader(actor));
const changeAppStatus = (actor, id, body) =>
  request(app).patch(`/api/applications/${id}/status`).set(authHeader(actor)).send(body);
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

const seedOffer = async ({ student, drive, application, status = 'Selected', ...rest }) => {
  const owner = student || (await createStudentUser());
  const appDrive = drive || (await createDrive());
  const app = application || (await makeApplication({ student: owner, drive: appDrive, status: 'Selected' }));
  return Offer.create(
    buildOffer({
      studentId: owner._id,
      driveId: appDrive._id,
      applicationId: app._id,
      type: 'fulltime',
      status,
      role: 'Engineer',
      packageLpa: 12.5,
      recordedBy: admin._id,
      history: [{ status: 'Selected', by: admin._id, at: new Date('2026-11-10T05:00:00Z') }],
      ...rest,
    })
  );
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

describe('OFFER_TRANSITIONS (state_sequence.md)', () => {
  it('equals the documented map', () => {
    expect(OFFER_TRANSITIONS).toEqual({
      Selected: ['OfferLetterReceived', 'Declined', 'CancelledByCompany'],
      OfferLetterReceived: ['Accepted', 'Declined', 'CancelledByCompany'],
      Accepted: ['Declined', 'CancelledByCompany'],
      Declined: [],
      CancelledByCompany: [],
    });
  });
});

describe('POST /api/applications/:id/select (D139)', () => {
  it.each(['Shortlisted', 'InRound'])(
    'select from %s returns 201 with offer, history, audit and notification',
    async (from) => {
      const drive = await createDrive();
      const student = await createStudentUser();
      const application = await makeApplication({ student, drive, status: from });
      const beforeLen = application.statusHistory.length;

      const res = await select(admin, application._id, { type: 'fulltime', note: 'Final select' });
      expect(res.status).toBe(201);
      expect(res.body.data.application).toMatchObject({
        id: String(application._id),
        status: 'Selected',
        studentId: String(student._id),
      });
      expect(res.body.data.offer).toMatchObject({
        studentId: String(student._id),
        driveId: String(drive._id),
        applicationId: String(application._id),
        type: 'fulltime',
        status: 'Selected',
        role: 'Engineer',
        packageLpa: 12.5,
        isFinal: false,
      });
      expect(res.body.data.offer.history).toHaveLength(1);
      expect(res.body.data.offer.history[0]).toMatchObject({ status: 'Selected', note: 'Final select' });
      expect(res.body.data.offer).not.toHaveProperty('recordedBy');

      const storedApp = await Application.findById(application._id).lean();
      expect(storedApp.status).toBe('Selected');
      expect(storedApp.statusHistory).toHaveLength(beforeLen + 1);
      expect(storedApp.statusHistory.at(-1)).toMatchObject({ status: 'Selected', note: 'Final select' });

      const appAudits = await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id });
      expect(appAudits).toHaveLength(1);
      expect(appAudits[0]).toMatchObject({
        before: { status: from },
        after: { status: 'Selected' },
        reason: 'Final select',
      });
      expect(String(appAudits[0].driveId)).toBe(String(drive._id));

      const offerAudits = await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED, { entityId: res.body.data.offer.id });
      expect(offerAudits).toHaveLength(1);
      expect(offerAudits[0]).toMatchObject({
        entityType: 'Offer',
        before: null,
        after: { status: 'Selected', type: 'fulltime' },
      });

      const notes = await notificationsOf(student, { type: 'result' });
      expect(notes).toHaveLength(1);
      expect(notes[0].message).toMatch(/Infosys/);
      expect(notes[0].message).toMatch(/Engineer/);
    }
  );

  it.each(['Applied', 'Rejected', 'Withdrawn', 'NoShow', 'Selected'])('%s gives 409', async (from) => {
    const drive = await createDrive();
    const application = await makeApplication({ drive, status: from });
    const res = await select(admin, application._id, { type: 'fulltime' });
    expect(res.status).toBe(409);
    expect(await Offer.countDocuments()).toBe(0);
    expect((await Application.findById(application._id).lean()).status).toBe(from);
  });

  it('drive not InProgress gives 409', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const application = await makeApplication({ drive, status: 'Shortlisted' });
    expect((await select(admin, application._id, { type: 'fulltime' })).status).toBe(409);
    expect(await Offer.countDocuments()).toBe(0);
  });

  it('held application gives 409', async () => {
    const drive = await createDrive();
    const application = await makeApplication({ drive, status: 'Shortlisted', held: true });
    expect((await select(admin, application._id, { type: 'fulltime' })).status).toBe(409);
  });

  it('internship without dates 400; fulltime with dates 400', async () => {
    const drive = await createDrive();
    const app1 = await makeApplication({ drive, status: 'Shortlisted' });
    expect((await select(admin, app1._id, { type: 'internship' })).status).toBe(400);

    const app2 = await makeApplication({ drive, status: 'Shortlisted' });
    expect(
      (
        await select(admin, app2._id, {
          type: 'fulltime',
          startDate: '2026-12-01',
          endDate: '2027-03-01',
        })
      ).status
    ).toBe(400);
    expect(await Offer.countDocuments()).toBe(0);
  });

  it('role and packageLpa default from the drive', async () => {
    const drive = await createDrive({ roleTitle: 'SDE', packageLpa: 18 });
    const application = await makeApplication({ drive, status: 'InRound' });
    const res = await select(admin, application._id, { type: 'fulltime' });
    expect(res.status).toBe(201);
    expect(res.body.data.offer).toMatchObject({ role: 'SDE', packageLpa: 18 });
  });

  it.each(['studentId', 'status', 'isFinal', 'choiceDeadline', 'recordedBy'])(
    'body with %s gives 400',
    async (field) => {
      const drive = await createDrive();
      const application = await makeApplication({ drive, status: 'Shortlisted' });
      const res = await select(admin, application._id, {
        type: 'fulltime',
        [field]: field === 'isFinal' ? true : field === 'status' ? 'Accepted' : String(oid()),
      });
      expect(res.status).toBe(400);
      expect(await Offer.countDocuments()).toBe(0);
    }
  );
});

describe('POST /api/applications/:id/select access (D136, D27, D28)', () => {
  it('student, volunteer and training get 403', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });
    const volunteer = await createUser({ role: 'volunteer' });
    await assign(volunteer, drive, { departmentId: deptA._id }, { functions: ['movement_attendance'] });
    const training = await createUser({ role: 'training' });

    for (const actor of [student, volunteer, training]) {
      expect((await select(actor, application._id, { type: 'fulltime' })).status).toBe(403);
    }
    expect(await Offer.countDocuments()).toBe(0);
  });

  it('PO out of scope 403; admin and in-scope PO 201', async () => {
    const drive = await createDrive();
    const forAdmin = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });
    expect((await select(admin, forAdmin._id, { type: 'fulltime' })).status).toBe(201);

    const po = await createPo(deptA, catX);
    const forPo = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });
    expect((await select(po, forPo._id, { type: 'fulltime' })).status).toBe(201);

    const out = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });
    expect((await select(await createPo(deptB, catX), out._id, { type: 'fulltime' })).status).toBe(403);
  });

  it('coordinator without results_status, no scope, or unassigned 403 for existing and missing', async () => {
    const drive = await createDrive();
    const application = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(wrongFn, drive, { departmentId: deptA._id }, { functions: ['registration_verification'] });
    expect((await select(wrongFn, application._id, { type: 'fulltime' })).status).toBe(403);

    const noScope = await createUser({ role: 'coordinator' });
    await assign(noScope, drive);
    const appNoScope = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });
    expect((await select(noScope, appNoScope._id, { type: 'fulltime' })).status).toBe(403);

    const unassigned = await createUser({ role: 'coordinator' });
    const existing = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });
    const missingId = oid();
    const existingRes = await select(unassigned, existing._id, { type: 'fulltime' });
    const missingRes = await select(unassigned, missingId, { type: 'fulltime' });
    expect(existingRes.status).toBe(403);
    expect(missingRes.status).toBe(403);
    expect(existingRes.body.code).toBe(missingRes.body.code);

    const okCoord = await createUser({ role: 'coordinator' });
    await assign(okCoord, drive, { departmentId: deptA._id, categoryId: catX._id });
    const okApp = await makeApplication({ drive, prog: progAX, status: 'Shortlisted' });
    expect((await select(okCoord, okApp._id, { type: 'fulltime' })).status).toBe(201);
  });

  it('self-mutation gives 403', async () => {
    const drive = await createDrive();
    const po = await createPo(deptA, catX);
    const application = await makeApplication({ student: po, drive, prog: progAX, status: 'Shortlisted' });
    const res = await select(po, application._id, { type: 'fulltime' });
    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/own record/i);
  });
});

describe('POST /api/applications/:id/select compensating revert (D139)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('Offer.create throw reverts the application with a revert history entry', async () => {
    const drive = await createDrive();
    const application = await makeApplication({ drive, status: 'Shortlisted' });
    jest.spyOn(Offer, 'create').mockRejectedValue(new Error('insert failed'));

    const res = await select(admin, application._id, { type: 'fulltime' });
    expect(res.status).toBeGreaterThanOrEqual(500);

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('Shortlisted');
    expect(stored.statusHistory.at(-1)).toMatchObject({
      status: 'Shortlisted',
      note: 'Selection reverted: the offer could not be saved',
    });
    expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: application._id })).toHaveLength(0);
    expect(await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED)).toHaveLength(0);
  });

  it('duplicate offer gives 409 and reverts without audit', async () => {
    const drive = await createDrive();
    const student = await createStudentUser();
    const first = await makeApplication({ student, drive, status: 'Shortlisted' });
    expect((await select(admin, first._id, { type: 'fulltime' })).status).toBe(201);

    // Force another Shortlisted application for the same student+drive is impossible (unique app),
    // so seed a second application path by selecting on a fresh Shortlisted row after deleting the offer's uniqueness via a second drive clone.
    // Instead: claim a Shortlisted application, then insert a conflicting offer first.
    const otherDrive = await createDrive();
    const application = await makeApplication({ student, drive: otherDrive, status: 'Shortlisted' });
    await Offer.create(
      buildOffer({
        studentId: student._id,
        driveId: otherDrive._id,
        applicationId: oid(),
        type: 'fulltime',
        recordedBy: admin._id,
      })
    );

    const beforeAudits = await AuditLog.countDocuments();
    const res = await select(admin, application._id, { type: 'fulltime' });
    expect(res.status).toBe(409);

    const stored = await Application.findById(application._id).lean();
    expect(stored.status).toBe('Shortlisted');
    expect(stored.statusHistory.at(-1).note).toBe('Selection reverted: the offer could not be saved');
    expect(await AuditLog.countDocuments()).toBe(beforeAudits);
  });
});

describe('PUT /api/offers/:id/status (D140, T-O8)', () => {
  const allowedMoves = [];
  for (const [from, allowed] of Object.entries(OFFER_TRANSITIONS)) {
    for (const to of ROUTE_STATUSES) {
      if (allowed.includes(to)) allowedMoves.push([from, to]);
    }
  }

  const bodyFor = (to, offer = {}) => {
    const body = { status: to };
    if (to === 'OfferLetterReceived' && !offer.joiningDate) body.joiningDate = '2027-01-15';
    if (to === 'Declined' || to === 'CancelledByCompany') body.reason = REASON;
    return body;
  };

  it.each(allowedMoves)('allowed move %s → %s returns 200 with history and audit', async (from, to) => {
    const offer = await seedOffer({
      status: from,
      ...(from === 'OfferLetterReceived' || to === 'Accepted' ? { joiningDate: new Date('2027-01-15T00:00:00Z') } : {}),
    });
    const beforeLen = offer.history.length;

    const res = await putStatus(admin, offer._id, bodyFor(to, offer));
    expect(res.status).toBe(200);
    expect(res.body.data.offer.status).toBe(to);

    const stored = await Offer.findById(offer._id).lean();
    expect(stored.status).toBe(to);
    expect(stored.history).toHaveLength(beforeLen + 1);
    expect(stored.history.at(-1).status).toBe(to);

    const action =
      to === 'CancelledByCompany' ? AUDIT_ACTIONS.COMPANY_OFFER_CANCELLED : AUDIT_ACTIONS.OFFER_STATUS_CHANGED;
    const entries = await audits(action, { entityId: offer._id });
    expect(entries.length).toBeGreaterThanOrEqual(1);
    expect(entries.at(-1)).toMatchObject({
      before: { status: from },
      after: { status: to },
    });
    expect(String(entries.at(-1).driveId)).toBe(String(offer.driveId));
  });

  const disallowedMoves = [];
  for (const [from, allowed] of Object.entries(OFFER_TRANSITIONS)) {
    for (const to of ROUTE_STATUSES) {
      if (!allowed.includes(to)) disallowedMoves.push([from, to]);
    }
  }

  it.each(disallowedMoves)('disallowed move %s → %s returns 409', async (from, to) => {
    const offer = await seedOffer({
      status: from,
      ...(from === 'OfferLetterReceived' ? { joiningDate: new Date('2027-01-15T00:00:00Z') } : {}),
    });
    const res = await putStatus(admin, offer._id, bodyFor(to, offer));
    expect(res.status).toBe(409);
    expect((await Offer.findById(offer._id).lean()).status).toBe(from);
  });

  it.each(['Declined', 'CancelledByCompany'])('terminal %s returns 409 for all route statuses', async (from) => {
    const offer = await seedOffer({ status: from });
    for (const to of ROUTE_STATUSES) {
      expect((await putStatus(admin, offer._id, bodyFor(to))).status).toBe(409);
    }
  });

  it('Accepted from Selected returns 409 (T-O8)', async () => {
    const offer = await seedOffer({ status: 'Selected' });
    const res = await putStatus(admin, offer._id, { status: 'Accepted' });
    expect(res.status).toBe(409);
  });

  it('OfferLetterReceived without joiningDate 400; with a stored joiningDate 200', async () => {
    const noDate = await seedOffer({ status: 'Selected' });
    expect((await putStatus(admin, noDate._id, { status: 'OfferLetterReceived' })).status).toBe(400);

    const withDate = await seedOffer({
      status: 'Selected',
      joiningDate: new Date('2027-02-01T00:00:00Z'),
    });
    expect((await putStatus(admin, withDate._id, { status: 'OfferLetterReceived' })).status).toBe(200);
    expect((await Offer.findById(withDate._id).lean()).joiningDate).toEqual(new Date('2027-02-01T00:00:00Z'));
  });

  it('Declined and CancelledByCompany without reason or with a 4-character reason 400', async () => {
    const offer = await seedOffer({ status: 'Selected' });
    expect((await putStatus(admin, offer._id, { status: 'Declined' })).status).toBe(400);
    expect((await putStatus(admin, offer._id, { status: 'CancelledByCompany' })).status).toBe(400);
    expect((await putStatus(admin, offer._id, { status: 'Declined', reason: 'abcd' })).status).toBe(400);
    expect((await putStatus(admin, offer._id, { status: 'CancelledByCompany', reason: 'abcd' })).status).toBe(400);
  });

  it('student calling PUT gets 403', async () => {
    const student = await createStudentUser();
    const offer = await seedOffer({ student, status: 'Selected' });
    expect((await putStatus(student, offer._id, { status: 'Declined', reason: REASON })).status).toBe(403);
  });

  it('PO scope and coordinator function checks', async () => {
    const drive = await createDrive();
    const student = await createStudentUser(progAX);
    const application = await makeApplication({ student, drive, prog: progAX, status: 'Selected' });
    const offer = await seedOffer({ student, drive, application, status: 'Selected' });

    const po = await createPo(deptA, catX);
    expect((await putStatus(po, offer._id, { status: 'Declined', reason: REASON })).status).toBe(200);

    const other = await seedOffer({
      student: await createStudentUser(progAX),
      drive,
      application: await makeApplication({ drive, prog: progAX, status: 'Selected' }),
      status: 'Selected',
    });
    expect((await putStatus(await createPo(deptB, catX), other._id, { status: 'Declined', reason: REASON })).status).toBe(
      403
    );

    const okCoord = await createUser({ role: 'coordinator' });
    await assign(okCoord, drive, { departmentId: deptA._id, categoryId: catX._id });
    const coordOffer = await seedOffer({
      student: await createStudentUser(progAX),
      drive,
      application: await makeApplication({ drive, prog: progAX, status: 'Selected' }),
      status: 'Selected',
    });
    expect((await putStatus(okCoord, coordOffer._id, { status: 'Declined', reason: REASON })).status).toBe(200);

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(wrongFn, drive, { departmentId: deptA._id }, { functions: ['registration_verification'] });
    const badOffer = await seedOffer({
      student: await createStudentUser(progAX),
      drive,
      application: await makeApplication({ drive, prog: progAX, status: 'Selected' }),
      status: 'Selected',
    });
    expect((await putStatus(wrongFn, badOffer._id, { status: 'Declined', reason: REASON })).status).toBe(403);

    const unassigned = await createUser({ role: 'coordinator' });
    const existingRes = await putStatus(unassigned, badOffer._id, { status: 'Declined', reason: REASON });
    const missingRes = await putStatus(unassigned, oid(), { status: 'Declined', reason: REASON });
    expect(existingRes.status).toBe(403);
    expect(missingRes.status).toBe(403);
    expect(existingRes.body.code).toBe(missingRes.body.code);
  });

  it('concurrency Declined versus CancelledByCompany gives exactly one 200 and one 409 (testing_roadmap 3.3)', async () => {
    const offer = await seedOffer({ status: 'Selected' });
    const [res1, res2] = await Promise.all([
      putStatus(admin, offer._id, { status: 'Declined', reason: REASON }),
      putStatus(admin, offer._id, { status: 'CancelledByCompany', reason: REASON }),
    ]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);
    const stored = await Offer.findById(offer._id).lean();
    expect(['Declined', 'CancelledByCompany']).toContain(stored.status);
  });

  it('cancel writes COMPANY_OFFER_CANCELLED', async () => {
    const offer = await seedOffer({ status: 'Selected' });
    expect((await putStatus(admin, offer._id, { status: 'CancelledByCompany', reason: REASON })).status).toBe(200);
    expect(await audits(AUDIT_ACTIONS.COMPANY_OFFER_CANCELLED, { entityId: offer._id })).toHaveLength(1);
    expect(await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED, { entityId: offer._id })).toHaveLength(0);
  });

  it('drive Completed still allows OfferLetterReceived', async () => {
    const drive = await createDrive({ status: 'Completed' });
    const application = await makeApplication({ drive, status: 'Selected' });
    const offer = await seedOffer({ drive, application, status: 'Selected' });
    expect(
      (await putStatus(admin, offer._id, { status: 'OfferLetterReceived', joiningDate: '2027-01-15' })).status
    ).toBe(200);
  });
});

describe('POST /api/offers/:id/accept and /decline (D28, AUTH-8)', () => {
  it('accept own offer after the letter 200; accept from Selected 409; another student 404', async () => {
    const student = await createStudentUser();
    const other = await createStudentUser();
    const letter = await seedOffer({
      student,
      status: 'OfferLetterReceived',
      joiningDate: new Date('2027-01-15T00:00:00Z'),
    });
    expect((await accept(student, letter._id, { note: 'Happy to join' })).status).toBe(200);
    expect((await Offer.findById(letter._id).lean()).status).toBe('Accepted');
    expect(await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED, { entityId: letter._id })).toHaveLength(1);

    const selected = await seedOffer({ student, status: 'Selected' });
    expect((await accept(student, selected._id)).status).toBe(409);

    const theirs = await seedOffer({ student: other, status: 'OfferLetterReceived', joiningDate: new Date() });
    expect((await accept(student, theirs._id)).status).toBe(404);
  });

  it('decline own offer 200 with history and audit; staff calling student routes 403', async () => {
    const student = await createStudentUser();
    const offer = await seedOffer({ student, status: 'Selected' });
    const res = await decline(student, offer._id, { reason: 'Chose another path' });
    expect(res.status).toBe(200);
    const stored = await Offer.findById(offer._id).lean();
    expect(stored.status).toBe('Declined');
    expect(stored.history.at(-1)).toMatchObject({ status: 'Declined', note: 'Chose another path' });
    expect(await audits(AUDIT_ACTIONS.OFFER_STATUS_CHANGED, { entityId: offer._id })).toHaveLength(1);

    const again = await seedOffer({ student, status: 'Selected' });
    expect((await decline(admin, again._id, { reason: 'Chose another path' })).status).toBe(403);
    expect((await accept(admin, again._id)).status).toBe(403);
  });
});

describe('Blocking through GET /api/drives/:id/eligibility (T-O1 to T-O4, ENG-5, D114)', () => {
  const openDrive = (overrides = {}) =>
    createDrive({
      status: 'Open',
      ...overrides,
    });

  it('after a fulltime selection: NotEligible for a normal drive, Eligible for a dream drive (T-O1)', async () => {
    const student = await createStudentWithProfile();
    const selectDrive = await createDrive();
    const application = await makeApplication({ student, drive: selectDrive, status: 'Shortlisted' });
    expect((await select(admin, application._id, { type: 'fulltime' })).status).toBe(201);

    const normal = await openDrive();
    const dream = await openDrive({ isDream: true });

    const normalRes = await eligibility(student, normal._id);
    expect(normalRes.status).toBe(200);
    expect(normalRes.body.data.status).toBe('NotEligible');
    expect(reasonCodes(normalRes)).toContain('ONE_OFFER_BLOCKED');

    const dreamRes = await eligibility(student, dream._id);
    expect(dreamRes.status).toBe(200);
    expect(dreamRes.body.data.status).toBe('Eligible');
  });

  it('after the student declines, still NotEligible (T-O2)', async () => {
    const student = await createStudentWithProfile();
    const selectDrive = await createDrive();
    const application = await makeApplication({ student, drive: selectDrive, status: 'Shortlisted' });
    const selected = await select(admin, application._id, { type: 'fulltime' });
    expect(selected.status).toBe(201);
    expect((await decline(student, selected.body.data.offer.id, { reason: 'Not joining now' })).status).toBe(200);

    const normal = await openDrive();
    const res = await eligibility(student, normal._id);
    expect(res.body.data.status).toBe('NotEligible');
    expect(reasonCodes(res)).toContain('ONE_OFFER_BLOCKED');
  });

  it('after the company cancels the only offer, Eligible again (T-O3)', async () => {
    const student = await createStudentWithProfile();
    const selectDrive = await createDrive();
    const application = await makeApplication({ student, drive: selectDrive, status: 'Shortlisted' });
    const selected = await select(admin, application._id, { type: 'fulltime' });
    expect(
      (await putStatus(admin, selected.body.data.offer.id, { status: 'CancelledByCompany', reason: REASON })).status
    ).toBe(200);

    const normal = await openDrive();
    const res = await eligibility(student, normal._id);
    expect(res.body.data.status).toBe('Eligible');
    expect(reasonCodes(res)).not.toContain('ONE_OFFER_BLOCKED');
  });

  it('with two offers on two drives, cancelling one keeps NotEligible (T-O4)', async () => {
    const student = await createStudentWithProfile();
    const drive1 = await createDrive();
    const drive2 = await createDrive();
    const app1 = await makeApplication({ student, drive: drive1, status: 'Shortlisted' });
    const app2 = await makeApplication({ student, drive: drive2, status: 'Shortlisted' });
    const offer1 = (await select(admin, app1._id, { type: 'fulltime' })).body.data.offer;
    expect((await select(admin, app2._id, { type: 'fulltime' })).status).toBe(201);

    expect((await putStatus(admin, offer1.id, { status: 'CancelledByCompany', reason: REASON })).status).toBe(200);

    const normal = await openDrive();
    const res = await eligibility(student, normal._id);
    expect(res.body.data.status).toBe('NotEligible');
    expect(reasonCodes(res)).toContain('ONE_OFFER_BLOCKED');
  });

  it('an internship offer alone does not trigger the one-offer block; a ppo offer does', async () => {
    const internStudent = await createStudentWithProfile();
    const internDrive = await createDrive();
    const internApp = await makeApplication({ student: internStudent, drive: internDrive, status: 'Shortlisted' });
    expect(
      (
        await select(admin, internApp._id, {
          type: 'internship',
          startDate: '2025-01-01',
          endDate: '2025-06-01',
        })
      ).status
    ).toBe(201);

    const afterIntern = await eligibility(internStudent, (await openDrive())._id);
    expect(reasonCodes(afterIntern)).not.toContain('ONE_OFFER_BLOCKED');
    expect(afterIntern.body.data.status).toBe('Eligible');

    const ppoStudent = await createStudentWithProfile();
    const ppoDrive = await createDrive();
    const ppoApp = await makeApplication({ student: ppoStudent, drive: ppoDrive, status: 'Shortlisted' });
    expect((await select(admin, ppoApp._id, { type: 'ppo' })).status).toBe(201);

    const afterPpo = await eligibility(ppoStudent, (await openDrive())._id);
    expect(afterPpo.body.data.status).toBe('NotEligible');
    expect(reasonCodes(afterPpo)).toContain('ONE_OFFER_BLOCKED');
  });
});

describe('ENG-7: other applications continue after selection', () => {
  it('after selection, another application stays Applied and can still be shortlisted', async () => {
    const student = await createStudentUser();
    const drive1 = await createDrive();
    const drive2 = await createDrive({ status: 'Closed' });
    const selectedApp = await makeApplication({ student, drive: drive1, status: 'Shortlisted' });
    const otherApp = await makeApplication({ student, drive: drive2, status: 'Applied' });

    expect((await select(admin, selectedApp._id, { type: 'fulltime' })).status).toBe(201);
    expect((await Application.findById(otherApp._id).lean()).status).toBe('Applied');

    const res = await changeAppStatus(admin, otherApp._id, { status: 'Shortlisted' });
    expect(res.status).toBe(200);
    expect(res.body.data.application.status).toBe('Shortlisted');
  });
});
