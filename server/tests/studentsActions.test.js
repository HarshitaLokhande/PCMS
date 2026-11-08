const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const StudentProfile = require('../src/models/StudentProfile');
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const AuditLog = require('../src/models/AuditLog');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildStudentProfile,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const detailPaths = (res) => (res.body.details || []).map((d) => d.path);

let dept;
let otherDept;
let tech;
let mgmt;
let programme;
let mgmtProgramme;
let otherDeptProgramme;
let studentA;
let studentB;
let studentC;
let admin;

const newProfile = (overrides = {}) => ({
  enrollmentNo: 'IT001',
  programmeId: String(programme._id),
  batch: 2027,
  completedSemesters: 2,
  cgpa: 8.25,
  tenthPercent: 91.5,
  twelfthPercent: 85,
  ...overrides,
});

const declare = (actor, userId, body) =>
  request(app).put(`/api/students/${userId}/declaration`).set(authHeader(actor)).send(body);
const verify = (actor, userId, body) =>
  request(app).post(`/api/students/${userId}/verify`).set(authHeader(actor)).send(body);
const list = (actor, query = {}) => request(app).get('/api/students').query(query).set(authHeader(actor));
const patch = (actor, userId, body) =>
  request(app).patch(`/api/students/${userId}`).set(authHeader(actor)).send(body);

async function createProfileFor(student, overrides = {}) {
  const res = await request(app).post('/api/students').set(authHeader(student)).send(newProfile(overrides));
  expect(res.status).toBe(201);
  return res.body.data.profile;
}

const stored = (student) => StudentProfile.findOne({ userId: student._id }).lean();
const audits = (action) => AuditLog.find({ action, entityType: 'StudentProfile' }).sort({ _id: 1 }).lean();
const createSession = (overrides) => Session.create(buildSession(overrides));
const assign = (user, overrides) =>
  CoordinatorAssignment.create(buildCoordinatorAssignment({ userId: user._id, ...overrides }));

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    Session.init(),
    StudentProfile.init(),
    CoordinatorAssignment.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  dept = await Department.create(buildDepartment({ name: 'Information Technology' }));
  otherDept = await Department.create(buildDepartment({ name: 'Mechanical' }));
  tech = await Category.create(buildCategory({ name: 'Technical' }));
  mgmt = await Category.create(buildCategory({ name: 'Management' }));
  programme = await Programme.create(
    buildProgramme({ name: 'MTech IT', departmentId: dept._id, categoryId: tech._id, durationSemesters: 4 })
  );
  mgmtProgramme = await Programme.create(
    buildProgramme({ name: 'MBA IT', departmentId: dept._id, categoryId: mgmt._id, durationSemesters: 4 })
  );
  otherDeptProgramme = await Programme.create(
    buildProgramme({
      name: 'BTech Mech',
      departmentId: otherDept._id,
      categoryId: tech._id,
      durationSemesters: 8,
    })
  );
  studentA = await createUser({ role: 'student', name: 'Asha Patil', email: 'asha@college.edu' });
  studentB = await createUser({ role: 'student', name: 'Bala Rao', email: 'bala@college.edu' });
  studentC = await createUser({ role: 'student', name: 'Chitra Nair', email: 'chitra@college.edu' });
  admin = await createUser({ role: 'admin' });
});

describe('authentication', () => {
  it('the new routes return 401 without a token', async () => {
    const id = String(oid());
    const responses = [
      await request(app).put(`/api/students/${id}/declaration`).send({ choice: 'agree' }),
      await request(app).post(`/api/students/${id}/verify`),
      await request(app).get('/api/students'),
    ];
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });
});

describe('PUT /api/students/:userId/declaration', () => {
  let session;

  beforeEach(async () => {
    await createProfileFor(studentA);
    session = await createSession({ eligibleBatches: [2027] });
  });

  it('a student agrees: stores sessionId, choice and time, and writes an audit entry', async () => {
    const startedAt = Date.now();
    const res = await declare(studentA, studentA._id, { choice: 'agree' });

    expect(res.status).toBe(200);
    expect(res.body.data.declaration).toMatchObject({ sessionId: String(session._id), choice: 'agree' });
    expect(new Date(res.body.data.declaration.at).getTime()).toBeGreaterThanOrEqual(startedAt - 1000);

    const profile = await stored(studentA);
    expect(String(profile.declaration.sessionId)).toBe(String(session._id));
    expect(profile.declaration.choice).toBe('agree');
    expect(profile.declaration.at).toBeInstanceOf(Date);

    const entries = await audits(AUDIT_ACTIONS.DECLARATION_RECORDED);
    expect(entries).toHaveLength(1);
    expect(String(entries[0].actorId)).toBe(String(studentA._id));
    expect(String(entries[0].entityId)).toBe(String(profile._id));
    expect(entries[0].before).toBeNull();
    expect(entries[0].after.choice).toBe('agree');
    expect(String(entries[0].after.sessionId)).toBe(String(session._id));
  });

  it('changing to do_not_agree writes a new audit entry with before and after', async () => {
    await declare(studentA, studentA._id, { choice: 'agree' });
    const res = await declare(studentA, studentA._id, { choice: 'do_not_agree' });

    expect(res.status).toBe(200);
    expect(res.body.data.declaration.choice).toBe('do_not_agree');
    expect((await stored(studentA)).declaration.choice).toBe('do_not_agree');

    const entries = await audits(AUDIT_ACTIONS.DECLARATION_RECORDED);
    expect(entries).toHaveLength(2);
    expect(entries[1].before.choice).toBe('agree');
    expect(entries[1].after.choice).toBe('do_not_agree');
  });

  it('the same choice again returns 200 without a new audit entry or a new time', async () => {
    const first = await declare(studentA, studentA._id, { choice: 'agree' });
    const again = await declare(studentA, studentA._id, { choice: 'agree' });

    expect(again.status).toBe(200);
    expect(again.body.data.declaration).toEqual(first.body.data.declaration);
    expect(await audits(AUDIT_ACTIONS.DECLARATION_RECORDED)).toHaveLength(1);
  });

  it('the same choice for a newer session is recorded again', async () => {
    await declare(studentA, studentA._id, { choice: 'agree' });
    const newer = await createSession({ eligibleBatches: [2027], startDate: new Date('2026-12-01T00:00:00Z') });

    const res = await declare(studentA, studentA._id, { choice: 'agree' });
    expect(res.status).toBe(200);
    expect(res.body.data.declaration.sessionId).toBe(String(newer._id));
    expect(await audits(AUDIT_ACTIONS.DECLARATION_RECORDED)).toHaveLength(2);
  });

  it('a student without a profile gets 409', async () => {
    const res = await declare(studentB, studentB._id, { choice: 'agree' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'CONFLICT', message: 'Create your profile first' });
  });

  it('no active session for the batch gives 409', async () => {
    await Session.deleteMany({});
    await createSession({ eligibleBatches: [2028] });

    const res = await declare(studentA, studentA._id, { choice: 'agree' });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('No active placement session for your batch');
    expect((await stored(studentA)).declaration).toBeUndefined();
    expect(await audits(AUDIT_ACTIONS.DECLARATION_RECORDED)).toHaveLength(0);
  });

  it('a session for another batch is not used', async () => {
    await createSession({ eligibleBatches: [2028], startDate: new Date('2026-12-01T00:00:00Z') });
    const res = await declare(studentA, studentA._id, { choice: 'agree' });
    expect(res.body.data.declaration.sessionId).toBe(String(session._id));
  });

  it('an inactive session is not used', async () => {
    await createSession({
      eligibleBatches: [2027],
      startDate: new Date('2026-12-01T00:00:00Z'),
      active: false,
    });
    const res = await declare(studentA, studentA._id, { choice: 'agree' });
    expect(res.body.data.declaration.sessionId).toBe(String(session._id));

    await Session.updateOne({ _id: session._id }, { active: false });
    const none = await declare(studentA, studentA._id, { choice: 'do_not_agree' });
    expect(none.status).toBe(409);
  });

  it('the latest start date wins when two sessions match', async () => {
    const later = await createSession({
      eligibleBatches: [2026, 2027],
      startDate: new Date('2026-09-01T00:00:00Z'),
    });
    const res = await declare(studentA, studentA._id, { choice: 'agree' });
    expect(res.body.data.declaration.sessionId).toBe(String(later._id));
  });

  it.each(['admin', 'po', 'coordinator'])('%s gets 403 and nothing is stored', async (role) => {
    const staff = await createUser({ role, departmentId: dept._id, categoryId: tech._id });
    if (role === 'coordinator') await assign(staff, { scope: { departmentId: dept._id } });

    const res = await declare(staff, studentA._id, { choice: 'agree' });
    expect(res.status).toBe(403);
    expect((await stored(studentA)).declaration).toBeUndefined();
  });

  it("another student's id gives 403", async () => {
    await createProfileFor(studentB, { enrollmentNo: 'IT002' });
    const res = await declare(studentB, studentA._id, { choice: 'agree' });
    expect(res.status).toBe(403);
    expect((await stored(studentA)).declaration).toBeUndefined();
  });

  it('a bad choice gives 400', async () => {
    const res = await declare(studentA, studentA._id, { choice: 'maybe' });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.choice');
  });

  it('an unknown field such as at or sessionId gives 400', async () => {
    const res = await declare(studentA, studentA._id, {
      choice: 'agree',
      at: '2020-01-01T00:00:00Z',
      sessionId: String(oid()),
    });
    expect(res.status).toBe(400);
    expect((await stored(studentA)).declaration).toBeUndefined();
  });

  it('a malformed id gives 400', async () => {
    const res = await declare(studentA, 'not-an-id', { choice: 'agree' });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('params.userId');
  });
});

describe('POST /api/students/:userId/verify', () => {
  let coordinator;

  beforeEach(async () => {
    await createProfileFor(studentA);
    coordinator = await createUser({ role: 'coordinator' });
  });

  const expectUnverified = async () => {
    const profile = await stored(studentA);
    expect(profile.verified).toBe(false);
    expect(profile.verifiedBy).toBeUndefined();
    expect(await audits(AUDIT_ACTIONS.PROFILE_VERIFIED)).toHaveLength(0);
  };

  it('a coordinator with registration_verification and a covering scope verifies', async () => {
    await assign(coordinator, {
      functions: ['registration_verification'],
      scope: { departmentId: dept._id, categoryId: tech._id },
    });
    const startedAt = Date.now();

    const res = await verify(coordinator, studentA._id);

    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({
      userId: String(studentA._id),
      verified: true,
      verifiedBy: String(coordinator._id),
    });
    const profile = await stored(studentA);
    expect(profile.verified).toBe(true);
    expect(String(profile.verifiedBy)).toBe(String(coordinator._id));
    expect(profile.verifiedAt.getTime()).toBeGreaterThanOrEqual(startedAt - 1000);

    const entries = await audits(AUDIT_ACTIONS.PROFILE_VERIFIED);
    expect(entries).toHaveLength(1);
    expect(String(entries[0].actorId)).toBe(String(coordinator._id));
    expect(entries[0].before).toEqual({ verified: false, verifiedBy: null });
    expect(entries[0].after.verified).toBe(true);
    expect(String(entries[0].after.verifiedBy)).toBe(String(coordinator._id));
  });

  it('a coordinator with only the assessment function gets 403', async () => {
    await assign(coordinator, { functions: ['assessment'], scope: { departmentId: dept._id } });
    expect((await verify(coordinator, studentA._id)).status).toBe(403);
    await expectUnverified();
  });

  it('a coordinator outside the scope gets 403', async () => {
    await assign(coordinator, { scope: { departmentId: otherDept._id } });
    const res = await verify(coordinator, studentA._id);
    expect(res.status).toBe(403);
    expect(res.body.data).toBeUndefined();
    await expectUnverified();
  });

  it('the function and the covering scope must be on the same assignment (D57)', async () => {
    await assign(coordinator, { functions: ['registration_verification'], scope: { departmentId: otherDept._id } });
    await assign(coordinator, { functions: ['assessment'], scope: { departmentId: dept._id } });
    expect((await verify(coordinator, studentA._id)).status).toBe(403);
    await expectUnverified();
  });

  it('a coordinator with no assignment gets 403', async () => {
    expect((await verify(coordinator, studentA._id)).status).toBe(403);
    await expectUnverified();
  });

  it('a PO of the same department verifies', async () => {
    const po = await createUser({ role: 'po', departmentId: dept._id, categoryId: tech._id });
    const res = await verify(po, studentA._id);
    expect(res.status).toBe(200);
    expect(res.body.data.profile.verifiedBy).toBe(String(po._id));
  });

  it('a PO of another department gets 403', async () => {
    const po = await createUser({ role: 'po', departmentId: otherDept._id, categoryId: tech._id });
    expect((await verify(po, studentA._id)).status).toBe(403);
    await expectUnverified();
  });

  it('an admin verifies', async () => {
    const res = await verify(admin, studentA._id);
    expect(res.status).toBe(200);
    expect(res.body.data.profile.verified).toBe(true);
    expect(await audits(AUDIT_ACTIONS.PROFILE_VERIFIED)).toHaveLength(1);
  });

  it('verifiedBy in the body is ignored; the actor is recorded', async () => {
    const res = await verify(admin, studentA._id, { verifiedBy: String(oid()), verified: false });
    expect(res.status).toBe(200);
    expect(String((await stored(studentA)).verifiedBy)).toBe(String(admin._id));
  });

  it.each(['student', 'volunteer', 'training'])('%s gets 403', async (role) => {
    const user = await createUser({ role, departmentId: dept._id });
    if (role === 'volunteer') await assign(user, { scope: { departmentId: dept._id } });
    expect((await verify(user, studentA._id)).status).toBe(403);
    await expectUnverified();
  });

  it('an already verified profile returns 200 with no new audit entry', async () => {
    const po = await createUser({ role: 'po', departmentId: dept._id, categoryId: tech._id });
    await verify(po, studentA._id);
    const first = await stored(studentA);

    const res = await verify(admin, studentA._id);
    expect(res.status).toBe(200);
    expect(res.body.data.profile.verifiedBy).toBe(String(po._id));
    const after = await stored(studentA);
    expect(String(after.verifiedBy)).toBe(String(po._id));
    expect(after.verifiedAt.getTime()).toBe(first.verifiedAt.getTime());
    expect(await audits(AUDIT_ACTIONS.PROFILE_VERIFIED)).toHaveLength(1);
  });

  it('an unknown id gives 404', async () => {
    const res = await verify(admin, oid());
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('a malformed id gives 400', async () => {
    const res = await verify(admin, 'not-an-id');
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('params.userId');
  });

  it("a student's later PATCH of cgpa resets the verification", async () => {
    await verify(admin, studentA._id);
    const res = await patch(studentA, studentA._id, { cgpa: 9.1 });
    expect(res.status).toBe(200);

    const profile = await stored(studentA);
    expect(profile.verified).toBe(false);
    expect(profile.verifiedBy).toBeUndefined();
    expect(profile.verifiedAt).toBeUndefined();
  });

  describe('self-verification', () => {
    beforeEach(async () => {
      await StudentProfile.create(
        buildStudentProfile({
          userId: admin._id,
          programmeId: programme._id,
          departmentId: dept._id,
          categoryId: tech._id,
        })
      );
    });

    it('a user cannot verify their own id (403)', async () => {
      const res = await verify(admin, admin._id);
      expect(res.status).toBe(403);
      expect((await StudentProfile.findOne({ userId: admin._id }).lean()).verified).toBe(false);
    });

    it('an uppercase form of their own id is still refused', async () => {
      const res = await verify(admin, String(admin._id).toUpperCase());
      expect(res.status).toBe(403);
      expect((await StudentProfile.findOne({ userId: admin._id }).lean()).verified).toBe(false);
    });
  });
});

describe('GET /api/students', () => {
  let session;

  beforeEach(async () => {
    session = await createSession({ eligibleBatches: [2027, 2028] });
    await createProfileFor(studentA, { enrollmentNo: 'IT001' });
    await createProfileFor(studentB, {
      enrollmentNo: 'MBA001',
      programmeId: String(mgmtProgramme._id),
      batch: 2028,
    });
    await createProfileFor(studentC, {
      enrollmentNo: 'ME001',
      programmeId: String(otherDeptProgramme._id),
    });
    await verify(admin, studentC._id);
    await declare(studentA, studentA._id, { choice: 'agree' });
    await declare(studentB, studentB._id, { choice: 'do_not_agree' });
  });

  const enrollments = (res) => res.body.data.map((item) => item.enrollmentNo);

  it.each(['student', 'volunteer', 'training'])('%s gets 403', async (role) => {
    const user = await createUser({ role, departmentId: dept._id });
    if (role === 'volunteer') await assign(user, { scope: { departmentId: dept._id } });
    const res = await list(user);
    expect(res.status).toBe(403);
    expect(res.body.data).toBeUndefined();
  });

  it('admin sees everyone, sorted by enrollmentNo, with public fields only', async () => {
    const res = await list(admin);
    expect(res.status).toBe(200);
    expect(enrollments(res)).toEqual(['IT001', 'MBA001', 'ME001']);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });

    const first = res.body.data[0];
    expect(first).toMatchObject({
      userId: String(studentA._id),
      name: 'Asha Patil',
      email: 'asha@college.edu',
      programme: { id: String(programme._id), name: 'MTech IT' },
      departmentId: String(dept._id),
      categoryId: String(tech._id),
      verified: false,
      declaration: { sessionId: String(session._id), choice: 'agree' },
    });
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('a PO sees only their department and category', async () => {
    const po = await createUser({ role: 'po', departmentId: dept._id, categoryId: tech._id });
    const res = await list(po);
    expect(enrollments(res)).toEqual(['IT001']);
    expect(res.body.meta.total).toBe(1);

    const poNoCategory = await createUser({ role: 'po', departmentId: dept._id });
    expect(enrollments(await list(poNoCategory))).toEqual(['IT001', 'MBA001']);
  });

  it('a PO without a department sees an empty page', async () => {
    const po = await createUser({ role: 'po' });
    const res = await list(po);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], meta: { page: 1, limit: 20, total: 0 } });
  });

  it('a coordinator with no assignment sees an empty page with total 0', async () => {
    const coordinator = await createUser({ role: 'coordinator' });
    const res = await list(coordinator);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [], meta: { page: 1, limit: 20, total: 0 } });
  });

  it('a coordinator with an assignment but no scope sees an empty page', async () => {
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, {});
    const res = await list(coordinator);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('a coordinator with a scope sees only covered students', async () => {
    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, { functions: ['assessment'], scope: { programmeIds: [mgmtProgramme._id] } });
    await assign(coordinator, { scope: { departmentId: otherDept._id } });

    const res = await list(coordinator);
    expect(res.status).toBe(200);
    expect(enrollments(res)).toEqual(['MBA001', 'ME001']);
    expect(res.body.meta.total).toBe(2);
  });

  it('filters by verified', async () => {
    expect(enrollments(await list(admin, { verified: 'true' }))).toEqual(['ME001']);
    expect(enrollments(await list(admin, { verified: 'false' }))).toEqual(['IT001', 'MBA001']);
  });

  it('filters by declaration, including none', async () => {
    expect(enrollments(await list(admin, { declaration: 'none' }))).toEqual(['ME001']);
    expect(enrollments(await list(admin, { declaration: 'agree' }))).toEqual(['IT001']);
    expect(enrollments(await list(admin, { declaration: 'do_not_agree' }))).toEqual(['MBA001']);
  });

  it('filters by batch, programme, department and category', async () => {
    expect(enrollments(await list(admin, { batch: 2028 }))).toEqual(['MBA001']);
    expect(enrollments(await list(admin, { programmeId: String(programme._id) }))).toEqual(['IT001']);
    expect(enrollments(await list(admin, { departmentId: String(otherDept._id) }))).toEqual(['ME001']);
    expect(enrollments(await list(admin, { categoryId: String(mgmt._id) }))).toEqual(['MBA001']);
  });

  it('q matches a name prefix, an email prefix or an enrollmentNo prefix', async () => {
    expect(enrollments(await list(admin, { q: 'bala' }))).toEqual(['MBA001']);
    expect(enrollments(await list(admin, { q: 'chitra@' }))).toEqual(['ME001']);
    expect(enrollments(await list(admin, { q: 'it0' }))).toEqual(['IT001']);
    expect(enrollments(await list(admin, { q: 'M' }))).toEqual(['MBA001', 'ME001']);
    expect(enrollments(await list(admin, { q: 'Patil' }))).toEqual([]);
  });

  it('q is matched literally, so ".*" finds nobody', async () => {
    const res = await list(admin, { q: '.*' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('q longer than 100 characters gives 400', async () => {
    const res = await list(admin, { q: 'a'.repeat(101) });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('query.q');
  });

  it('bad filter values give 400', async () => {
    const res = await list(admin, { verified: 'yes', declaration: 'maybe', programmeId: 'x' });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(
      expect.arrayContaining(['query.verified', 'query.declaration', 'query.programmeId'])
    );
  });

  it("the caller's scope still applies when a filter asks for another department", async () => {
    const po = await createUser({ role: 'po', departmentId: dept._id });
    const res = await list(po, { departmentId: String(otherDept._id) });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);

    const coordinator = await createUser({ role: 'coordinator' });
    await assign(coordinator, { scope: { departmentId: dept._id, categoryId: tech._id } });
    const byProgramme = await list(coordinator, { programmeId: String(otherDeptProgramme._id) });
    expect(byProgramme.body.data).toEqual([]);
  });

  it('paginates with page, limit and total', async () => {
    const res = await list(admin, { page: 2, limit: 2 });
    expect(res.status).toBe(200);
    expect(enrollments(res)).toEqual(['ME001']);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });

    const beyond = await list(admin, { page: 5, limit: 2 });
    expect(beyond.body).toEqual({ data: [], meta: { page: 5, limit: 2, total: 3 } });
  });
});

describe('no passwordHash in any response', () => {
  it('declaration, verify and list responses never contain passwordHash', async () => {
    await createSession({ eligibleBatches: [2027] });
    await createProfileFor(studentA);
    const responses = [
      await declare(studentA, studentA._id, { choice: 'agree' }),
      await verify(admin, studentA._id),
      await verify(admin, studentA._id),
      await list(admin),
      await list(admin, { q: 'asha' }),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password/i);
    }
  });
});
