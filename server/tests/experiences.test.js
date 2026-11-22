const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const StudentProfile = require('../src/models/StudentProfile');
const InterviewExperience = require('../src/models/InterviewExperience');
const AuditLog = require('../src/models/AuditLog');
const Session = require('../src/models/Session');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildStudentProfile,
  buildInterviewExperience,
  buildSession,
} = require('./helpers/builders');

const submit = (actor, body) =>
  request(app).post('/api/experiences').set(authHeader(actor)).send(body);
const browse = (actor, query = {}) =>
  request(app).get('/api/experiences').set(authHeader(actor)).query(query);
const mine = (actor) => request(app).get('/api/experiences/mine').set(authHeader(actor));
const moderationList = (actor, query = {}) =>
  request(app).get('/api/experiences/moderation').set(authHeader(actor)).query(query);
const moderate = (actor, id, body) =>
  request(app).patch(`/api/experiences/${id}/moderation`).set(authHeader(actor)).send(body);
const overview = (actor) => request(app).get('/api/analytics/overview').set(authHeader(actor));

const validBody = (overrides = {}) => ({
  company: 'Acme Corp',
  role: 'SDE',
  year: 2026,
  rounds: ['OA', 'Tech'],
  topics: ['DSA', 'OS'],
  tips: 'Prepare well',
  ...overrides,
});

let admin;
let training;
let poTech;
let poOther;
let coordinator;
let volunteer;
let deptA;
let deptB;
let tech;
let mgmt;
let progATech;
let progBTech;
let progAMgmt;
let enrollmentSeq;

const createStudent = async (prog, overrides = {}) => {
  enrollmentSeq += 1;
  const user = await createUser({
    role: 'student',
    name: overrides.name || `Student ${enrollmentSeq}`,
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
    email: overrides.email || `stu${enrollmentSeq}@college.edu`,
  });
  const profile = await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      enrollmentNo: overrides.enrollmentNo || `ENR${enrollmentSeq}`,
      batch: 2027,
      verified: true,
    })
  );
  return { user, profile };
};

const createExperience = (author, overrides = {}) =>
  InterviewExperience.create(
    buildInterviewExperience({
      authorId: author._id || author,
      company: 'Acme',
      role: 'Engineer',
      year: 2026,
      rounds: ['OA'],
      topics: ['DSA'],
      tips: 'Tips',
      anonymous: true,
      moderationStatus: 'Pending',
      ...overrides,
    })
  );

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    StudentProfile.init(),
    InterviewExperience.init(),
    AuditLog.init(),
    Session.init(),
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
  [progATech, progBTech, progAMgmt] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: tech._id, name: 'A Tech' })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: tech._id, name: 'B Tech' })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: mgmt._id, name: 'A Mgmt' })),
  ]);

  admin = await createUser({ role: 'admin', name: 'Admin' });
  training = await createUser({ role: 'training', name: 'Trainer' });
  poTech = await createUser({
    role: 'po',
    name: 'PO Tech',
    departmentId: deptA._id,
    categoryId: tech._id,
  });
  poOther = await createUser({
    role: 'po',
    name: 'PO Other',
    departmentId: deptB._id,
    categoryId: tech._id,
  });
  coordinator = await createUser({
    role: 'coordinator',
    name: 'Coord',
    departmentId: deptA._id,
    categoryId: tech._id,
  });
  volunteer = await createUser({
    role: 'volunteer',
    name: 'Vol',
    departmentId: deptA._id,
    categoryId: tech._id,
  });

  await Session.create(buildSession({ name: '2026-27', eligibleBatches: [2027], active: true }));
});

describe('roadmap Day 10: browse visibility after moderation', () => {
  it('hides Pending, shows Approved anonymously, and hides Rejected again', async () => {
    const { user: student } = await createStudent(progATech, { name: 'Author Name' });
    const pending = await createExperience(student, {
      company: 'HiddenCo',
      moderationStatus: 'Pending',
      anonymous: true,
    });

    const empty = await browse(student);
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual([]);
    expect(empty.headers['cache-control']).toBe('no-store');

    const approved = await createExperience(student, {
      company: 'VisibleCo',
      moderationStatus: 'Approved',
      anonymous: true,
    });
    const listed = await browse(student);
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0]).toMatchObject({
      id: String(approved._id),
      company: 'VisibleCo',
      authorName: null,
    });

    await InterviewExperience.findByIdAndUpdate(pending._id, { $set: { moderationStatus: 'Approved' } });
    const afterApprove = await browse(student);
    expect(afterApprove.body.data.map((row) => row.company).sort()).toEqual(['HiddenCo', 'VisibleCo']);

    await moderate(admin, pending._id, { action: 'reject', reason: 'Not useful enough' });
    const afterReject = await browse(student);
    expect(afterReject.body.data).toHaveLength(1);
    expect(afterReject.body.data[0].company).toBe('VisibleCo');
  });
});

describe('POST /api/experiences', () => {
  it('creates a Pending anonymous entry by default and keeps anonymous false', async () => {
    const { user: student } = await createStudent(progATech);
    const res = await submit(student, validBody());
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toMatchObject({
      company: 'Acme Corp',
      role: 'SDE',
      year: 2026,
      moderationStatus: 'Pending',
      anonymous: true,
    });
    expect(res.body.data.id).toBeTruthy();

    const named = await submit(student, validBody({ company: 'Named Co', anonymous: false }));
    expect(named.status).toBe(201);
    expect(named.body.data.anonymous).toBe(false);
  });

  it('rejects moderationStatus, moderatedBy, authorId and unknown fields with 400', async () => {
    const { user: student } = await createStudent(progATech);
    for (const body of [
      validBody({ moderationStatus: 'Approved' }),
      validBody({ moderatedBy: String(admin._id) }),
      validBody({ authorId: String(admin._id) }),
      validBody({ extra: 'nope' }),
    ]) {
      const res = await submit(student, body);
      expect(res.status).toBe(400);
    }
  });

  it('rejects year 1999 and next year plus 2', async () => {
    const { user: student } = await createStudent(progATech);
    const nextYear = new Date().getFullYear() + 1;
    expect((await submit(student, validBody({ year: 1999 }))).status).toBe(400);
    expect((await submit(student, validBody({ year: nextYear + 2 }))).status).toBe(400);
  });

  it('rejects over-limit company, rounds, topics and tips', async () => {
    const { user: student } = await createStudent(progATech);
    expect((await submit(student, validBody({ company: 'x'.repeat(101) }))).status).toBe(400);
    expect(
      (await submit(student, validBody({ rounds: Array.from({ length: 11 }, (_, i) => `R${i}`) }))).status
    ).toBe(400);
    expect(
      (await submit(student, validBody({ topics: Array.from({ length: 21 }, (_, i) => `T${i}`) }))).status
    ).toBe(400);
    expect((await submit(student, validBody({ tips: 't'.repeat(2001) }))).status).toBe(400);
  });

  it('rejects markup and cleans control characters and spaces', async () => {
    const { user: student } = await createStudent(progATech);
    const markup = await submit(student, validBody({ tips: 'C++ and <vector>' }));
    expect(markup.status).toBe(400);
    expect(JSON.stringify(markup.body)).toMatch(/Use plain text only/);

    const cleaned = await submit(
      student,
      validBody({
        company: '  Acme\u0000\t Corp  ',
        role: 'SDE\u0007',
        tips: 'line1\r\n\r\n\r\nline2',
      })
    );
    expect(cleaned.status).toBe(201);
    expect(cleaned.body.data.company).toBe('Acme Corp');
    expect(cleaned.body.data.role).toBe('SDE');
    expect(cleaned.body.data.tips).toBe('line1\n\nline2');
  });

  it('blocks a sixth Pending entry; Approved or Rejected do not count', async () => {
    const { user: student } = await createStudent(progATech);
    for (let i = 0; i < 5; i += 1) {
      expect((await submit(student, validBody({ company: `Pending ${i}` }))).status).toBe(201);
    }
    const sixth = await submit(student, validBody({ company: 'Too many' }));
    expect(sixth.status).toBe(409);
    expect(sixth.body.message).toBe('You already have 5 entries waiting for review');

    await InterviewExperience.updateMany(
      { authorId: student._id },
      { $set: { moderationStatus: 'Approved' } }
    );
    await createExperience(student, { moderationStatus: 'Rejected', company: 'Rejected one' });
    expect((await submit(student, validBody({ company: 'After clear' }))).status).toBe(201);
  });

  it('refuses staff, volunteer, training and a missing token', async () => {
    for (const actor of [admin, poTech, coordinator, volunteer, training]) {
      expect((await submit(actor, validBody())).status).toBe(403);
    }
    const noToken = await request(app).post('/api/experiences').send(validBody());
    expect(noToken.status).toBe(401);
  });
});

describe('GET /api/experiences and /mine', () => {
  it('lists only Approved from every department with filters, pagination and newest first', async () => {
    const { user: a } = await createStudent(progATech, { name: 'Named Author' });
    const { user: b } = await createStudent(progBTech, { name: 'Other Dept' });
    const older = await createExperience(a, {
      company: 'Zebra',
      year: 2025,
      moderationStatus: 'Approved',
      anonymous: false,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });
    await InterviewExperience.collection.updateOne(
      { _id: older._id },
      { $set: { createdAt: new Date('2026-01-01T00:00:00Z') } }
    );
    const newer = await createExperience(b, {
      company: 'ZipCo',
      year: 2026,
      moderationStatus: 'Approved',
      anonymous: true,
      createdAt: new Date('2026-06-01T00:00:00Z'),
    });
    await InterviewExperience.collection.updateOne(
      { _id: newer._id },
      { $set: { createdAt: new Date('2026-06-01T00:00:00Z') } }
    );
    await createExperience(a, { company: 'Pending', moderationStatus: 'Pending' });
    await createExperience(a, {
      company: 'Special.*Co',
      year: 2026,
      moderationStatus: 'Approved',
      anonymous: true,
    });

    const all = await browse(a);
    expect(all.status).toBe(200);
    expect(all.body.meta).toEqual({ page: 1, limit: 20, total: 3 });
    expect(all.body.data[0].company).toBe('Special.*Co');
    expect(all.body.data.map((row) => row.company)).toEqual(
      expect.arrayContaining(['Zebra', 'ZipCo', 'Special.*Co'])
    );

    const byCompany = await browse(a, { company: 'Zip' });
    expect(byCompany.body.data).toHaveLength(1);
    expect(byCompany.body.data[0].company).toBe('ZipCo');

    const literal = await browse(a, { company: '.*' });
    expect(literal.body.data).toHaveLength(0);

    const byYear = await browse(a, { year: 2025 });
    expect(byYear.body.data).toHaveLength(1);
    expect(byYear.body.data[0].company).toBe('Zebra');
    expect(byYear.body.data[0].authorName).toBe('Named Author');

    const page = await browse(a, { page: 1, limit: 1 });
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta).toEqual({ page: 1, limit: 1, total: 3 });

    const json = JSON.stringify(all.body);
    expect(json).not.toContain(String(a._id));
    expect(json).not.toContain(String(b._id));
    expect(json).not.toContain(a.email);
    expect(json).not.toContain(b.email);
    expect(json).not.toMatch(/ENR\d+/);
  });

  it('mine shows own entries of every status and nobody else; staff get 403 on browse and mine', async () => {
    const { user: student } = await createStudent(progATech);
    const { user: other } = await createStudent(progATech);
    await createExperience(student, { company: 'Mine Pending', moderationStatus: 'Pending' });
    await createExperience(student, { company: 'Mine Approved', moderationStatus: 'Approved' });
    await createExperience(other, { company: 'Other', moderationStatus: 'Approved' });

    const res = await mine(student);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((row) => row.company).sort()).toEqual(['Mine Approved', 'Mine Pending']);
    expect(res.body.data.every((row) => row.moderationStatus)).toBe(true);

    for (const actor of [admin, poTech, coordinator, volunteer, training]) {
      expect((await browse(actor)).status).toBe(403);
      expect((await mine(actor)).status).toBe(403);
    }
  });
});

describe('PATCH /api/experiences/:id/moderation', () => {
  it('admin and training moderate any entry; PO only their scope', async () => {
    const { user: inScope } = await createStudent(progATech, { name: 'In Scope' });
    const { user: outScope } = await createStudent(progBTech, { name: 'Out Scope' });
    const entry = await createExperience(inScope, { anonymous: false });
    const foreign = await createExperience(outScope, { anonymous: false });

    const approved = await moderate(admin, entry._id, { action: 'approve' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.moderationStatus).toBe('Approved');
    expect(approved.body.data.moderatedByName).toBe('Admin');

    const rejected = await moderate(training, entry._id, {
      action: 'reject',
      reason: 'Needs more detail here',
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.moderationStatus).toBe('Rejected');

    await InterviewExperience.findByIdAndUpdate(entry._id, {
      $set: { moderationStatus: 'Approved', anonymous: false },
    });
    const anon = await moderate(admin, entry._id, { action: 'anonymize' });
    expect(anon.status).toBe(200);
    expect(anon.body.data.anonymous).toBe(true);

    const poOk = await moderate(poTech, foreign._id, { action: 'approve' });
    expect(poOk.status).toBe(403);

    const missing = await moderate(poTech, oid(), { action: 'approve' });
    expect(missing.status).toBe(403);
    expect(missing.body.message).toBe(poOk.body.message);

    const adminMissing = await moderate(admin, oid(), { action: 'approve' });
    expect(adminMissing.status).toBe(404);

    const otherPo = await moderate(poOther, entry._id, { action: 'approve' });
    expect(otherPo.status).toBe(403);
  });

  it('validates reject reason and transition conflicts', async () => {
    const { user: student } = await createStudent(progATech);
    const entry = await createExperience(student, { moderationStatus: 'Pending', anonymous: false });

    expect((await moderate(admin, entry._id, { action: 'reject' })).status).toBe(400);
    expect((await moderate(admin, entry._id, { action: 'reject', reason: 'abcd' })).status).toBe(400);

    await moderate(admin, entry._id, { action: 'approve' });
    expect((await moderate(admin, entry._id, { action: 'approve' })).status).toBe(409);

    await moderate(admin, entry._id, { action: 'reject', reason: 'Not suitable content' });
    expect(
      (await moderate(admin, entry._id, { action: 'reject', reason: 'Still not suitable' })).status
    ).toBe(409);

    expect((await moderate(admin, entry._id, { action: 'approve' })).status).toBe(200);
    expect((await moderate(admin, entry._id, { action: 'reject', reason: 'Flip back again' })).status).toBe(
      200
    );

    await InterviewExperience.findByIdAndUpdate(entry._id, { $set: { anonymous: true } });
    expect((await moderate(admin, entry._id, { action: 'anonymize' })).status).toBe(409);
    expect((await InterviewExperience.findById(entry._id).lean()).anonymous).toBe(true);
  });

  it('never sets anonymous back to false; concurrent actions give one 200 and one 409', async () => {
    const { user: student } = await createStudent(progATech);
    const entry = await createExperience(student, { moderationStatus: 'Pending', anonymous: true });

    await moderate(admin, entry._id, { action: 'approve' });
    const stored = await InterviewExperience.findById(entry._id).lean();
    expect(stored.anonymous).toBe(true);
    expect(stored.moderationStatus).toBe('Approved');

    const pending = await createExperience(student, {
      company: 'Race',
      moderationStatus: 'Pending',
      anonymous: false,
    });
    const [a, b] = await Promise.all([
      moderate(admin, pending._id, { action: 'approve' }),
      moderate(training, pending._id, { action: 'reject', reason: 'Concurrent reject reason' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });

  it('writes EXPERIENCE_MODERATED audit with actor, before, after and reason; sets moderatedBy', async () => {
    const { user: student } = await createStudent(progATech);
    const entry = await createExperience(student, { moderationStatus: 'Pending', anonymous: false });

    const res = await moderate(admin, entry._id, {
      action: 'reject',
      reason: 'Missing company detail',
    });
    expect(res.status).toBe(200);

    const [log] = await AuditLog.find({
      action: AUDIT_ACTIONS.EXPERIENCE_MODERATED,
      entityId: entry._id,
    }).lean();
    expect(log).toMatchObject({
      entityType: 'InterviewExperience',
      reason: 'Missing company detail',
      before: { moderationStatus: 'Pending', anonymous: false },
      after: { moderationStatus: 'Rejected', anonymous: false },
    });
    expect(String(log.actorId)).toBe(String(admin._id));
    expect(String((await InterviewExperience.findById(entry._id).lean()).moderatedBy)).toBe(
      String(admin._id)
    );
  });

  it('refuses students, coordinators and volunteers', async () => {
    const { user: student } = await createStudent(progATech);
    const entry = await createExperience(student);
    for (const actor of [student, coordinator, volunteer]) {
      expect((await moderate(actor, entry._id, { action: 'approve' })).status).toBe(403);
    }
  });
});

describe('GET /api/experiences/moderation', () => {
  it('defaults to Pending oldest-first; filters status; scopes PO; hides email and enrollment', async () => {
    const { user: a } = await createStudent(progATech, {
      name: 'Author A',
      enrollmentNo: 'ENRA1',
      email: 'authora@college.edu',
    });
    const { user: b } = await createStudent(progBTech, {
      name: 'Author B',
      enrollmentNo: 'ENRB1',
      email: 'authorb@college.edu',
    });

    const first = await createExperience(a, { company: 'First', moderationStatus: 'Pending' });
    const second = await createExperience(a, { company: 'Second', moderationStatus: 'Pending' });
    await InterviewExperience.collection.updateOne(
      { _id: first._id },
      { $set: { createdAt: new Date('2026-01-01T00:00:00Z') } }
    );
    await InterviewExperience.collection.updateOne(
      { _id: second._id },
      { $set: { createdAt: new Date('2026-02-01T00:00:00Z') } }
    );
    await createExperience(b, { company: 'OtherDept', moderationStatus: 'Pending' });
    await createExperience(a, { company: 'Done', moderationStatus: 'Approved' });

    const pending = await moderationList(admin);
    expect(pending.status).toBe(200);
    expect(pending.body.data.map((row) => row.company)).toEqual(['First', 'Second', 'OtherDept']);
    expect(pending.body.data[0].authorName).toBe('Author A');

    const approved = await moderationList(admin, { status: 'Approved' });
    expect(approved.body.data).toHaveLength(1);
    expect(approved.body.data[0].company).toBe('Done');

    const poList = await moderationList(poTech);
    expect(poList.body.data.map((row) => row.company)).toEqual(['First', 'Second']);

    const trainingList = await moderationList(training);
    expect(trainingList.body.data).toHaveLength(3);

    const json = JSON.stringify(pending.body);
    expect(json).not.toContain('authora@college.edu');
    expect(json).not.toContain('authorb@college.edu');
    expect(json).not.toContain('ENRA1');
    expect(json).not.toContain('ENRB1');
  });

  it('User.find count does not grow with page size', async () => {
    const students = [];
    for (let i = 0; i < 12; i += 1) {
      students.push(await createStudent(progATech));
    }
    await InterviewExperience.insertMany(
      students.map(({ user }, i) =>
        buildInterviewExperience({
          authorId: user._id,
          company: `Co ${i}`,
          role: 'Role',
          year: 2026,
          moderationStatus: 'Pending',
          anonymous: false,
        })
      )
    );

    const countFinds = async (limit) => {
      const spy = jest.spyOn(User, 'find');
      try {
        const res = await moderationList(admin, { limit });
        expect(res.status).toBe(200);
        expect(res.body.data.length).toBe(limit);
        return spy.mock.calls.length;
      } finally {
        spy.mockRestore();
      }
    };

    const forTwelve = await countFinds(12);
    const forTwo = await countFinds(2);
    expect(forTwelve).toBe(forTwo);
    expect(forTwelve).toBeLessThanOrEqual(2);
  });
});

describe('EXP-4: experiences do not affect analytics', () => {
  it('overview JSON is unchanged when approved experiences exist', async () => {
    const before = await overview(admin);
    expect(before.status).toBe(200);
    const snapshot = JSON.stringify(before.body);

    const { user: student } = await createStudent(progATech, { name: 'Exp Author' });
    await createExperience(student, {
      company: 'AnalyticsShouldIgnore',
      moderationStatus: 'Approved',
      anonymous: false,
      tips: 'Should not appear in analytics',
    });
    await createExperience(student, {
      company: 'AnotherExp',
      moderationStatus: 'Approved',
      anonymous: true,
    });

    const after = await overview(admin);
    expect(after.status).toBe(200);
    expect(JSON.stringify(after.body)).toBe(snapshot);
    expect(JSON.stringify(after.body)).not.toContain('AnalyticsShouldIgnore');
  });
});
