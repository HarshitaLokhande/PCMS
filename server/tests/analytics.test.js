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
  buildTarget,
} = require('./helpers/builders');

const overview = (actor, query = {}) =>
  request(app).get('/api/analytics/overview').query(query).set(authHeader(actor));
const driveList = (actor, query = {}) =>
  request(app).get('/api/analytics/drives').query(query).set(authHeader(actor));
const driveDetail = (actor, id) => request(app).get(`/api/analytics/drives/${id}`).set(authHeader(actor));
const workload = (actor) => request(app).get('/api/analytics/workload').set(authHeader(actor));

const containsPii = (body, students) => {
  const text = JSON.stringify(body);
  return students.some(
    (student) =>
      text.includes(student.name) || text.includes(student.email) || text.includes(student.enrollmentNo)
  );
};

let admin;
let deptA;
let deptB;
let tech;
let mgmt;
let progATech;
let progAMgmt;
let progBTech;
let session;
let otherSession;
let companyA;
let companyB;
let enrollmentSeq;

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
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();
  enrollmentSeq = 0;

  [deptA, deptB] = await Promise.all([
    Department.create(buildDepartment({ name: 'Dept A' })),
    Department.create(buildDepartment({ name: 'Dept B' })),
  ]);
  [tech, mgmt] = await Promise.all([
    Category.create(buildCategory({ name: 'Technical' })),
    Category.create(buildCategory({ name: 'Management' })),
  ]);
  [progATech, progAMgmt, progBTech] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: tech._id, name: 'A Tech' })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: mgmt._id, name: 'A Mgmt' })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: tech._id, name: 'B Tech' })),
  ]);
  session = await Session.create(
    buildSession({ name: '2026-27', eligibleBatches: [2027, 2028], active: true })
  );
  otherSession = await Session.create(
    buildSession({
      name: '2025-26',
      eligibleBatches: [2026],
      active: true,
      startDate: new Date('2025-07-01T00:00:00Z'),
      endDate: new Date('2026-06-30T00:00:00Z'),
    })
  );
  [companyA, companyB] = await Promise.all([
    Company.create(buildCompany({ name: 'Alpha Corp' })),
    Company.create(buildCompany({ name: 'Beta Inc' })),
  ]);
  admin = await createUser({ role: 'admin', name: 'Admin User' });
});

const nextEnrollment = () => {
  enrollmentSeq += 1;
  return `ENR${String(enrollmentSeq).padStart(4, '0')}`;
};

const createStudent = async (prog, overrides = {}) => {
  const { declaration, batch = 2027, name, ...profileRest } = overrides;
  const user = await createUser({
    role: 'student',
    name: name || `Student ${enrollmentSeq + 1}`,
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
  });
  const enrollmentNo = nextEnrollment();
  const profile = await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      enrollmentNo,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      batch,
      verified: true,
      declaration: declaration || { sessionId: session._id, choice: 'agree', at: new Date() },
      ...profileRest,
    })
  );
  return { user, profile, enrollmentNo, name: user.name, email: user.email };
};

const createPo = (dept, cat, name = 'PO') =>
  createUser({
    role: 'po',
    name,
    departmentId: dept._id,
    ...(cat ? { categoryId: cat._id } : {}),
  });

const createDriveDoc = (overrides = {}) => {
  const {
    targets = [
      buildTarget({
        departmentId: progATech.departmentId,
        programmeId: progATech._id,
        categoryId: progATech.categoryId,
        yearOfPassing: 2027,
        minCgpa: 6,
      }),
    ],
    dates = {
      registrationOpensAt: new Date('2026-11-01T03:30:00Z'),
      registrationClosesAt: new Date('2026-11-12T03:30:00Z'),
      driveDate: new Date('2026-11-20T03:30:00Z'),
    },
    ...rest
  } = overrides;
  return Drive.create(
    buildDrive({
      companyId: companyA._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      roleTitle: 'Engineer',
      isDream: false,
      targets,
      dates,
      ...rest,
    })
  );
};

const makeApplication = async ({ student, drive, status = 'Applied', history, rounds = [], snapshot = {} }) => {
  const statusHistory = history || [{ status: 'Applied', by: student.user._id, at: new Date() }];
  return Application.create(
    buildApplication({
      studentId: student.user._id,
      driveId: drive._id,
      targetIndex: 0,
      status,
      statusHistory,
      eligibilityResult: { status: 'Eligible', reasons: [] },
      rounds,
      profileSnapshot: {
        name: student.name,
        email: student.email,
        enrollmentNo: student.enrollmentNo,
        programmeId: student.profile.programmeId,
        departmentId: student.profile.departmentId,
        categoryId: student.profile.categoryId,
        batch: student.profile.batch,
        verified: true,
        ...snapshot,
      },
    })
  );
};

const makeOffer = async ({ student, drive, application, ...rest }) =>
  Offer.create(
    buildOffer({
      studentId: student.user._id,
      driveId: drive._id,
      applicationId: application._id,
      type: 'fulltime',
      status: 'Selected',
      packageLpa: 10,
      recordedBy: admin._id,
      history: [{ status: 'Selected', by: admin._id, at: new Date() }],
      ...rest,
    })
  );

describe('GET /api/analytics/overview', () => {
  it('computes placement percentage and package figures on a known set', async () => {
    const drive1 = await createDriveDoc({ companyId: companyA._id, roleTitle: 'SDE' });
    const drive2 = await createDriveDoc({
      companyId: companyB._id,
      roleTitle: 'Analyst',
      dates: {
        registrationOpensAt: new Date('2026-11-01T03:30:00Z'),
        registrationClosesAt: new Date('2026-11-10T03:30:00Z'),
        driveDate: new Date('2026-11-18T03:30:00Z'),
      },
    });

    const sFinal = await createStudent(progATech, { name: 'Final One' });
    const sSingle = await createStudent(progATech, { name: 'Single Offer' });
    const sTwoNoFinal = await createStudent(progATech, { name: 'Two No Final' });
    const sDeclined = await createStudent(progATech, { name: 'Declined All' });
    const sInternship = await createStudent(progATech, { name: 'Intern Only' });
    const sCancelled = await createStudent(progATech, { name: 'Cancelled Only' });
    const sPpo = await createStudent(progATech, { name: 'Ppo Student' });
    const sNoAgree = await createStudent(progATech, {
      name: 'No Agree',
      declaration: { sessionId: session._id, choice: 'do_not_agree', at: new Date() },
    });
    const sOtherSession = await createStudent(progATech, {
      name: 'Other Session',
      declaration: { sessionId: otherSession._id, choice: 'agree', at: new Date() },
    });
    const sBatch28 = await createStudent(progATech, { name: 'Batch 28', batch: 2028 });

    const apps = {};
    for (const student of [sFinal, sSingle, sTwoNoFinal, sDeclined, sInternship, sCancelled, sPpo, sNoAgree]) {
      apps[student.enrollmentNo] = await makeApplication({ student, drive: drive1, status: 'Selected' });
    }
    const appFinal2 = await makeApplication({ student: sFinal, drive: drive2, status: 'Selected' });
    const appTwo2 = await makeApplication({ student: sTwoNoFinal, drive: drive2, status: 'Selected' });

    await makeOffer({
      student: sFinal,
      drive: drive1,
      application: apps[sFinal.enrollmentNo],
      packageLpa: 12,
      isFinal: false,
      status: 'Selected',
    });
    await makeOffer({
      student: sFinal,
      drive: drive2,
      application: appFinal2,
      packageLpa: 20,
      isFinal: true,
      status: 'Accepted',
    });
    await makeOffer({
      student: sSingle,
      drive: drive1,
      application: apps[sSingle.enrollmentNo],
      packageLpa: 10,
      status: 'Accepted',
    });
    await makeOffer({
      student: sTwoNoFinal,
      drive: drive1,
      application: apps[sTwoNoFinal.enrollmentNo],
      packageLpa: 14,
      status: 'Selected',
    });
    await makeOffer({
      student: sTwoNoFinal,
      drive: drive2,
      application: appTwo2,
      packageLpa: 16,
      status: 'Selected',
    });
    await makeOffer({
      student: sDeclined,
      drive: drive1,
      application: apps[sDeclined.enrollmentNo],
      packageLpa: 11,
      status: 'Declined',
    });
    await makeOffer({
      student: sInternship,
      drive: drive1,
      application: apps[sInternship.enrollmentNo],
      type: 'internship',
      packageLpa: 5,
      status: 'Accepted',
    });
    await makeOffer({
      student: sCancelled,
      drive: drive1,
      application: apps[sCancelled.enrollmentNo],
      packageLpa: 9,
      status: 'CancelledByCompany',
    });
    await makeOffer({
      student: sPpo,
      drive: drive1,
      application: apps[sPpo.enrollmentNo],
      type: 'ppo',
      packageLpa: 18,
      status: 'Accepted',
    });
    await makeOffer({
      student: sNoAgree,
      drive: drive1,
      application: apps[sNoAgree.enrollmentNo],
      packageLpa: 30,
      status: 'Accepted',
    });

    await makeApplication({ student: sBatch28, drive: drive1 });
    await makeApplication({
      student: sOtherSession,
      drive: await createDriveDoc({ sessionId: otherSession._id, companyId: companyA._id }),
    });

    const res = await overview(admin);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data.session).toEqual({ id: String(session._id), name: '2026-27' });

    // agreed: final, single, twoNoFinal, declined, internship, cancelled, ppo, batch28 = 8
    // (noAgree and otherSession excluded)
    expect(res.body.data.totals.agreed).toBe(8);
    // placed: final, single, twoNoFinal, declined, ppo = 5 (internship and cancelled not placed)
    expect(res.body.data.totals.placed).toBe(5);
    expect(res.body.data.totals.placementPercent).toBe(62.5);
    // packages: final 20, single 10, ppo 18 (twoNoFinal and declined have no package)
    expect(res.body.data.totals.withPackage).toBe(3);
    expect(res.body.data.totals.averageLpa).toBe(16);
    expect(res.body.data.totals.medianLpa).toBe(18);
    expect(res.body.data.totals.maxLpa).toBe(20);

    expect(containsPii(res.body, [sFinal, sSingle, sDeclined, sPpo])).toBe(false);
  });

  it('builds byDepartment, byBatch and byCompany on a known set', async () => {
    const driveA = await createDriveDoc({ companyId: companyA._id });
    const driveB = await createDriveDoc({
      companyId: companyB._id,
      targets: [
        buildTarget({
          departmentId: progAMgmt.departmentId,
          programmeId: progAMgmt._id,
          categoryId: progAMgmt.categoryId,
          yearOfPassing: 2027,
        }),
      ],
    });

    const tech27 = await createStudent(progATech, { batch: 2027, name: 'Tech27' });
    const mgmt27 = await createStudent(progAMgmt, { batch: 2027, name: 'Mgmt27' });
    const tech28 = await createStudent(progATech, { batch: 2028, name: 'Tech28' });

    const app1 = await makeApplication({ student: tech27, drive: driveA, status: 'Selected' });
    const app2 = await makeApplication({ student: mgmt27, drive: driveB, status: 'Selected' });
    await makeApplication({ student: tech28, drive: driveA });

    await makeOffer({ student: tech27, drive: driveA, application: app1, packageLpa: 12, status: 'Accepted' });
    await makeOffer({ student: mgmt27, drive: driveB, application: app2, packageLpa: 8, status: 'Accepted' });

    const res = await overview(admin);
    expect(res.status).toBe(200);

    const byDept = res.body.data.byDepartment;
    expect(byDept).toHaveLength(1);
    expect(byDept[0]).toMatchObject({
      departmentId: String(deptA._id),
      name: 'Dept A',
      agreed: 3,
      placed: 2,
      placementPercent: 66.7,
    });

    expect(res.body.data.byBatch).toEqual([
      { batch: 2027, agreed: 2, placed: 2, placementPercent: 100, averageLpa: 10 },
      { batch: 2028, agreed: 1, placed: 0, placementPercent: 0, averageLpa: null },
    ]);

    const byCompany = res.body.data.byCompany;
    expect(byCompany.map((row) => row.companyName).sort()).toEqual(['Alpha Corp', 'Beta Inc']);
    const alpha = byCompany.find((row) => row.companyName === 'Alpha Corp');
    expect(alpha).toMatchObject({ drives: 1, offers: 1, students: 1, averageLpa: 12 });
  });

  it('applies batch and department filters', async () => {
    await createStudent(progATech, { batch: 2027 });
    await createStudent(progATech, { batch: 2028 });
    await createStudent(progBTech, { batch: 2027 });

    const byBatch = await overview(admin, { batch: 2027 });
    expect(byBatch.body.data.totals.agreed).toBe(2);

    const byDept = await overview(admin, { departmentId: String(deptB._id) });
    expect(byDept.body.data.totals.agreed).toBe(1);
    expect(byDept.body.data.byDepartment).toHaveLength(1);
    expect(byDept.body.data.byDepartment[0].departmentId).toBe(String(deptB._id));
  });

  it('returns zeros and session null when there is no active session', async () => {
    await Session.updateMany({}, { $set: { active: false } });
    const res = await overview(admin);
    expect(res.status).toBe(200);
    expect(res.body.data.session).toBeNull();
    expect(res.body.data.totals).toMatchObject({
      agreed: 0,
      placed: 0,
      placementPercent: 0,
      withPackage: 0,
      averageLpa: null,
      medianLpa: null,
      maxLpa: null,
    });
    expect(res.body.data.byDepartment).toEqual([]);
    expect(res.body.data.funnel).toEqual({ applied: 0, shortlisted: 0, interviewed: 0, selected: 0 });
  });

  it('sessionId selects another session', async () => {
    await createStudent(progATech, {
      declaration: { sessionId: otherSession._id, choice: 'agree', at: new Date() },
    });
    await createStudent(progATech);

    const res = await overview(admin, { sessionId: String(otherSession._id) });
    expect(res.status).toBe(200);
    expect(res.body.data.session).toEqual({ id: String(otherSession._id), name: '2025-26' });
    expect(res.body.data.totals.agreed).toBe(1);
  });

  it('Management PO sees only Management students of their department', async () => {
    const poMgmt = await createPo(deptA, mgmt, 'PO Mgmt');
    const techStudent = await createStudent(progATech, { name: 'Tech Secret' });
    const mgmtStudent = await createStudent(progAMgmt, { name: 'Mgmt Secret' });
    const otherDept = await createStudent(progBTech, { name: 'Other Dept' });

    const drive = await createDriveDoc({
      targets: [
        buildTarget({
          departmentId: progATech.departmentId,
          programmeId: progATech._id,
          categoryId: tech._id,
          yearOfPassing: 2027,
        }),
        buildTarget({
          departmentId: progAMgmt.departmentId,
          programmeId: progAMgmt._id,
          categoryId: mgmt._id,
          yearOfPassing: 2027,
        }),
      ],
    });
    const appTech = await makeApplication({ student: techStudent, drive, status: 'Selected' });
    const appMgmt = await makeApplication({ student: mgmtStudent, drive, status: 'Selected' });
    await makeOffer({ student: techStudent, drive, application: appTech, packageLpa: 50, status: 'Accepted' });
    await makeOffer({ student: mgmtStudent, drive, application: appMgmt, packageLpa: 10, status: 'Accepted' });

    const res = await overview(poMgmt);
    expect(res.status).toBe(200);
    expect(res.body.data.totals.agreed).toBe(1);
    expect(res.body.data.totals.placed).toBe(1);
    expect(res.body.data.totals.averageLpa).toBe(10);
    expect(res.body.data.byDepartment).toEqual([
      expect.objectContaining({ departmentId: String(deptA._id), agreed: 1, placed: 1 }),
    ]);
    expect(res.body.data.funnel.applied).toBe(1);
    expect(containsPii(res.body, [techStudent, mgmtStudent, otherDept])).toBe(false);
  });

  it('Technical PO sees only Technical students; other department filter is 403', async () => {
    const poTech = await createPo(deptA, tech, 'PO Tech');
    await createStudent(progATech);
    await createStudent(progAMgmt);

    const okRes = await overview(poTech);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.totals.agreed).toBe(1);

    const forbiddenRes = await overview(poTech, { departmentId: String(deptB._id) });
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.body.message).toMatch(/outside your scope/i);
  });

  it('PO whose scope matches nobody gets zeros; admin sees all', async () => {
    const poEmpty = await createPo(deptB, mgmt, 'Empty PO');
    await createStudent(progATech);
    await createStudent(progAMgmt);

    const emptyRes = await overview(poEmpty);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data.totals.agreed).toBe(0);
    expect(emptyRes.body.data.session).toEqual({ id: String(session._id), name: '2026-27' });

    const adminRes = await overview(admin);
    expect(adminRes.body.data.totals.agreed).toBe(2);
  });

  it('funnel counts from application histories including held, withdrawn and no-show', async () => {
    const drive = await createDriveDoc();
    const s1 = await createStudent(progATech);
    const s2 = await createStudent(progATech);
    const s3 = await createStudent(progATech);
    const s4 = await createStudent(progATech);

    await makeApplication({
      student: s1,
      drive,
      status: 'Applied',
      history: [{ status: 'Applied', by: s1.user._id, at: new Date() }],
    });
    await makeApplication({
      student: s2,
      drive,
      status: 'Withdrawn',
      history: [
        { status: 'Applied', by: s2.user._id, at: new Date() },
        { status: 'Shortlisted', by: admin._id, at: new Date() },
        { status: 'Withdrawn', by: s2.user._id, at: new Date() },
      ],
    });
    await makeApplication({
      student: s3,
      drive,
      status: 'NoShow',
      history: [
        { status: 'Applied', by: s3.user._id, at: new Date() },
        { status: 'Shortlisted', by: admin._id, at: new Date() },
        { status: 'InRound', by: admin._id, at: new Date() },
        { status: 'NoShow', by: admin._id, at: new Date() },
      ],
      rounds: [{ name: 'R1', result: 'Pending', attendance: 'Absent' }],
    });
    await makeApplication({
      student: s4,
      drive,
      status: 'Selected',
      history: [
        { status: 'Applied', by: s4.user._id, at: new Date() },
        { status: 'Shortlisted', by: admin._id, at: new Date() },
        { status: 'Selected', by: admin._id, at: new Date() },
      ],
      rounds: [{ name: 'R1', result: 'Cleared', attendance: 'Present' }],
    });

    // Held application (review pending) still counts as applied.
    const held = await createStudent(progATech);
    await Application.create(
      buildApplication({
        studentId: held.user._id,
        driveId: drive._id,
        status: 'Applied',
        statusHistory: [{ status: 'Applied', by: held.user._id, at: new Date() }],
        eligibilityResult: { status: 'RequiresReview', reasons: ['unverified'] },
        review: { status: 'Pending' },
        profileSnapshot: {
          programmeId: held.profile.programmeId,
          departmentId: held.profile.departmentId,
          categoryId: held.profile.categoryId,
          batch: 2027,
          verified: false,
          enrollmentNo: held.enrollmentNo,
        },
      })
    );

    const res = await overview(admin);
    expect(res.body.data.funnel).toEqual({
      applied: 5,
      shortlisted: 3,
      interviewed: 2,
      selected: 1,
    });
  });
});

describe('overview byCompany students and group averages (D238)', () => {
  let driveA;
  let driveB;

  beforeEach(async () => {
    driveA = await createDriveDoc({ companyId: companyA._id, roleTitle: 'Role A' });
    driveB = await createDriveDoc({ companyId: companyB._id, roleTitle: 'Role B' });
  });

  const offerAt = async (student, drive, overrides = {}) => {
    const application = await makeApplication({ student, drive, status: 'Selected' });
    return makeOffer({ student, drive, application, ...overrides });
  };
  const company = (res, name) => res.body.data.byCompany.find((row) => row.companyName === name);
  const studentsSum = (res) => res.body.data.byCompany.reduce((sum, row) => sum + row.students, 0);

  it('a student with two active offers and a final at A counts under A only, but both offers count', async () => {
    const student = await createStudent(progATech);
    await offerAt(student, driveA, { packageLpa: 12, status: 'Accepted', isFinal: true });
    await offerAt(student, driveB, { packageLpa: 9, status: 'Selected' });

    const res = await overview(admin);
    expect(res.status).toBe(200);
    expect(company(res, 'Alpha Corp')).toMatchObject({ drives: 1, offers: 1, students: 1, averageLpa: 12 });
    expect(company(res, 'Beta Inc')).toMatchObject({ drives: 1, offers: 1, students: 0, averageLpa: null });
    expect(res.body.data.totals.placed).toBe(1);
    expect(res.body.data.totals.withPackage).toBe(1);
    expect(studentsSum(res)).toBeLessThanOrEqual(res.body.data.totals.placed);
  });

  it('a student with two active offers and no final counts under neither company students, under both offers, and is placed', async () => {
    const student = await createStudent(progATech);
    await offerAt(student, driveA, { packageLpa: 14, status: 'Selected' });
    await offerAt(student, driveB, { packageLpa: 16, status: 'OfferLetterReceived' });

    const res = await overview(admin);
    expect(company(res, 'Alpha Corp')).toMatchObject({ offers: 1, students: 0, averageLpa: null });
    expect(company(res, 'Beta Inc')).toMatchObject({ offers: 1, students: 0, averageLpa: null });
    expect(res.body.data.totals.placed).toBe(1);
    expect(res.body.data.totals.withPackage).toBe(0);
    expect(res.body.data.totals.averageLpa).toBeNull();
    expect(studentsSum(res)).toBe(0);
  });

  it('a student who declined everything is placed, has no company students and no package', async () => {
    const student = await createStudent(progATech);
    await offerAt(student, driveA, { packageLpa: 11, status: 'Declined' });
    await offerAt(student, driveB, { packageLpa: 13, status: 'Declined' });

    const res = await overview(admin);
    expect(res.body.data.totals.placed).toBe(1);
    expect(res.body.data.totals.withPackage).toBe(0);
    expect(company(res, 'Alpha Corp')).toMatchObject({ offers: 1, students: 0, averageLpa: null });
    expect(company(res, 'Beta Inc')).toMatchObject({ offers: 1, students: 0, averageLpa: null });
    expect(studentsSum(res)).toBe(0);
    expect(res.body.data.byDepartment[0]).toMatchObject({ placed: 1, averageLpa: null });
    expect(res.body.data.byBatch[0]).toMatchObject({ placed: 1, averageLpa: null });
  });

  it('students over all companies never exceeds placed and cancelled offers are ignored', async () => {
    const one = await createStudent(progATech);
    const two = await createStudent(progATech);
    const three = await createStudent(progATech);
    const four = await createStudent(progATech);
    await offerAt(one, driveA, { packageLpa: 10, status: 'Accepted' });
    await offerAt(two, driveA, { packageLpa: 20, status: 'Accepted', isFinal: true });
    await offerAt(two, driveB, { packageLpa: 30, status: 'Selected' });
    await offerAt(three, driveB, { packageLpa: 15, status: 'Selected' });
    await offerAt(four, driveB, { packageLpa: 99, status: 'CancelledByCompany' });

    const res = await overview(admin);
    expect(res.body.data.totals.placed).toBe(3);
    expect(company(res, 'Alpha Corp')).toMatchObject({ offers: 2, students: 2, averageLpa: 15 });
    expect(company(res, 'Beta Inc')).toMatchObject({ offers: 2, students: 1, averageLpa: 15 });
    expect(studentsSum(res)).toBe(3);
    expect(studentsSum(res)).toBeLessThanOrEqual(res.body.data.totals.placed);
  });

  it('gives byDepartment and byBatch an averageLpa over final-offer packages, rounded to two decimals, null when none', async () => {
    const a1 = await createStudent(progATech, { batch: 2027 });
    const a2 = await createStudent(progAMgmt, { batch: 2027 });
    const a3 = await createStudent(progATech, { batch: 2028 });
    const a4 = await createStudent(progATech, { batch: 2028 });
    await createStudent(progBTech, { batch: 2028 });
    await offerAt(a1, driveA, { packageLpa: 12, status: 'Accepted' });
    await offerAt(a2, driveA, { packageLpa: 8, status: 'Accepted' });
    await offerAt(a3, driveA, { packageLpa: 9, status: 'Accepted' });
    // Two active offers and no final: placed, but no package in any group.
    await offerAt(a4, driveA, { packageLpa: 50, status: 'Selected' });
    await offerAt(a4, driveB, { packageLpa: 60, status: 'Selected' });

    const res = await overview(admin);
    expect(res.status).toBe(200);
    // Dept A packages 12, 8, 9: 29 / 3 = 9.67. Dept B has a student but no offer.
    expect(res.body.data.byDepartment).toEqual([
      expect.objectContaining({ name: 'Dept A', agreed: 4, placed: 4, averageLpa: 9.67 }),
      expect.objectContaining({ name: 'Dept B', agreed: 1, placed: 0, averageLpa: null }),
    ]);
    // Batch 2027: 12 and 8 give 10. Batch 2028: only 9 has a package.
    expect(res.body.data.byBatch).toEqual([
      { batch: 2027, agreed: 2, placed: 2, placementPercent: 100, averageLpa: 10 },
      { batch: 2028, agreed: 3, placed: 2, placementPercent: 66.7, averageLpa: 9 },
    ]);

    // A group with no package at all: Dept B alone.
    const onlyB = await overview(admin, { departmentId: res.body.data.byDepartment[1].departmentId });
    expect(onlyB.body.data.byBatch).toEqual([
      { batch: 2028, agreed: 1, placed: 0, placementPercent: 0, averageLpa: null },
    ]);
    expect(onlyB.body.data.byDepartment[0].averageLpa).toBeNull();
  });
});

describe('GET /api/analytics/drives', () => {
  it('lists for admin, PO and coordinator with scoped counts', async () => {
    const po = await createPo(deptA, tech);
    const coordinator = await createUser({
      role: 'coordinator',
      name: 'Coord',
      departmentId: deptA._id,
      categoryId: tech._id,
    });

    const visible = await createDriveDoc({
      status: 'Open',
      roleTitle: 'Visible',
      dates: {
        registrationOpensAt: new Date('2026-11-01T03:30:00Z'),
        registrationClosesAt: new Date('2026-11-20T03:30:00Z'),
        driveDate: new Date('2026-11-25T03:30:00Z'),
      },
    });
    const draft = await createDriveDoc({ status: 'Draft', roleTitle: 'Drafty' });
    const otherDeptDrive = await createDriveDoc({
      level: 'department',
      ownerDepartmentId: deptB._id,
      status: 'Open',
      roleTitle: 'Other',
      targets: [
        buildTarget({
          departmentId: progBTech.departmentId,
          programmeId: progBTech._id,
          categoryId: tech._id,
          yearOfPassing: 2027,
        }),
      ],
      dates: {
        registrationOpensAt: new Date('2026-11-01T03:30:00Z'),
        registrationClosesAt: new Date('2026-11-15T03:30:00Z'),
        driveDate: new Date('2026-11-22T03:30:00Z'),
      },
    });

    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: visible._id,
        assignedBy: admin._id,
        functions: ['results_status'],
        scope: { departmentId: deptA._id, categoryId: tech._id, programmeIds: [] },
      })
    );

    const inScope = await createStudent(progATech, { name: 'In Scope' });
    const outScope = await createStudent(progAMgmt, { name: 'Out Scope' });
    await makeApplication({
      student: inScope,
      drive: visible,
      status: 'Shortlisted',
      history: [
        { status: 'Applied', by: inScope.user._id, at: new Date() },
        { status: 'Shortlisted', by: admin._id, at: new Date() },
      ],
    });
    await makeApplication({
      student: outScope,
      drive: visible,
      status: 'Selected',
      history: [
        { status: 'Applied', by: outScope.user._id, at: new Date() },
        { status: 'Selected', by: admin._id, at: new Date() },
      ],
      snapshot: {
        programmeId: progAMgmt._id,
        departmentId: deptA._id,
        categoryId: mgmt._id,
      },
    });

    const adminRes = await driveList(admin);
    expect(adminRes.status).toBe(200);
    expect(adminRes.headers['cache-control']).toBe('no-store');
    expect(adminRes.body.data.map((item) => item.roleTitle).sort()).toEqual(['Other', 'Visible']);
    expect(adminRes.body.data.find((item) => item.roleTitle === 'Visible').counts.applied).toBe(2);
    expect(adminRes.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(adminRes.body.data.some((item) => item.driveId === String(draft._id))).toBe(false);

    const poRes = await driveList(po);
    expect(poRes.status).toBe(200);
    expect(poRes.body.data.map((item) => item.roleTitle)).toEqual(['Visible']);
    expect(poRes.body.data[0].counts.applied).toBe(1);

    const coordRes = await driveList(coordinator);
    expect(coordRes.status).toBe(200);
    expect(coordRes.body.data).toHaveLength(1);
    expect(coordRes.body.data[0].counts).toMatchObject({
      applied: 1,
      shortlisted: 1,
      selected: 0,
    });
    void otherDeptDrive;
  });

  it('supports pagination meta and status filter', async () => {
    await createDriveDoc({ status: 'Open', roleTitle: 'Open1' });
    await createDriveDoc({
      status: 'Completed',
      roleTitle: 'Done',
      dates: {
        registrationOpensAt: new Date('2026-10-01T03:30:00Z'),
        registrationClosesAt: new Date('2026-10-05T03:30:00Z'),
        driveDate: new Date('2026-10-10T03:30:00Z'),
      },
    });

    const page1 = await driveList(admin, { page: 1, limit: 1 });
    expect(page1.body.meta).toEqual({ page: 1, limit: 1, total: 2 });
    expect(page1.body.data).toHaveLength(1);

    const filtered = await driveList(admin, { status: 'Completed' });
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].status).toBe('Completed');
  });

  it('Application, Offer and Company finds do not grow with drive count', async () => {
    const drives = [];
    for (let i = 0; i < 5; i += 1) {
      drives.push(
        await createDriveDoc({
          roleTitle: `D${i}`,
          dates: {
            registrationOpensAt: new Date('2026-11-01T03:30:00Z'),
            registrationClosesAt: new Date(`2026-11-${10 + i}T03:30:00Z`),
            driveDate: new Date('2026-11-20T03:30:00Z'),
          },
        })
      );
    }
    for (const drive of drives) {
      const student = await createStudent(progATech);
      const app = await makeApplication({ student, drive, status: 'Selected' });
      await makeOffer({ student, drive, application: app });
    }

    const appSpy = jest.spyOn(Application, 'find');
    const offerSpy = jest.spyOn(Offer, 'find');
    const companySpy = jest.spyOn(Company, 'find');
    try {
      const res = await driveList(admin, { limit: 50 });
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(5);
      expect(appSpy).toHaveBeenCalledTimes(1);
      expect(offerSpy).toHaveBeenCalledTimes(1);
      expect(companySpy).toHaveBeenCalledTimes(1);
    } finally {
      appSpy.mockRestore();
      offerSpy.mockRestore();
      companySpy.mockRestore();
    }
  });
});

describe('GET /api/analytics/drives/:id', () => {
  it('admin 404 for a missing drive; PO and coordinator get the same 403 for missing and forbidden', async () => {
    const po = await createPo(deptA, tech);
    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: tech._id,
    });
    const missing = String(oid());

    expect((await driveDetail(admin, missing)).status).toBe(404);
    expect((await driveDetail(admin, 'not-an-object-id')).status).toBe(404);

    const poMissing = await driveDetail(po, missing);
    const forbiddenDrive = await createDriveDoc({
      level: 'department',
      ownerDepartmentId: deptB._id,
      targets: [
        buildTarget({
          departmentId: progBTech.departmentId,
          programmeId: progBTech._id,
          categoryId: tech._id,
          yearOfPassing: 2027,
        }),
      ],
    });
    const poForbidden = await driveDetail(po, forbiddenDrive._id);
    expect(poMissing.status).toBe(403);
    expect(poForbidden.status).toBe(403);
    expect(poMissing.body.message).toBe(poForbidden.body.message);

    const coordMissing = await driveDetail(coordinator, missing);
    const coordForbidden = await driveDetail(coordinator, forbiddenDrive._id);
    expect(coordMissing.status).toBe(403);
    expect(coordForbidden.status).toBe(403);
    expect(coordMissing.body.message).toBe(coordForbidden.body.message);
  });

  it('coordinator without an assignment gets 403; eligible counts non-NotEligible in scope', async () => {
    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: tech._id,
    });
    const drive = await createDriveDoc({ status: 'Open' });
    expect((await driveDetail(coordinator, drive._id)).status).toBe(403);

    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: drive._id,
        assignedBy: admin._id,
        functions: ['results_status'],
        scope: { departmentId: deptA._id, categoryId: tech._id, programmeIds: [] },
      })
    );

    await createStudent(progATech, {
      name: 'Eligible',
      verified: true,
      cgpa: 8,
      completedSemesters: 4,
    });
    await createStudent(progAMgmt, { name: 'Out of scope' });

    const res = await driveDetail(coordinator, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.eligible).toBeGreaterThanOrEqual(1);
    expect(res.body.data.truncated).toBe(false);
  });

  it('Draft: admin and owning PO see counts 0 and eligible null; coordinator gets 403', async () => {
    const po = await createPo(deptA, tech);
    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: tech._id,
    });
    const draft = await createDriveDoc({
      status: 'Draft',
      level: 'department',
      ownerDepartmentId: deptA._id,
    });
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: coordinator._id,
        driveId: draft._id,
        assignedBy: admin._id,
        functions: ['results_status'],
        scope: { departmentId: deptA._id, categoryId: tech._id, programmeIds: [] },
      })
    );

    const adminRes = await driveDetail(admin, draft._id);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.counts).toEqual({
      applied: 0,
      shortlisted: 0,
      interviewed: 0,
      selected: 0,
      offers: 0,
      accepted: 0,
    });
    expect(adminRes.body.data.eligible).toBeNull();

    const poRes = await driveDetail(po, draft._id);
    expect(poRes.status).toBe(200);
    expect(poRes.body.data.eligible).toBeNull();

    expect((await driveDetail(coordinator, draft._id)).status).toBe(403);
  });

  it('PO eligible count never includes a student of another department (D236)', async () => {
    const po = await createPo(deptA, tech, 'PO A Tech');
    const drive = await createDriveDoc({
      status: 'Open',
      level: 'university',
      targets: [
        buildTarget({
          departmentId: progATech.departmentId,
          programmeId: progATech._id,
          categoryId: progATech.categoryId,
          yearOfPassing: 2027,
          minCgpa: 6,
        }),
        buildTarget({
          departmentId: progBTech.departmentId,
          programmeId: progBTech._id,
          categoryId: progBTech.categoryId,
          yearOfPassing: 2027,
          minCgpa: 6,
        }),
      ],
    });

    await createStudent(progATech, { name: 'A One' });
    await createStudent(progATech, { name: 'A Two' });
    await createStudent(progBTech, { name: 'B One' });
    await createStudent(progBTech, { name: 'B Two' });
    await createStudent(progBTech, { name: 'B Three' });

    const profileSpy = jest.spyOn(StudentProfile, 'find');
    let poRes;
    try {
      poRes = await driveDetail(po, drive._id);
      const [filter] = profileSpy.mock.calls[0];
      expect(filter.$or).toBeUndefined();
      expect(filter.$and).toHaveLength(2);
    } finally {
      profileSpy.mockRestore();
    }

    expect(poRes.status).toBe(200);
    expect(poRes.body.data.truncated).toBe(false);
    // Only the two Dept A Technical students are in the PO's scope.
    expect(poRes.body.data.eligible).toBe(2);

    // Admin still counts every matching student.
    const adminRes = await driveDetail(admin, drive._id);
    expect(adminRes.body.data.eligible).toBe(5);
  });

  it('truncated case sets eligible null when more than 2000 matching profiles', async () => {
    const drive = await createDriveDoc({ status: 'Open' });
    const users = await User.insertMany(
      Array.from({ length: 2001 }, (_, i) => ({
        name: `Bulk ${i}`,
        email: `bulk${i}@college.edu`,
        passwordHash: 'x',
        role: 'student',
        active: true,
      }))
    );
    await StudentProfile.insertMany(
      users.map((user, i) =>
        buildStudentProfile({
          userId: user._id,
          enrollmentNo: `BULK${String(i).padStart(5, '0')}`,
          programmeId: progATech._id,
          departmentId: deptA._id,
          categoryId: tech._id,
          batch: 2027,
          verified: true,
          declaration: { sessionId: session._id, choice: 'agree', at: new Date() },
        })
      )
    );

    const res = await driveDetail(admin, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.eligible).toBeNull();
    expect(res.body.data.truncated).toBe(true);
  }, 60000);
});

describe('GET /api/analytics/workload', () => {
  it('PO sees only coordinators of their department and category; admin sees all', async () => {
    const po = await createPo(deptA, tech);
    const cTech = await createUser({
      role: 'coordinator',
      name: 'Alice Tech',
      departmentId: deptA._id,
      categoryId: tech._id,
      active: true,
    });
    const cMgmt = await createUser({
      role: 'coordinator',
      name: 'Bob Mgmt',
      departmentId: deptA._id,
      categoryId: mgmt._id,
      active: true,
    });
    const cOther = await createUser({
      role: 'coordinator',
      name: 'Carol Other',
      departmentId: deptB._id,
      categoryId: tech._id,
      active: true,
    });
    const inactive = await createUser({
      role: 'coordinator',
      name: 'Inactive',
      departmentId: deptA._id,
      categoryId: tech._id,
      active: false,
    });

    const drive = await createDriveDoc();
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: cTech._id,
        driveId: drive._id,
        assignedBy: admin._id,
        functions: ['results_status'],
        scope: { departmentId: deptA._id, categoryId: tech._id, programmeIds: [] },
        active: true,
      })
    );
    await CoordinatorAssignment.create(
      buildCoordinatorAssignment({
        userId: cTech._id,
        driveId: (await createDriveDoc({ roleTitle: 'Second' }))._id,
        assignedBy: admin._id,
        functions: ['assessment'],
        scope: { departmentId: deptA._id, categoryId: tech._id, programmeIds: [] },
        active: true,
      })
    );

    const now = Date.now();
    await AuditLog.create({
      actorId: cTech._id,
      action: 'TEST',
      entityType: 'Drive',
      entityId: drive._id,
      at: new Date(now - 2 * 24 * 60 * 60 * 1000),
    });
    await AuditLog.create({
      actorId: cTech._id,
      action: 'TEST',
      entityType: 'Drive',
      entityId: drive._id,
      at: new Date(now - 40 * 24 * 60 * 60 * 1000),
    });

    const poRes = await workload(po);
    expect(poRes.status).toBe(200);
    expect(poRes.headers['cache-control']).toBe('no-store');
    expect(poRes.body.data).toEqual([
      {
        userId: String(cTech._id),
        name: 'Alice Tech',
        activeAssignments: 2,
        actionsLast30Days: 1,
      },
    ]);

    const adminRes = await workload(admin);
    expect(adminRes.body.data.map((row) => row.name).sort()).toEqual(['Alice Tech', 'Bob Mgmt', 'Carol Other']);
    void cMgmt;
    void cOther;
    void inactive;
  });
});

describe('analytics access and validation', () => {
  it.each([
    ['volunteer'],
    ['student'],
    ['training'],
  ])('%s gets 403 on every analytics route', async (role) => {
    const actor = await createUser({
      role,
      departmentId: deptA._id,
      categoryId: tech._id,
    });
    expect((await overview(actor)).status).toBe(403);
    expect((await driveList(actor)).status).toBe(403);
    expect((await driveDetail(actor, String(oid()))).status).toBe(403);
    expect((await workload(actor)).status).toBe(403);
  });

  it('missing token gives 401', async () => {
    expect((await request(app).get('/api/analytics/overview')).status).toBe(401);
    expect((await request(app).get('/api/analytics/drives')).status).toBe(401);
    expect((await request(app).get(`/api/analytics/drives/${oid()}`)).status).toBe(401);
    expect((await request(app).get('/api/analytics/workload')).status).toBe(401);
  });

  it('coordinator gets 403 on overview and workload', async () => {
    const coordinator = await createUser({
      role: 'coordinator',
      departmentId: deptA._id,
      categoryId: tech._id,
    });
    expect((await overview(coordinator)).status).toBe(403);
    expect((await workload(coordinator)).status).toBe(403);
  });

  it('unknown query parameter gives 400', async () => {
    expect((await overview(admin, { unexpected: '1' })).status).toBe(400);
    expect((await driveList(admin, { unexpected: '1' })).status).toBe(400);
    expect((await request(app).get('/api/analytics/workload').query({ x: '1' }).set(authHeader(admin))).status).toBe(
      400
    );
  });

  it('every analytics answer has Cache-Control no-store', async () => {
    const drive = await createDriveDoc();
    const responses = [
      await overview(admin),
      await driveList(admin),
      await driveDetail(admin, drive._id),
      await workload(admin),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });
});
