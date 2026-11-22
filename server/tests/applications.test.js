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
const Debarment = require('../src/models/Debarment');
const AuditLog = require('../src/models/AuditLog');
const { APPLICATION_STATUSES } = require('../src/models/enums');
const { APPLICATION_TRANSITIONS, assertTransition } = require('../src/utils/transitions');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const applicationService = require('../src/services/applicationService');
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
  buildDebarment,
} = require('./helpers/builders');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const STAFF_ROLES = ['admin', 'po', 'coordinator', 'volunteer', 'training'];

const preview = (actor, id) => request(app).get(`/api/drives/${id}/eligibility`).set(authHeader(actor));
const applyTo = (actor, id, body) => {
  const req = request(app).post(`/api/drives/${id}/apply`).set(authHeader(actor));
  return body === undefined ? req : req.send(body);
};
const listMine = (actor, query = {}) =>
  request(app).get('/api/applications/mine').query(query).set(authHeader(actor));
const applicationAudits = (filter = {}) =>
  AuditLog.find({ action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, ...filter }).lean();
const autoCloses = (driveId) =>
  AuditLog.countDocuments({ action: AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, entityId: driveId });
const asActor = (user) => ({
  id: String(user._id),
  role: user.role,
  name: user.name,
  email: user.email,
  departmentId: user.departmentId ? String(user.departmentId) : null,
  categoryId: user.categoryId ? String(user.categoryId) : null,
});

let admin;
let programme;
let otherProgramme;
let session;
let otherSession;
let company;
let student;

const storedTarget = (prog, overrides = {}) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
  ...overrides,
});

// Registration opened an hour ago and closes in two days, relative to the real clock used by the routes.
const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const createDrive = (overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      location: 'Pune',
      dates: currentDates(),
      targets: [storedTarget(programme)],
      ...overrides,
    })
  );

const createStudent = async (profileOverrides = {}) => {
  const user = await createUser({
    role: 'student',
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
  });
  await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: programme._id,
      departmentId: programme.departmentId,
      categoryId: programme.categoryId,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      tenthPercent: 90,
      twelfthPercent: 85,
      skills: ['Java', 'SQL'],
      projects: [{ title: 'Portal', description: 'A placement portal', link: 'https://example.com/portal' }],
      links: ['https://github.com/example'],
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      ...profileOverrides,
    })
  );
  return user;
};

const giveOffer = (user, overrides = {}) =>
  Offer.create(buildOffer({ studentId: user._id, driveId: oid(), recordedBy: admin._id, ...overrides }));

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
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();

  const department = await Department.create(buildDepartment());
  const category = await Category.create(buildCategory());
  [programme, otherProgramme] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: department._id, categoryId: category._id, durationSemesters: 4 })),
    Programme.create(buildProgramme({ departmentId: department._id, categoryId: category._id, durationSemesters: 4 })),
  ]);
  [session, otherSession] = await Promise.all([
    Session.create(buildSession({ eligibleBatches: [2027] })),
    Session.create(buildSession({ eligibleBatches: [2027] })),
  ]);
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
  student = await createStudent();
});

describe('APPLICATION_TRANSITIONS (state_sequence.md)', () => {
  it('equals the documented map', () => {
    expect(APPLICATION_TRANSITIONS).toEqual({
      Applied: ['Shortlisted', 'Rejected', 'Withdrawn', 'NoShow'],
      Shortlisted: ['InRound', 'Selected', 'Rejected', 'Withdrawn', 'NoShow'],
      InRound: ['Selected', 'Rejected', 'Withdrawn', 'NoShow'],
      Selected: [],
      Rejected: [],
      Withdrawn: [],
      NoShow: [],
    });
    expect(Object.isFrozen(APPLICATION_TRANSITIONS)).toBe(true);
    expect(Object.isFrozen(APPLICATION_TRANSITIONS.Applied)).toBe(true);
  });

  it('uses only statuses from the Application status list, and lists every one of them', () => {
    const used = new Set([...Object.keys(APPLICATION_TRANSITIONS), ...Object.values(APPLICATION_TRANSITIONS).flat()]);
    for (const status of used) expect(APPLICATION_STATUSES).toContain(status);
    expect(Object.keys(APPLICATION_TRANSITIONS).sort()).toEqual([...APPLICATION_STATUSES].sort());
  });

  it('assertTransition allows a listed move and gives 409 for any other', () => {
    expect(() => assertTransition(APPLICATION_TRANSITIONS, 'Applied', 'Shortlisted', 'application')).not.toThrow();
    for (const [from, to] of [
      ['Selected', 'Applied'],
      ['Applied', 'InRound'],
      ['Withdrawn', 'Applied'],
    ]) {
      expect(() => assertTransition(APPLICATION_TRANSITIONS, from, to, 'application')).toThrow(
        expect.objectContaining({ statusCode: 409 })
      );
    }
  });
});

describe('GET /api/drives/:id/eligibility (ENG-11, D119)', () => {
  it('an eligible student gets Eligible, the matching targetIndex and the registration state', async () => {
    const drive = await createDrive({ targets: [storedTarget(otherProgramme), storedTarget(programme)] });

    const res = await preview(student, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      driveId: String(drive._id),
      status: 'Eligible',
      reasons: [],
      targetIndex: 1,
      registrationOpen: true,
      registrationState: 'Open',
      application: null,
    });
  });

  it('a not eligible student gets the reasons as { code, message }', async () => {
    const weak = await createStudent({ cgpa: 6.5, activeBacklogs: 2 });
    const drive = await createDrive();

    const res = await preview(weak, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('NotEligible');
    expect(res.body.data.reasons.map((reason) => reason.code)).toEqual(['CGPA_BELOW', 'BACKLOGS_ABOVE']);
    for (const reason of res.body.data.reasons) {
      expect(Object.keys(reason).sort()).toEqual(['code', 'message']);
      expect(typeof reason.message).toBe('string');
    }
  });

  it('an unverified student gets RequiresReview', async () => {
    const unverified = await createStudent({ verified: false });
    const drive = await createDrive();

    const res = await preview(unverified, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('RequiresReview');
    expect(res.body.data.reasons.map((reason) => reason.code)).toEqual(['PROFILE_UNVERIFIED']);
  });

  it('a student with no profile gets NotEligible PROFILE_MISSING; a Draft still gives 404', async () => {
    const noProfile = await createUser({ role: 'student' });
    const drive = await createDrive();
    const draft = await createDrive({ status: 'Draft', criteriaLocked: false, publishedAt: undefined });

    const res = await preview(noProfile, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'NotEligible',
      reasons: [{ code: 'PROFILE_MISSING', message: 'Create your profile first' }],
      targetIndex: null,
      application: null,
    });

    expect((await preview(noProfile, draft._id)).status).toBe(404);
  });

  it('a drive with no matching target, a Draft and an unknown id give 404', async () => {
    const otherTarget = await createDrive({ targets: [storedTarget(otherProgramme)] });
    const otherBatch = await createDrive({ targets: [storedTarget(programme, { yearOfPassing: 2028 })] });
    const draft = await createDrive({ status: 'Draft', criteriaLocked: false, publishedAt: undefined });

    for (const id of [otherTarget._id, otherBatch._id, draft._id, oid()]) {
      const res = await preview(student, id);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NOT_FOUND');
      expect(res.body.data).toBeUndefined();
    }
  });

  it('creates no application and writes no audit entry', async () => {
    const drive = await createDrive();
    expect((await preview(student, drive._id)).status).toBe(200);
    expect(await Application.countDocuments()).toBe(0);
    expect(await applicationAudits()).toHaveLength(0);
  });

  it('shows an existing application', async () => {
    const drive = await createDrive();
    const applied = await applyTo(student, drive._id);
    expect(applied.status).toBe(201);

    const res = await preview(student, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data.application).toEqual({
      id: applied.body.data.application.id,
      status: 'Applied',
      review: { status: 'NotRequired' },
    });
  });

  it('reports NotOpenYet and Closed from the given time (service, now argument)', async () => {
    const opensAt = new Date('2026-11-20T04:30:00.000Z');
    const closesAt = new Date('2026-11-22T11:30:00.000Z');
    const drive = await createDrive({
      dates: { registrationOpensAt: opensAt, registrationClosesAt: closesAt, driveDate: new Date('2026-11-25T04:30:00Z') },
    });

    const early = await applicationService.previewEligibility(drive._id, asActor(student), new Date(opensAt.getTime() - 1));
    expect(early).toMatchObject({ status: 'Eligible', registrationOpen: false, registrationState: 'NotOpenYet' });

    const late = await applicationService.previewEligibility(drive._id, asActor(student), closesAt);
    expect(late).toMatchObject({ registrationOpen: false, registrationState: 'Closed' });
    expect((await Drive.findById(drive._id)).status).toBe('Closed');
  });

  it.each(STAFF_ROLES)('%s gets 403', async (role) => {
    const user = await createUser({ role });
    const drive = await createDrive();
    const res = await preview(user, drive._id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('no token gives 401 and a bad id gives 400', async () => {
    const drive = await createDrive();
    expect((await request(app).get(`/api/drives/${drive._id}/eligibility`)).status).toBe(401);
    expect((await preview(student, 'not-an-id')).status).toBe(400);
  });
});

describe('POST /api/drives/:id/apply (APP-1 to APP-4, B.1, D117, D118)', () => {
  it('an eligible student gets 201 with one history entry, an audit entry and a frozen snapshot (roadmap item 10)', async () => {
    const drive = await createDrive({ targets: [storedTarget(otherProgramme), storedTarget(programme)] });
    const profile = await StudentProfile.findOne({ userId: student._id }).lean();

    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(201);
    const dto = res.body.data.application;
    expect(dto).toMatchObject({
      driveId: String(drive._id),
      targetIndex: 1,
      status: 'Applied',
      review: { status: 'NotRequired' },
      eligibilityResult: { status: 'Eligible', reasons: [] },
    });
    expect(dto).not.toHaveProperty('profileSnapshot');
    expect(dto.statusHistory).toHaveLength(1);
    expect(dto.statusHistory[0]).toMatchObject({ status: 'Applied', by: String(student._id), note: 'Applied' });

    const stored = await Application.findById(dto.id).lean();
    expect(String(stored.studentId)).toBe(String(student._id));
    expect(stored.appliedAt.getTime()).toBe(stored.statusHistory[0].at.getTime());
    const snapshot = stored.profileSnapshot;
    expect(snapshot).toMatchObject({
      name: student.name,
      email: student.email,
      enrollmentNo: profile.enrollmentNo,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      tenthPercent: 90,
      twelfthPercent: 85,
      activeBacklogs: 0,
      clearedBacklogs: 0,
      skills: ['Java', 'SQL'],
      projects: [{ title: 'Portal', description: 'A placement portal', link: 'https://example.com/portal' }],
      links: ['https://github.com/example'],
      verified: true,
      declaration: { choice: 'agree' },
    });
    expect(String(snapshot.programmeId)).toBe(String(programme._id));
    expect(String(snapshot.departmentId)).toBe(String(programme.departmentId));
    expect(String(snapshot.categoryId)).toBe(String(programme.categoryId));
    expect(String(snapshot.declaration.sessionId)).toBe(String(session._id));
    expect(snapshot.programmeId).toBeInstanceOf(mongoose.Types.ObjectId);
    expect(snapshot.capturedAt.getTime()).toBe(stored.appliedAt.getTime());

    const audits = await applicationAudits({ entityId: stored._id });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      entityType: 'Application',
      before: null,
      after: { status: 'Applied', review: { status: 'NotRequired' } },
    });
    expect(String(audits[0].actorId)).toBe(String(student._id));
    expect(String(audits[0].driveId)).toBe(String(drive._id));

    await StudentProfile.updateOne({ userId: student._id }, { $set: { cgpa: 9.5, verified: false } });
    const later = await Application.findById(dto.id).lean();
    expect(later.profileSnapshot.cgpa).toBe(8.2);
    expect(later.profileSnapshot.verified).toBe(true);
  });

  it('profileSnapshot, studentId, driveId, targetIndex and appliedAt cannot be changed on a saved application', async () => {
    const drive = await createDrive();
    const res = await applyTo(student, drive._id);
    const original = await Application.findById(res.body.data.application.id).lean();

    const loaded = await Application.findById(original._id);
    loaded.profileSnapshot = { cgpa: 1 };
    loaded.studentId = oid();
    loaded.driveId = oid();
    loaded.targetIndex = 5;
    loaded.appliedAt = new Date('2000-01-01T00:00:00Z');
    await loaded.save();

    const after = await Application.findById(original._id).lean();
    expect(after.profileSnapshot).toEqual(original.profileSnapshot);
    expect(String(after.studentId)).toBe(String(original.studentId));
    expect(String(after.driveId)).toBe(String(original.driveId));
    expect(after.targetIndex).toBe(original.targetIndex);
    expect(after.appliedAt.getTime()).toBe(original.appliedAt.getTime());
  });

  it('applying twice gives 409 and keeps one application (roadmap item 11)', async () => {
    const drive = await createDrive();
    expect((await applyTo(student, drive._id)).status).toBe(201);

    const again = await applyTo(student, drive._id);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'CONFLICT', message: 'You have already applied to this drive' });
    expect(await Application.countDocuments({ studentId: student._id, driveId: drive._id })).toBe(1);
    expect(await applicationAudits()).toHaveLength(1);
  });

  it('two simultaneous applies give one 201 and one 409', async () => {
    const drive = await createDrive();
    const results = await Promise.all([applyTo(student, drive._id), applyTo(student, drive._id)]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    const refused = results.find((res) => res.status === 409);
    expect(refused.body.message).toBe('You have already applied to this drive');
    expect(await Application.countDocuments({ studentId: student._id })).toBe(1);
    expect(await applicationAudits()).toHaveLength(1);
  });

  it('an Open drive past its deadline gives 409 and is closed with one automatic entry (roadmap item 12)', async () => {
    const now = Date.now();
    const drive = await createDrive({
      dates: {
        registrationOpensAt: new Date(now - 3 * DAY),
        registrationClosesAt: new Date(now - MINUTE),
        driveDate: new Date(now + 5 * DAY),
      },
    });

    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Registration is closed');
    expect((await Drive.findById(drive._id)).status).toBe('Closed');
    expect(await autoCloses(drive._id)).toBe(1);
    expect(await Application.countDocuments()).toBe(0);
  });

  it('a drive not yet open gives 409', async () => {
    const now = Date.now();
    const drive = await createDrive({
      dates: {
        registrationOpensAt: new Date(now + 10 * MINUTE),
        registrationClosesAt: new Date(now + 2 * DAY),
        driveDate: new Date(now + 5 * DAY),
      },
    });

    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Registration has not opened yet');
    expect(await Application.countDocuments()).toBe(0);
  });

  it.each(['Closed', 'InProgress', 'Completed'])('a %s drive gives 409', async (status) => {
    const drive = await createDrive({ status });
    const res = await applyTo(student, drive._id);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('Registration is closed');
    expect(await Application.countDocuments()).toBe(0);
  });

  it('another programme, a Draft and an unknown id give 404', async () => {
    const otherTarget = await createDrive({ targets: [storedTarget(otherProgramme)] });
    const draft = await createDrive({ status: 'Draft', criteriaLocked: false, publishedAt: undefined });

    for (const id of [otherTarget._id, draft._id, oid()]) {
      const res = await applyTo(student, id);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NOT_FOUND');
    }
    expect(await Application.countDocuments()).toBe(0);
  });

  it('an unverified profile is saved as Applied with review Pending and RequiresReview (roadmap item 13, T-A7)', async () => {
    const unverified = await createStudent({ verified: false });
    const drive = await createDrive();

    const res = await applyTo(unverified, drive._id);
    expect(res.status).toBe(201);
    expect(res.body.data.application).toMatchObject({
      status: 'Applied',
      review: { status: 'Pending' },
      eligibilityResult: { status: 'RequiresReview', reasons: ['The profile has not been verified yet'] },
    });
    expect(res.body.data.application.statusHistory[0].note).toBe('Applied, held for review');

    const stored = await Application.findById(res.body.data.application.id).lean();
    expect(stored.review.status).toBe('Pending');
    expect(stored.profileSnapshot.verified).toBe(false);
    const [entry] = await applicationAudits({ entityId: stored._id });
    expect(entry.after).toEqual({ status: 'Applied', review: { status: 'Pending' } });
  });

  const notEligibleCases = [
    ['low CGPA', 'CGPA_BELOW', () => createStudent({ cgpa: 6 })],
    ['missing declaration', 'DECLARATION_MISSING', () => createStudent({ declaration: undefined })],
    [
      'declaration for another session',
      'DECLARATION_OTHER_SESSION',
      () => createStudent({ declaration: { sessionId: otherSession._id, choice: 'agree', at: new Date() } }),
    ],
    [
      'confirmed debarment',
      'DEBARRED',
      async () => {
        const user = await createStudent();
        await Debarment.create(buildDebarment({ studentId: user._id, status: 'Confirmed', drivesRemaining: 3 }));
        return user;
      },
    ],
    [
      'an active full-time offer',
      'ONE_OFFER_BLOCKED',
      async () => {
        const user = await createStudent();
        await giveOffer(user);
        return user;
      },
    ],
    [
      'a running internship',
      'INTERNSHIP_RUNNING',
      async () => {
        const user = await createStudent();
        await giveOffer(user, { type: 'internship', endDate: new Date(Date.now() + 60 * DAY) });
        return user;
      },
    ],
  ];

  it.each(notEligibleCases)('%s gives 403 NOT_ELIGIBLE with the reasons and stores nothing', async (_label, code, make) => {
    const user = await make();
    const drive = await createDrive();

    const res = await applyTo(user, drive._id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('NOT_ELIGIBLE');
    expect(res.body.details.map((reason) => reason.code)).toContain(code);
    for (const reason of res.body.details) {
      expect(Object.keys(reason).sort()).toEqual(['code', 'message']);
    }
    expect(await Application.countDocuments()).toBe(0);
    expect(await applicationAudits()).toHaveLength(0);
  });

  it('a dream drive lets a placed student apply', async () => {
    const placed = await createStudent();
    await giveOffer(placed);
    const normal = await createDrive();
    const dream = await createDrive({ isDream: true });

    expect((await applyTo(placed, normal._id)).status).toBe(403);
    const res = await applyTo(placed, dream._id);
    expect(res.status).toBe(201);
    expect(res.body.data.application.eligibilityResult).toEqual({
      status: 'Eligible',
      reasons: ['Dream company exception applied'],
    });
  });

  it('a student with no profile gets 403 NOT_ELIGIBLE with PROFILE_MISSING', async () => {
    const noProfile = await createUser({ role: 'student' });
    const drive = await createDrive();

    const res = await applyTo(noProfile, drive._id);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      code: 'NOT_ELIGIBLE',
      details: [{ code: 'PROFILE_MISSING', message: 'Create your profile first' }],
    });
    expect(await Application.countDocuments()).toBe(0);
  });

  it('ignores status, review, targetIndex and verified sent in the body', async () => {
    const unverified = await createStudent({ verified: false });
    const drive = await createDrive({ targets: [storedTarget(otherProgramme), storedTarget(programme)] });

    const smuggled = await applyTo(unverified, drive._id, {
      status: 'Selected',
      review: { status: 'Approved' },
      targetIndex: 0,
      verified: true,
      eligibilityResult: { status: 'Eligible', reasons: [] },
    });
    // D277: apply body is strict; client-controlled status fields are refused (was strip-only).
    expect(smuggled.status).toBe(400);

    const res = await applyTo(unverified, drive._id);
    expect(res.status).toBe(201);
    expect(res.body.data.application).toMatchObject({
      status: 'Applied',
      targetIndex: 1,
      review: { status: 'Pending' },
      eligibilityResult: { status: 'RequiresReview' },
    });
  });

  it.each(STAFF_ROLES)('%s gets 403', async (role) => {
    const user = await createUser({ role });
    const drive = await createDrive();
    const res = await applyTo(user, drive._id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(await Application.countDocuments()).toBe(0);
  });

  it('no token gives 401', async () => {
    const drive = await createDrive();
    expect((await request(app).post(`/api/drives/${drive._id}/apply`)).status).toBe(401);
  });
});

describe('GET /api/applications/mine', () => {
  const at = (iso) => new Date(iso);

  const seedApplications = async () => {
    const other = await Company.create(buildCompany({ name: 'Wipro' }));
    const first = await createDrive();
    const second = await createDrive({ companyId: other._id, roleTitle: 'Analyst', location: 'Mumbai', status: 'Closed' });
    const third = await createDrive();
    const make = (drive, appliedAt, studentId = student._id) =>
      Application.create(buildApplication({ studentId, driveId: drive._id, appliedAt }));
    const oldest = await make(first, at('2026-11-01T05:00:00Z'));
    const newest = await make(second, at('2026-11-10T05:00:00Z'));
    const middle = await make(third, at('2026-11-05T05:00:00Z'));
    const someoneElse = await createStudent();
    await make(first, at('2026-11-12T05:00:00Z'), someoneElse._id);
    return { first, second, third, oldest, middle, newest, other };
  };

  it("lists only the caller's applications, newest first, with meta and drive info", async () => {
    const { second, oldest, middle, newest } = await seedApplications();

    const res = await listMine(student);
    expect(res.status).toBe(200);
    expect(res.body.data.map((item) => item.id)).toEqual([String(newest._id), String(middle._id), String(oldest._id)]);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });

    const [top] = res.body.data;
    expect(top).toMatchObject({
      driveId: String(second._id),
      targetIndex: 0,
      status: 'Applied',
      review: { status: 'NotRequired' },
      eligibilityResult: { status: 'Eligible', reasons: [] },
      drive: {
        id: String(second._id),
        companyName: 'Wipro',
        roleTitle: 'Analyst',
        location: 'Mumbai',
        status: 'Closed',
        registrationState: 'Closed',
      },
    });
    expect(top).not.toHaveProperty('profileSnapshot');
    expect(res.body.data[1].drive).toMatchObject({ companyName: 'Infosys', status: 'Open', registrationState: 'Open' });
  });

  it('paginates', async () => {
    const { middle } = await seedApplications();
    const res = await listMine(student, { page: 2, limit: 1 });
    expect(res.status).toBe(200);
    expect(res.body.data.map((item) => item.id)).toEqual([String(middle._id)]);
    expect(res.body.meta).toEqual({ page: 2, limit: 1, total: 3 });
  });

  it('an empty list for a student without applications', async () => {
    const res = await listMine(await createStudent());
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('loads the drives and the companies of the page with one query each', async () => {
    await seedApplications();
    const driveSpy = jest.spyOn(Drive, 'find');
    const companySpy = jest.spyOn(Company, 'find');
    try {
      const res = await listMine(student);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(driveSpy).toHaveBeenCalledTimes(1);
      expect(companySpy).toHaveBeenCalledTimes(1);
    } finally {
      driveSpy.mockRestore();
      companySpy.mockRestore();
    }
  });

  it('a limit over 100 gives 400', async () => {
    expect((await listMine(student, { limit: 101 })).status).toBe(400);
  });

  it.each(STAFF_ROLES)('%s gets 403', async (role) => {
    const res = await listMine(await createUser({ role }));
    expect(res.status).toBe(403);
  });

  it('no token gives 401', async () => {
    expect((await request(app).get('/api/applications/mine')).status).toBe(401);
  });
});
