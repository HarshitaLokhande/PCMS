// pdf-parse v2 (pdfjs) fails inside Jest's VM without --experimental-vm-modules
// ("Setting up fake worker failed"). Mock it here for the API tests; a separate
// resumeParser test still exercises the real library on a generated PDF via child_process.
jest.mock('pdf-parse', () => {
  class PDFParse {
    constructor({ data }) {
      this.data = data;
    }

    async getText() {
      const raw = Buffer.isBuffer(this.data) ? this.data.toString('latin1') : String(this.data ?? '');
      if (!raw.startsWith('%PDF-')) {
        throw new Error('Invalid PDF structure.');
      }
      const match = /\(([^\\]*(?:\\.[^\\]*)*)\)\s*Tj/.exec(raw);
      const extracted = match ? match[1].replace(/\\([\\()])/g, '$1') : '';
      const text = extracted ? `${extracted}\n\n-- 1 of 1 --\n` : `-- 1 of 1 --\n`;
      return { text, pages: [{ num: 1, text: extracted }], total: 1 };
    }

    async destroy() {}
  }

  return { PDFParse };
});

const fs = require('fs');
const os = require('os');
const path = require('path');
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
const {
  resetLoginLimiterForTests,
  resetResumeUploadLimiterForTests,
} = require('../src/middleware/rateLimiters');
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
} = require('./helpers/builders');
const { buildTextPdf, buildEmptyPagePdf } = require('./helpers/pdf');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const STAFF_ROLES = ['admin', 'po', 'coordinator', 'volunteer', 'training'];
const OVERSIZE = Buffer.alloc(2 * 1024 * 1024 + 1, 0x25);

const upload = (actor, buffer, filename = 'resume.pdf', mimetype = 'application/pdf') => {
  const req = request(app).post('/api/resume').set(authHeader(actor));
  if (buffer !== undefined) {
    return req.attach('file', buffer, { filename, contentType: mimetype });
  }
  return req;
};

const getResume = (actor) => request(app).get('/api/resume').set(authHeader(actor));
const putSkills = (actor, body) =>
  request(app).put('/api/resume/skills').set(authHeader(actor)).send(body);
const deleteResume = (actor) => request(app).delete('/api/resume').set(authHeader(actor));
const matchDrive = (actor, driveId) =>
  request(app).get('/api/resume/match').query({ driveId: String(driveId) }).set(authHeader(actor));
const preview = (actor, id) =>
  request(app).get(`/api/drives/${id}/eligibility`).set(authHeader(actor));
const applyTo = (actor, id) => request(app).post(`/api/drives/${id}/apply`).set(authHeader(actor));

let admin;
let programme;
let otherProgramme;
let otherDeptProgramme;
let session;
let company;
let student;
let enrollmentSeq;

const currentDates = () => {
  const now = Date.now();
  return {
    registrationOpensAt: new Date(now - HOUR),
    registrationClosesAt: new Date(now + 2 * DAY),
    driveDate: new Date(now + 5 * DAY),
  };
};

const storedTarget = (prog, overrides = {}) => ({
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

const createStudent = async (prog = programme, profileOverrides = {}) => {
  enrollmentSeq += 1;
  const user = await createUser({
    role: 'student',
    departmentId: prog.departmentId,
    categoryId: prog.categoryId,
    email: `resume.stu${enrollmentSeq}@college.edu`,
  });
  const profile = await StudentProfile.create(
    buildStudentProfile({
      userId: user._id,
      programmeId: prog._id,
      departmentId: prog.departmentId,
      categoryId: prog.categoryId,
      enrollmentNo: `RSM${enrollmentSeq}`,
      batch: 2027,
      completedSemesters: 2,
      cgpa: 8.2,
      tenthPercent: 90,
      twelfthPercent: 85,
      skills: [],
      verified: true,
      declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      ...profileOverrides,
    })
  );
  return { user, profile };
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
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  resetResumeUploadLimiterForTests();
  _resetPolicyCacheForTests();
  await seedDefaultPolicy();
  enrollmentSeq = 0;

  const [deptA, deptB] = await Promise.all([
    Department.create(buildDepartment({ name: 'Resume Dept A' })),
    Department.create(buildDepartment({ name: 'Resume Dept B' })),
  ]);
  const category = await Category.create(buildCategory());
  [programme, otherProgramme, otherDeptProgramme] = await Promise.all([
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: category._id })),
    Programme.create(buildProgramme({ departmentId: deptA._id, categoryId: category._id })),
    Programme.create(buildProgramme({ departmentId: deptB._id, categoryId: category._id })),
  ]);
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'ResumeCo' }));
  admin = await createUser({ role: 'admin' });
  ({ user: student } = await createStudent());
});

describe('POST /api/resume upload (RES-1, D253, roadmap Day 10)', () => {
  it('rejects .exe, .png, renamed text, empty file and missing file with 400 and changes nothing', async () => {
    const before = await StudentProfile.findOne({ userId: student._id }).lean();

    const cases = [
      await upload(student, Buffer.from('MZ'), 'virus.exe', 'application/octet-stream'),
      await upload(student, Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'pic.png', 'image/png'),
      await upload(student, Buffer.from('not a pdf at all'), 'fake.pdf', 'application/pdf'),
      await upload(student, Buffer.alloc(0), 'empty.pdf', 'application/pdf'),
      await upload(student),
    ];

    for (const res of cases) {
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(res.body)).not.toMatch(/JavaScript|React|parsed text/i);
    }

    const after = await StudentProfile.findOne({ userId: student._id }).lean();
    expect(after.resume?.text).toEqual(before.resume?.text);
    expect(after.resume?.parsedAt).toEqual(before.resume?.parsedAt);
    expect(after.verified).toBe(true);
  });

  it('rejects a PDF over 2 MB with 413', async () => {
    const res = await upload(student, OVERSIZE, 'big.pdf', 'application/pdf');
    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'The file is too large',
      details: null,
    });
  });

  it('parses a valid PDF in memory, returns suggestedSkills without text, and leaves verified unchanged', async () => {
    const pdf = buildTextPdf('Skills: JavaScript and React');
    const writeFileSync = jest.spyOn(fs, 'writeFileSync');
    const writeFile = jest.spyOn(fs, 'writeFile');
    const createWriteStream = jest.spyOn(fs, 'createWriteStream');
    const tmpBefore = new Set(fs.readdirSync(os.tmpdir()));

    const res = await upload(student, pdf, 'resume.pdf', 'application/pdf');

    expect(res.status).toBe(200);
    expect(res.body.data.suggestedSkills).toEqual(expect.arrayContaining(['JavaScript', 'React']));
    expect(res.body.data).toEqual(
      expect.objectContaining({
        parsedAt: expect.any(String),
        textLength: expect.any(Number),
        suggestedSkills: expect.any(Array),
      })
    );
    expect(res.body.data.text).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/Skills: JavaScript and React/);
    expect(res.body.data.textLength).toBeGreaterThan(0);

    const profile = await StudentProfile.findOne({ userId: student._id });
    expect(profile.resume.text).toMatch(/JavaScript/);
    expect(profile.resume.parsedAt).toBeInstanceOf(Date);
    expect(profile.verified).toBe(true);

    expect(writeFileSync).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
    expect(createWriteStream).not.toHaveBeenCalled();
    const tmpAfter = fs.readdirSync(os.tmpdir());
    const newTmp = tmpAfter.filter((name) => !tmpBefore.has(name));
    expect(newTmp.filter((name) => /\.pdf$/i.test(name) || /resume/i.test(name))).toEqual([]);

    writeFileSync.mockRestore();
    writeFile.mockRestore();
    createWriteStream.mockRestore();
  });

  it('returns 400 No readable text found for an empty-page PDF', async () => {
    const res = await upload(student, buildEmptyPagePdf(), 'blank.pdf', 'application/pdf');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('No readable text found. Upload a PDF that is not a scan');
    const profile = await StudentProfile.findOne({ userId: student._id }).lean();
    expect(profile.resume?.text).toBeFalsy();
  });

  it('rate-limits the 11th upload in an hour and does not affect another student', async () => {
    const pdf = buildTextPdf('JavaScript');
    for (let i = 0; i < 10; i += 1) {
      const res = await upload(student, pdf);
      expect([200, 400]).toContain(res.status);
      expect(res.status).not.toBe(429);
    }

    const blocked = await upload(student, pdf);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');

    const { user: other } = await createStudent();
    const otherRes = await upload(other, pdf);
    expect(otherRes.status).toBe(200);
  });

  it('returns 404 when the student has no profile', async () => {
    const bare = await createUser({ role: 'student', email: 'noprofile@college.edu' });
    const res = await upload(bare, buildTextPdf('JavaScript'));
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Create your profile first');
  });
});

describe('GET/PUT/DELETE resume skills (RES-2, D254)', () => {
  it('confirm replaces skills, canonicalizes synonyms, drops case-insensitive duplicates and refuses markup', async () => {
    const res = await putSkills(student, {
      skills: ['js', 'JavaScript', 'React', 'JS', 'CustomSkill'],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.skills).toEqual(['JavaScript', 'React', 'CustomSkill']);

    const profile = await StudentProfile.findOne({ userId: student._id });
    expect(profile.skills).toEqual(['JavaScript', 'React', 'CustomSkill']);
    expect(profile.verified).toBe(true);

    const markup = await putSkills(student, { skills: ['<script>'] });
    expect(markup.status).toBe(400);
    expect(markup.body.message).toMatch(/plain text/i);
  });

  it('rejects 51 items, a 51-character item and an unknown field', async () => {
    const tooMany = await putSkills(student, { skills: Array.from({ length: 51 }, (_, i) => `s${i}`) });
    expect(tooMany.status).toBe(400);

    const tooLong = await putSkills(student, { skills: ['a'.repeat(51)] });
    expect(tooLong.status).toBe(400);

    const unknown = await putSkills(student, { skills: ['Java'], verified: true });
    expect(unknown.status).toBe(400);
  });

  it('GET shows skills and resume meta but never text; DELETE clears the resume', async () => {
    await upload(student, buildTextPdf('JavaScript and React'));
    await putSkills(student, { skills: ['JavaScript'] });

    const got = await getResume(student);
    expect(got.status).toBe(200);
    expect(got.body.data.skills).toEqual(['JavaScript']);
    expect(got.body.data.resume).toEqual({
      parsedAt: expect.any(String),
      textLength: expect.any(Number),
    });
    expect(got.body.data.resume.text).toBeUndefined();
    expect(JSON.stringify(got.body)).not.toMatch(/Skills: JavaScript/);

    const deleted = await deleteResume(student);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data).toEqual({ deleted: true });

    const after = await getResume(student);
    expect(after.status).toBe(200);
    expect(after.body.data.resume).toBeNull();
    expect(after.body.data.skills).toEqual(['JavaScript']);

    const profile = await StudentProfile.findOne({ userId: student._id }).lean();
    expect(profile.resume?.text).toBeFalsy();
    expect(profile.resume?.parsedAt).toBeFalsy();
  });

  it('returns 404 with no profile on GET, PUT skills and DELETE', async () => {
    const bare = await createUser({ role: 'student', email: 'noprofile2@college.edu' });
    expect((await getResume(bare)).status).toBe(404);
    expect((await putSkills(bare, { skills: ['Java'] })).status).toBe(404);
    expect((await deleteResume(bare)).status).toBe(404);
  });
});

describe('GET /api/resume/match (RES-3, D255)', () => {
  it('matches synonyms, rounds percent, and leaves null when the drive lists no required skills', async () => {
    // Store the synonym as-is (as a profile update might) so match compares via canonicalKey.
    await StudentProfile.updateOne({ userId: student._id }, { $set: { skills: ['js'] } });
    const drive = await createDrive({
      requiredSkills: ['JavaScript', 'Python', 'Docker'],
    });

    const res = await matchDrive(student, drive._id);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      driveId: String(drive._id),
      required: ['JavaScript', 'Python', 'Docker'],
      matched: ['JavaScript'],
      missing: ['Python', 'Docker'],
      matchPercent: 33.3,
    });

    const none = await createDrive({ requiredSkills: [] });
    const empty = await matchDrive(student, none._id);
    expect(empty.status).toBe(200);
    expect(empty.body.data).toEqual({
      driveId: String(none._id),
      required: [],
      matched: [],
      missing: [],
      matchPercent: null,
    });

    const profile = await StudentProfile.findOne({ userId: student._id }).lean();
    expect(profile.skills).toEqual(['js']);
  });

  it('gives the same 404 for Draft, hidden and missing drives and does not store the match', async () => {
    const draft = await createDrive({ status: 'Draft', publishedAt: null });
    const hidden = await createDrive({
      targets: [storedTarget(otherDeptProgramme)],
    });
    const missingId = oid();

    for (const id of [draft._id, hidden._id, missingId]) {
      const res = await matchDrive(student, id);
      expect(res.status).toBe(404);
      expect(res.body.message).toBe('Drive not found');
    }

    const before = await StudentProfile.findOne({ userId: student._id }).lean();
    const open = await createDrive({ requiredSkills: ['Java'] });
    await matchDrive(student, open._id);
    const after = await StudentProfile.findOne({ userId: student._id }).lean();
    expect(after).toEqual(before);
    expect(await Application.countDocuments({})).toBe(0);
  });
});

describe('RES-4: match never affects eligibility', () => {
  it('eligibility preview and apply are identical with empty skills and with matching requiredSkills', async () => {
    const drive = await createDrive({
      requiredSkills: ['JavaScript', 'React'],
    });

    await putSkills(student, { skills: [] });
    const previewEmpty = await preview(student, drive._id);
    expect(previewEmpty.status).toBe(200);
    const applyEmpty = await applyTo(student, drive._id);
    expect(applyEmpty.status).toBe(201);
    expect(applyEmpty.body.data.application.eligibilityResult.status).toBe(previewEmpty.body.data.status);
    expect(applyEmpty.body.data.application.eligibilityResult.reasons).toEqual(previewEmpty.body.data.reasons);

    await Application.deleteMany({});
    await putSkills(student, { skills: ['JavaScript', 'React'] });
    const previewFull = await preview(student, drive._id);
    expect(previewFull.status).toBe(200);
    expect(previewFull.body.data.status).toBe(previewEmpty.body.data.status);
    expect(previewFull.body.data.reasons).toEqual(previewEmpty.body.data.reasons);

    const applyFull = await applyTo(student, drive._id);
    expect(applyFull.status).toBe(201);
    expect(applyFull.body.data.application.eligibilityResult.status).toBe(previewEmpty.body.data.status);
    expect(applyFull.body.data.application.eligibilityResult.reasons).toEqual(previewEmpty.body.data.reasons);
  });

  it('rulesEngine source does not import the resume service or the dictionary', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '../src/services/rulesEngine.js'),
      'utf8'
    );
    expect(source).not.toMatch(/resumeService|skillsDictionary/);
    expect(source).not.toMatch(/require\(['"].*resume/);
  });
});

describe('resume access control', () => {
  it('staff roles get 403 and a missing token gets 401 on every route', async () => {
    const drive = await createDrive({ requiredSkills: ['Java'] });
    const pdf = buildTextPdf('JavaScript');

    for (const role of STAFF_ROLES) {
      const staff = await createUser({ role, email: `${role}.resume@college.edu` });
      expect((await upload(staff, pdf)).status).toBe(403);
      expect((await getResume(staff)).status).toBe(403);
      expect((await putSkills(staff, { skills: ['Java'] })).status).toBe(403);
      expect((await deleteResume(staff)).status).toBe(403);
      expect((await matchDrive(staff, drive._id)).status).toBe(403);
    }

    expect((await request(app).post('/api/resume').attach('file', pdf, 'r.pdf')).status).toBe(401);
    expect((await request(app).get('/api/resume')).status).toBe(401);
    expect((await request(app).put('/api/resume/skills').send({ skills: [] })).status).toBe(401);
    expect((await request(app).delete('/api/resume')).status).toBe(401);
    expect((await request(app).get('/api/resume/match').query({ driveId: drive._id })).status).toBe(401);
  });

  it('never accepts or returns another student id', async () => {
    const { user: other } = await createStudent();
    await upload(student, buildTextPdf('JavaScript'));
    await putSkills(student, { skills: ['JavaScript'] });

    const got = await getResume(student);
    expect(JSON.stringify(got.body)).not.toMatch(new RegExp(String(other._id), 'i'));

    const withForeign = await request(app)
      .put('/api/resume/skills')
      .set(authHeader(student))
      .send({ skills: ['Java'], studentId: String(other._id), userId: String(other._id) });
    expect(withForeign.status).toBe(400);

    const profileOther = await StudentProfile.findOne({ userId: other._id }).lean();
    expect(profileOther.skills).toEqual([]);
    expect(profileOther.resume?.text).toBeFalsy();
  });
});
