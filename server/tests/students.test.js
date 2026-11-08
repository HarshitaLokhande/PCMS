const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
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
let admin;

const newProfile = (overrides = {}) => ({
  enrollmentNo: 'it/2023_001',
  programmeId: String(programme._id),
  batch: 2027,
  completedSemesters: 2,
  cgpa: 8.25,
  tenthPercent: 91.5,
  twelfthPercent: 85,
  ...overrides,
});

const post = (actor, body) => request(app).post('/api/students').set(authHeader(actor)).send(body);
const getMe = (actor) => request(app).get('/api/students/me').set(authHeader(actor));
const getOne = (actor, userId) => request(app).get(`/api/students/${userId}`).set(authHeader(actor));
const patch = (actor, userId, body) =>
  request(app).patch(`/api/students/${userId}`).set(authHeader(actor)).send(body);

// Creates a profile through the API, so the department and category come from the programme.
async function createProfileFor(student, overrides = {}) {
  const res = await post(student, newProfile(overrides));
  expect(res.status).toBe(201);
  return res.body.data.profile;
}

async function markVerified(student, verifier) {
  const profile = await StudentProfile.findOne({ userId: student._id });
  profile.verified = true;
  profile.verifiedBy = verifier._id;
  profile.verifiedAt = new Date('2026-11-01T05:00:00Z');
  await profile.save();
}

const profileAudits = (action) => AuditLog.find({ action, entityType: 'StudentProfile' }).lean();

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    StudentProfile.init(),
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
  studentA = await createUser({ role: 'student', name: 'Asha Patil' });
  studentB = await createUser({ role: 'student', name: 'Bala Rao' });
  admin = await createUser({ role: 'admin' });
});

describe('authentication and roles', () => {
  it('every route returns 401 without a token', async () => {
    const id = String(oid());
    const responses = [
      await request(app).post('/api/students').send(newProfile()),
      await request(app).get('/api/students/me'),
      await request(app).get(`/api/students/${id}`),
      await request(app).patch(`/api/students/${id}`).send({ cgpa: 9 }),
    ];
    for (const res of responses) {
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it.each(['admin', 'po', 'coordinator', 'volunteer', 'training'])(
    '%s cannot create a profile or patch one (403)',
    async (role) => {
      const staff = await createUser({ role, departmentId: dept._id, categoryId: tech._id });
      await createProfileFor(studentA);

      const created = await post(staff, newProfile({ enrollmentNo: 'STAFF001' }));
      expect(created.status).toBe(403);
      const patched = await patch(staff, studentA._id, { cgpa: 9 });
      expect(patched.status).toBe(403);

      expect(await StudentProfile.countDocuments()).toBe(1);
      const stored = await StudentProfile.findOne({ userId: studentA._id }).lean();
      expect(stored.cgpa).toBe(8.25);
    }
  );

  it('staff cannot read /me (403)', async () => {
    expect((await getMe(admin)).status).toBe(403);
  });
});

describe('POST /api/students', () => {
  it('creates the caller profile (201) with department and category from the programme', async () => {
    const res = await post(studentA, newProfile({ skills: ['React'] }));

    expect(res.status).toBe(201);
    const { profile } = res.body.data;
    expect(profile).toMatchObject({
      userId: String(studentA._id),
      name: 'Asha Patil',
      email: studentA.email,
      enrollmentNo: 'IT/2023_001',
      programme: { id: String(programme._id), name: 'MTech IT' },
      departmentId: String(dept._id),
      categoryId: String(tech._id),
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.25,
      tenthPercent: 91.5,
      twelfthPercent: 85,
      activeBacklogs: 0,
      clearedBacklogs: 0,
      skills: ['React'],
      projects: [],
      links: [],
      verified: false,
      verifiedBy: null,
      verifiedAt: null,
      declaration: null,
    });
    expect(profile).not.toHaveProperty('_id');
    expect(profile).not.toHaveProperty('__v');
    expect(profile).not.toHaveProperty('resume');
    expect(profile).not.toHaveProperty('createdAt');

    const user = await User.findById(studentA._id).lean();
    expect(String(user.departmentId)).toBe(String(dept._id));
    expect(String(user.categoryId)).toBe(String(tech._id));

    const audits = await profileAudits(AUDIT_ACTIONS.PROFILE_CREATED);
    expect(audits).toHaveLength(1);
    expect(String(audits[0].actorId)).toBe(String(studentA._id));
    const stored = await StudentProfile.findOne({ userId: studentA._id }).lean();
    expect(String(audits[0].entityId)).toBe(String(stored._id));
  });

  it('a second create by the same student gives 409', async () => {
    await createProfileFor(studentA);
    const res = await post(studentA, newProfile({ enrollmentNo: 'IT2023999' }));
    expect(res.status).toBe(409);
    expect(await StudentProfile.countDocuments()).toBe(1);
  });

  it('a duplicate enrollmentNo gives 409, ignoring case', async () => {
    await createProfileFor(studentA, { enrollmentNo: 'IT2023001' });
    const res = await post(studentB, newProfile({ enrollmentNo: 'it2023001' }));
    expect(res.status).toBe(409);
    expect(detailPaths(res)).toContain('body.enrollmentNo');
    expect(await StudentProfile.countDocuments()).toBe(1);
  });

  it('ignores role, verified, departmentId and other server fields in the body', async () => {
    const res = await post(
      studentA,
      newProfile({
        role: 'admin',
        verified: true,
        verifiedBy: String(admin._id),
        verifiedAt: '2026-11-01T00:00:00Z',
        departmentId: String(otherDept._id),
        categoryId: String(mgmt._id),
        userId: String(studentB._id),
        declaration: { choice: 'agree' },
      })
    );

    expect(res.status).toBe(201);
    const stored = await StudentProfile.findOne({ userId: studentA._id }).lean();
    expect(stored.verified).toBe(false);
    expect(stored.verifiedBy).toBeUndefined();
    expect(stored.verifiedAt).toBeUndefined();
    expect(String(stored.departmentId)).toBe(String(dept._id));
    expect(String(stored.categoryId)).toBe(String(tech._id));
    expect(stored.declaration?.choice).toBeUndefined();
    expect(await StudentProfile.exists({ userId: studentB._id })).toBeNull();
    const user = await User.findById(studentA._id).lean();
    expect(user.role).toBe('student');
  });

  it('rejects completedSemesters above the programme duration (400)', async () => {
    const res = await post(studentA, newProfile({ completedSemesters: 5 }));
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.completedSemesters');
    expect(await StudentProfile.countDocuments()).toBe(0);
  });

  it('rejects an inactive or unknown programme (400)', async () => {
    programme.active = false;
    await programme.save();

    const inactive = await post(studentA, newProfile());
    expect(inactive.status).toBe(400);
    expect(detailPaths(inactive)).toContain('body.programmeId');

    const unknown = await post(studentA, newProfile({ programmeId: String(oid()) }));
    expect(unknown.status).toBe(400);
    expect(await StudentProfile.countDocuments()).toBe(0);
  });

  it.each([
    ['cgpa 11', { cgpa: 11 }, 'body.cgpa'],
    ['cgpa with three decimals', { cgpa: 8.255 }, 'body.cgpa'],
    ['tenthPercent 101', { tenthPercent: 101 }, 'body.tenthPercent'],
    ['twelfthPercent with three decimals', { twelfthPercent: 85.125 }, 'body.twelfthPercent'],
    ['negative activeBacklogs', { activeBacklogs: -1 }, 'body.activeBacklogs'],
    ['negative clearedBacklogs', { clearedBacklogs: -2 }, 'body.clearedBacklogs'],
    ['fractional backlogs', { activeBacklogs: 1.5 }, 'body.activeBacklogs'],
    ['batch 1999', { batch: 1999 }, 'body.batch'],
    ['completedSemesters 21', { completedSemesters: 21 }, 'body.completedSemesters'],
    ['enrollmentNo with a space', { enrollmentNo: 'IT 2023' }, 'body.enrollmentNo'],
    ['enrollmentNo too short', { enrollmentNo: 'AB' }, 'body.enrollmentNo'],
    ['enrollmentNo with a dollar sign', { enrollmentNo: 'IT$2023' }, 'body.enrollmentNo'],
    ['string cgpa', { cgpa: '8.2' }, 'body.cgpa'],
    ['bad programmeId', { programmeId: 'not-an-id' }, 'body.programmeId'],
  ])('rejects %s (400)', async (label, overrides, path) => {
    const res = await post(studentA, newProfile(overrides));
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toContain(path);
    expect(await StudentProfile.countDocuments()).toBe(0);
  });

  it('rejects a missing required field (400)', async () => {
    const { cgpa, ...withoutCgpa } = newProfile();
    const res = await post(studentA, withoutCgpa);
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.cgpa');
  });

  it.each([
    ['javascript: in a project link', { projects: [{ title: 'XSS', link: 'javascript:alert(1)' }] }, 'body.projects.0.link'],
    ['javascript: in links', { links: ['javascript:alert(1)'] }, 'body.links.0'],
    ['data: in links', { links: ['data:text/html,<script>alert(1)</script>'] }, 'body.links.0'],
    ['ftp: in links', { links: ['ftp://example.com/file'] }, 'body.links.0'],
    ['a link that is not a URL', { links: ['github.com/asha'] }, 'body.links.0'],
    ['a link over 300 characters', { links: [`https://example.com/${'a'.repeat(300)}`] }, 'body.links.0'],
  ])('rejects %s (400)', async (label, overrides, path) => {
    const res = await post(studentA, newProfile(overrides));
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain(path);
    expect(await StudentProfile.countDocuments()).toBe(0);
  });

  it('accepts http and https links in projects and links', async () => {
    const profile = await createProfileFor(studentA, {
      projects: [
        { title: 'PCMS', description: 'Placement platform', link: 'https://github.com/asha/pcms' },
        { title: 'Notes' },
      ],
      links: ['https://linkedin.com/in/asha', 'http://asha.dev'],
    });
    expect(profile.projects).toEqual([
      { title: 'PCMS', description: 'Placement platform', link: 'https://github.com/asha/pcms' },
      { title: 'Notes' },
    ]);
    expect(profile.links).toEqual(['https://linkedin.com/in/asha', 'http://asha.dev']);
  });

  it('trims skills and removes duplicates ignoring case', async () => {
    const profile = await createProfileFor(studentA, {
      skills: [' React ', 'react', 'Node.js', 'REACT', 'node.js', 'SQL'],
    });
    expect(profile.skills).toEqual(['React', 'Node.js', 'SQL']);
  });

  it('rejects too many skills, an empty skill or too many projects (400)', async () => {
    const skills = Array.from({ length: 31 }, (_, i) => `Skill ${i}`);
    expect((await post(studentA, newProfile({ skills }))).status).toBe(400);
    expect((await post(studentA, newProfile({ skills: ['  '] }))).status).toBe(400);
    const projects = Array.from({ length: 11 }, (_, i) => ({ title: `Project ${i}` }));
    expect((await post(studentA, newProfile({ projects }))).status).toBe(400);
  });
});

describe('GET /api/students/me', () => {
  it('returns null before the profile exists and the profile after (D56)', async () => {
    const before = await getMe(studentA);
    expect(before.status).toBe(200);
    expect(before.body).toEqual({ data: { profile: null } });

    await createProfileFor(studentA);
    const after = await getMe(studentA);
    expect(after.status).toBe(200);
    expect(after.body.data.profile).toMatchObject({
      userId: String(studentA._id),
      enrollmentNo: 'IT/2023_001',
      programme: { id: String(programme._id), name: 'MTech IT' },
    });
  });
});

describe('GET /api/students/:userId', () => {
  it('student A reading student B gives 403 (IDOR)', async () => {
    await createProfileFor(studentA);
    await createProfileFor(studentB, { enrollmentNo: 'IT2023002' });

    const res = await getOne(studentA, studentB._id);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(res.body.data).toBeUndefined();
  });

  it('student A reading student B gives 403 even when B has no profile', async () => {
    await createProfileFor(studentA);
    expect((await getOne(studentA, studentB._id)).status).toBe(403);
    expect((await getOne(studentA, oid())).status).toBe(403);
  });

  it('a student reads their own profile by id, and gets 404 before creating one', async () => {
    expect((await getOne(studentA, studentA._id)).status).toBe(404);

    await createProfileFor(studentA);
    const res = await getOne(studentA, studentA._id);
    expect(res.status).toBe(200);
    expect(res.body.data.profile.userId).toBe(String(studentA._id));
  });

  it('admin reads any profile', async () => {
    await createProfileFor(studentB, { programmeId: String(otherDeptProgramme._id) });
    const res = await getOne(admin, studentB._id);
    expect(res.status).toBe(200);
    expect(res.body.data.profile.departmentId).toBe(String(otherDept._id));
  });

  describe('po', () => {
    beforeEach(async () => {
      await createProfileFor(studentA);
    });

    it('of the same department and category reads (200)', async () => {
      const po = await createUser({ role: 'po', departmentId: dept._id, categoryId: tech._id });
      const res = await getOne(po, studentA._id);
      expect(res.status).toBe(200);
      expect(res.body.data.profile.userId).toBe(String(studentA._id));
    });

    it('of another department gets 403', async () => {
      const po = await createUser({ role: 'po', departmentId: otherDept._id, categoryId: tech._id });
      const res = await getOne(po, studentA._id);
      expect(res.status).toBe(403);
      expect(res.body.data).toBeUndefined();
    });

    it('of the same department but another category gets 403', async () => {
      const po = await createUser({ role: 'po', departmentId: dept._id, categoryId: mgmt._id });
      expect((await getOne(po, studentA._id)).status).toBe(403);
    });
  });

  describe('coordinator', () => {
    let coordinator;

    beforeEach(async () => {
      await createProfileFor(studentA);
      coordinator = await createUser({ role: 'coordinator' });
    });

    it('with an assignment covering the student reads (200)', async () => {
      await CoordinatorAssignment.create(
        buildCoordinatorAssignment({
          userId: coordinator._id,
          functions: ['assessment'],
          scope: { departmentId: dept._id, categoryId: tech._id },
        })
      );
      expect((await getOne(coordinator, studentA._id)).status).toBe(200);
    });

    it('with an assignment for another scope gets 403', async () => {
      await CoordinatorAssignment.create(
        buildCoordinatorAssignment({
          userId: coordinator._id,
          scope: { programmeIds: [mgmtProgramme._id] },
        })
      );
      expect((await getOne(coordinator, studentA._id)).status).toBe(403);
    });

    it('with no assignment gets 403', async () => {
      expect((await getOne(coordinator, studentA._id)).status).toBe(403);
    });
  });

  it.each(['volunteer', 'training'])('%s gets 403', async (role) => {
    await createProfileFor(studentA);
    const user = await createUser({ role, departmentId: dept._id });
    if (role === 'volunteer') {
      await CoordinatorAssignment.create(
        buildCoordinatorAssignment({ userId: user._id, scope: { departmentId: dept._id } })
      );
    }
    expect((await getOne(user, studentA._id)).status).toBe(403);
  });

  it('an unknown id gives 404 for an allowed caller', async () => {
    const res = await getOne(admin, oid());
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('a malformed id gives 400', async () => {
    const res = await getOne(admin, 'not-an-id');
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('params.userId');
  });
});

describe('PATCH /api/students/:userId', () => {
  let verifier;

  beforeEach(async () => {
    verifier = await createUser({ role: 'po', departmentId: dept._id, categoryId: tech._id });
    await createProfileFor(studentA, {
      skills: ['React'],
      links: ['https://github.com/asha'],
    });
    await markVerified(studentA, verifier);
  });

  const storedA = () => StudentProfile.findOne({ userId: studentA._id }).lean();

  it('changing cgpa resets verified, verifiedBy and verifiedAt and audits PROFILE_UPDATED (D51)', async () => {
    const res = await patch(studentA, studentA._id, { cgpa: 8.9 });

    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({
      cgpa: 8.9,
      verified: false,
      verifiedBy: null,
      verifiedAt: null,
    });
    const stored = await storedA();
    expect(stored.cgpa).toBe(8.9);
    expect(stored.verified).toBe(false);
    expect(stored.verifiedBy).toBeUndefined();
    expect(stored.verifiedAt).toBeUndefined();

    const audits = await profileAudits(AUDIT_ACTIONS.PROFILE_UPDATED);
    expect(audits).toHaveLength(1);
    expect(String(audits[0].actorId)).toBe(String(studentA._id));
    expect(String(audits[0].entityId)).toBe(String(stored._id));
    expect(audits[0].before).toEqual({ cgpa: 8.25, verified: true });
    expect(audits[0].after).toEqual({ cgpa: 8.9, verified: false });
  });

  it('changing activeBacklogs resets verified and audits the change', async () => {
    const res = await patch(studentA, studentA._id, { activeBacklogs: 2 });

    expect(res.status).toBe(200);
    expect(res.body.data.profile.verified).toBe(false);
    const audits = await profileAudits(AUDIT_ACTIONS.PROFILE_UPDATED);
    expect(audits).toHaveLength(1);
    expect(audits[0].before).toEqual({ activeBacklogs: 0, verified: true });
    expect(audits[0].after).toEqual({ activeBacklogs: 2, verified: false });
  });

  it.each([
    ['batch', { batch: 2028 }],
    ['completedSemesters', { completedSemesters: 3 }],
    ['tenthPercent', { tenthPercent: 92 }],
    ['twelfthPercent', { twelfthPercent: 86.5 }],
    ['clearedBacklogs', { clearedBacklogs: 1 }],
    ['enrollmentNo', { enrollmentNo: 'it2023777' }],
  ])('changing %s also resets verified', async (field, body) => {
    const res = await patch(studentA, studentA._id, body);
    expect(res.status).toBe(200);
    expect((await storedA()).verified).toBe(false);
    expect(await profileAudits(AUDIT_ACTIONS.PROFILE_UPDATED)).toHaveLength(1);
  });

  it('changing skills, projects, links and name keeps verified and writes no PROFILE_UPDATED', async () => {
    const res = await patch(studentA, studentA._id, {
      name: 'Asha S Patil',
      skills: ['React', 'Node.js'],
      projects: [{ title: 'PCMS', link: 'https://github.com/asha/pcms' }],
      links: ['https://linkedin.com/in/asha'],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({
      name: 'Asha S Patil',
      skills: ['React', 'Node.js'],
      projects: [{ title: 'PCMS', link: 'https://github.com/asha/pcms' }],
      links: ['https://linkedin.com/in/asha'],
      verified: true,
      verifiedBy: String(verifier._id),
    });
    const stored = await storedA();
    expect(stored.verified).toBe(true);
    expect(String(stored.verifiedBy)).toBe(String(verifier._id));
    expect(stored.verifiedAt).toEqual(new Date('2026-11-01T05:00:00Z'));
    expect((await User.findById(studentA._id).lean()).name).toBe('Asha S Patil');
    expect(await profileAudits(AUDIT_ACTIONS.PROFILE_UPDATED)).toHaveLength(0);
  });

  it('sending the same cgpa changes nothing and keeps verified', async () => {
    const before = await storedA();
    const res = await patch(studentA, studentA._id, { cgpa: 8.25, enrollmentNo: 'it/2023_001' });

    expect(res.status).toBe(200);
    expect(res.body.data.profile.verified).toBe(true);
    const after = await storedA();
    expect(after.verified).toBe(true);
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(await profileAudits(AUDIT_ACTIONS.PROFILE_UPDATED)).toHaveLength(0);
  });

  it('changing the programme moves the profile and the user to its department and category', async () => {
    const res = await patch(studentA, studentA._id, { programmeId: String(otherDeptProgramme._id) });

    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({
      programme: { id: String(otherDeptProgramme._id), name: 'BTech Mech' },
      departmentId: String(otherDept._id),
      categoryId: String(tech._id),
      verified: false,
    });
    const stored = await storedA();
    expect(String(stored.departmentId)).toBe(String(otherDept._id));
    const user = await User.findById(studentA._id).lean();
    expect(String(user.departmentId)).toBe(String(otherDept._id));
    expect(String(user.categoryId)).toBe(String(tech._id));

    const [entry] = await profileAudits(AUDIT_ACTIONS.PROFILE_UPDATED);
    expect(Object.keys(entry.before).sort()).toEqual(['departmentId', 'programmeId', 'verified']);
    expect(String(entry.after.programmeId)).toBe(String(otherDeptProgramme._id));
  });

  it('rejects an inactive programme and completedSemesters above the duration (400)', async () => {
    mgmtProgramme.active = false;
    await mgmtProgramme.save();
    const inactive = await patch(studentA, studentA._id, { programmeId: String(mgmtProgramme._id) });
    expect(inactive.status).toBe(400);

    const tooMany = await patch(studentA, studentA._id, { completedSemesters: 5 });
    expect(tooMany.status).toBe(400);
    expect(detailPaths(tooMany)).toContain('body.completedSemesters');

    expect((await storedA()).verified).toBe(true);
  });

  it('rejects an enrollmentNo used by another student (409)', async () => {
    await createProfileFor(studentB, { enrollmentNo: 'IT2023002' });
    const res = await patch(studentA, studentA._id, { enrollmentNo: 'it2023002' });
    expect(res.status).toBe(409);
    expect((await storedA()).enrollmentNo).toBe('IT/2023_001');
  });

  it('rejects an unknown field (400)', async () => {
    for (const body of [{ verified: true }, { cgpa: 9, role: 'admin' }, { departmentId: String(otherDept._id) }]) {
      const res = await patch(studentA, studentA._id, body);
      expect(res.status).toBe(400);
    }
    const stored = await storedA();
    expect(stored.cgpa).toBe(8.25);
    expect(String(stored.departmentId)).toBe(String(dept._id));
  });

  it('rejects an empty body (400)', async () => {
    expect((await patch(studentA, studentA._id, {})).status).toBe(400);
  });

  it('rejects a javascript: link (400)', async () => {
    const res = await patch(studentA, studentA._id, { links: ['javascript:alert(1)'] });
    expect(res.status).toBe(400);
    expect(detailPaths(res)).toContain('body.links.0');
  });

  it("patching another student's id gives 403", async () => {
    await createProfileFor(studentB, { enrollmentNo: 'IT2023002' });
    const res = await patch(studentA, studentB._id, { cgpa: 5 });
    expect(res.status).toBe(403);
    expect((await StudentProfile.findOne({ userId: studentB._id }).lean()).cgpa).toBe(8.25);
  });

  it('a student with no profile gets 404', async () => {
    expect((await patch(studentB, studentB._id, { cgpa: 9 })).status).toBe(404);
  });
});
