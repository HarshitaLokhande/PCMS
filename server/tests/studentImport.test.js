const request = require('supertest');
const bcrypt = require('bcryptjs');
const multer = require('multer');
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
const { createUser, authHeader, PASSWORD } = require('./helpers/auth');
const { makeTestApp } = require('./helpers/testApp');
const {
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildStudentProfile,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const COLUMNS = [
  'name',
  'email',
  'enrollmentNo',
  'department',
  'programme',
  'batch',
  'completedSemesters',
  'cgpa',
  'tenthPercent',
  'twelfthPercent',
  'activeBacklogs',
  'clearedBacklogs',
];
const HEADER = COLUMNS.join(',');
const IT = 'Information Technology';

// One CSV row; n keeps name, email and enrollmentNo unique.
const row = (n, overrides = {}) => {
  const values = {
    name: `Student ${n}`,
    email: `s${n}@college.edu`,
    enrollmentNo: `IT${String(n).padStart(3, '0')}`,
    department: IT,
    programme: 'MTech IT',
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.25,
    tenthPercent: 91.5,
    twelfthPercent: 85,
    activeBacklogs: 0,
    clearedBacklogs: 1,
    ...overrides,
  };
  return COLUMNS.map((column) => values[column]).join(',');
};
const csv = (...rows) => [HEADER, ...rows].join('\n');

const upload = (actor, content, filename = 'students.csv', options = {}) => {
  const req = request(app).post('/api/students/import');
  if (actor) req.set(authHeader(actor));
  return req.attach('file', Buffer.isBuffer(content) ? content : Buffer.from(content), { filename, ...options });
};

const errorsOf = (res) => res.body.data.errors.map(({ line, field }) => ({ line, field }));
const profileOf = (email) =>
  User.findOne({ email }).then((user) => (user ? StudentProfile.findOne({ userId: user._id }).lean() : null));
const assign = (user, overrides) =>
  CoordinatorAssignment.create(buildCoordinatorAssignment({ userId: user._id, ...overrides }));

let dept;
let otherDept;
let tech;
let mgmt;
let programme;
let mgmtProgramme;
let otherDeptProgramme;
let admin;
let po;
let coordinator;

beforeAll(async () => {
  await Promise.all([
    User.init(),
    Department.init(),
    Category.init(),
    Programme.init(),
    StudentProfile.init(),
    CoordinatorAssignment.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  dept = await Department.create(buildDepartment({ name: IT }));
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
  admin = await createUser({ role: 'admin' });
  po = await createUser({ role: 'po', departmentId: dept._id, categoryId: tech._id });
  coordinator = await createUser({ role: 'coordinator' });
});

describe('POST /api/students/import: valid files', () => {
  it('creates users and unverified profiles, returns one temporary password each, and one logs in', async () => {
    const res = await upload(po, csv(row(1), row(2), row(3)));

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ totalRows: 3, created: 3, profilesAdded: 0, skipped: 0, failed: 0 });
    expect(res.body.data.errors).toEqual([]);
    expect(res.body.data.imported.map(({ line, email, accountCreated }) => ({ line, email, accountCreated }))).toEqual([
      { line: 2, email: 's1@college.edu', accountCreated: true },
      { line: 3, email: 's2@college.edu', accountCreated: true },
      { line: 4, email: 's3@college.edu', accountCreated: true },
    ]);
    const passwords = res.body.data.imported.map((entry) => entry.temporaryPassword);
    expect(new Set(passwords).size).toBe(3);
    passwords.forEach((password) => expect(typeof password).toBe('string'));

    const users = await User.find({ email: /^s\d@college\.edu$/ }).lean();
    expect(users).toHaveLength(3);
    for (const user of users) {
      expect(user.role).toBe('student');
      expect(user.active).toBe(true);
      expect(String(user.departmentId)).toBe(String(dept._id));
      expect(String(user.categoryId)).toBe(String(tech._id));
    }
    const profiles = await StudentProfile.find({}).lean();
    expect(profiles).toHaveLength(3);
    for (const profile of profiles) {
      expect(profile.verified).toBe(false);
      expect(String(profile.programmeId)).toBe(String(programme._id));
      expect(String(profile.departmentId)).toBe(String(dept._id));
    }
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.USER_CREATED })).toBe(3);
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.PROFILE_CREATED })).toBe(3);

    const login = await request(app).post('/api/auth/login').send({ email: 's2@college.edu', password: passwords[1] });
    expect(login.status).toBe(200);
  });

  it('defaults blank activeBacklogs and clearedBacklogs to 0', async () => {
    const res = await upload(admin, csv(row(1, { activeBacklogs: '', clearedBacklogs: '' })));

    expect(res.status).toBe(200);
    const profile = await profileOf('s1@college.edu');
    expect(profile.activeBacklogs).toBe(0);
    expect(profile.clearedBacklogs).toBe(0);
  });

  it('matches header names in any letter case and with spaces, and ignores extra columns', async () => {
    const header = `${COLUMNS.map((column) => ` ${column.toUpperCase()} `).join(',')},notes`;
    const res = await upload(admin, `${header}\n${row(1)},anything`);

    expect(res.status).toBe(200);
    expect(res.body.data.summary.created).toBe(1);
  });

  it('handles a BOM and Windows line endings', async () => {
    const content = `\uFEFF${[HEADER, row(1), row(2, { cgpa: 11 })].join('\r\n')}\r\n`;
    const res = await upload(admin, content);

    expect(res.status).toBe(207);
    expect(res.body.data.imported.map((entry) => entry.line)).toEqual([2]);
    expect(errorsOf(res)).toEqual([{ line: 3, field: 'cgpa' }]);
  });

  it('lets an admin import into any department', async () => {
    const res = await upload(
      admin,
      csv(row(1), row(2, { department: 'Mechanical', programme: 'BTech Mech', completedSemesters: 6 }))
    );

    expect(res.status).toBe(200);
    expect(String((await profileOf('s2@college.edu')).programmeId)).toBe(String(otherDeptProgramme._id));
  });
});

describe('POST /api/students/import: row errors', () => {
  it('imports the good row and reports a bad email and a CGPA of 11 with exact line numbers (207)', async () => {
    const res = await upload(po, csv(row(1, { email: 'not-an-email' }), row(2, { cgpa: 11 }), row(3)));

    expect(res.status).toBe(207);
    expect(res.body.data.summary).toEqual({ totalRows: 3, created: 1, profilesAdded: 0, skipped: 0, failed: 2 });
    expect(errorsOf(res)).toEqual([
      { line: 2, field: 'email' },
      { line: 3, field: 'cgpa' },
    ]);
    expect(res.body.data.imported).toEqual([
      expect.objectContaining({ line: 4, email: 's3@college.edu', accountCreated: true }),
    ]);
    expect(await profileOf('s3@college.edu')).not.toBeNull();
    expect(await User.exists({ email: 's2@college.edu' })).toBeNull();
  });

  it('keeps line numbers right when a quoted field contains a comma', async () => {
    const res = await upload(admin, csv(row(1, { name: '"Patil, Asha"' }), row(2, { tenthPercent: 101 })));

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([{ line: 3, field: 'tenthPercent' }]);
    expect((await User.findOne({ email: 's1@college.edu' }).lean()).name).toBe('Patil, Asha');
  });

  it('reports the first line of a quoted field that spans lines, and the lines after it', async () => {
    const content = [HEADER, row(1, { name: '"Asha\r\nPatil"', cgpa: 11 }), row(2, { email: 'bad' })].join('\r\n');
    const res = await upload(admin, content);

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([
      { line: 2, field: 'cgpa' },
      { line: 4, field: 'email' },
    ]);
  });

  it('stores a lower-case enrollmentNo in upper case and treats another case of it as a duplicate', async () => {
    const res = await upload(admin, csv(row(1, { enrollmentNo: 'it2026/01' }), row(2, { enrollmentNo: 'IT2026/01' })));

    expect(res.status).toBe(207);
    expect((await profileOf('s1@college.edu')).enrollmentNo).toBe('IT2026/01');
    expect(res.body.data.errors).toEqual([
      { line: 3, field: 'enrollmentNo', message: 'Duplicate enrollmentNo, first used on line 2' },
    ]);
    expect(await User.exists({ email: 's2@college.edu' })).toBeNull();
  });

  it('reports duplicate emails and enrollment numbers inside the file, naming the first line', async () => {
    const res = await upload(
      admin,
      csv(row(1), row(2), row(3, { email: 'S1@College.edu' }), row(4, { enrollmentNo: 'IT002' }))
    );

    expect(res.status).toBe(207);
    expect(res.body.data.errors).toEqual([
      { line: 4, field: 'email', message: 'Duplicate email, first used on line 2' },
      { line: 5, field: 'enrollmentNo', message: 'Duplicate enrollmentNo, first used on line 3' },
    ]);
    expect(res.body.data.summary.created).toBe(2);
  });

  it('gives a row error for an unknown department or programme', async () => {
    const res = await upload(
      admin,
      csv(row(1, { department: 'Astrology' }), row(2, { programme: 'BTech Mech' }), row(3))
    );

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([
      { line: 2, field: 'department' },
      { line: 3, field: 'programme' },
    ]);
    expect(res.body.data.summary.created).toBe(1);
  });

  it('matches department and programme names in any letter case after trimming, with regex characters taken literally', async () => {
    const special = await Programme.create(
      buildProgramme({ name: 'M.Tech IT (2-Year)', departmentId: dept._id, categoryId: tech._id, durationSemesters: 4 })
    );
    const res = await upload(
      admin,
      csv(
        row(1, { department: 'information technology', programme: 'm.tech it (2-year)' }),
        row(2, { department: '  INFORMATION TECHNOLOGY  ', programme: ' mtech it ' }),
        row(3, { department: 'information technology', programme: 'mxtech it (2-year)' }),
        row(4, { department: 'Information.Technology' })
      )
    );

    expect(res.status).toBe(207);
    expect(res.body.data.imported.map((entry) => entry.email)).toEqual(['s1@college.edu', 's2@college.edu']);
    expect(String((await profileOf('s1@college.edu')).programmeId)).toBe(String(special._id));
    expect(String((await profileOf('s2@college.edu')).programmeId)).toBe(String(programme._id));
    expect(errorsOf(res)).toEqual([
      { line: 4, field: 'programme' },
      { line: 5, field: 'department' },
    ]);
  });

  it('gives an ambiguous-name row error when two active records match a name, and ignores inactive ones', async () => {
    await Department.create(buildDepartment({ name: 'Data Science' }));
    await Department.create(buildDepartment({ name: 'DATA SCIENCE' }));
    await Programme.create(
      buildProgramme({ name: 'MTech DS', departmentId: dept._id, categoryId: tech._id, durationSemesters: 4 })
    );
    await Programme.create(
      buildProgramme({ name: 'MTECH DS', departmentId: dept._id, categoryId: tech._id, durationSemesters: 4 })
    );
    await Department.create(buildDepartment({ name: 'mechanical', active: false }));

    const res = await upload(
      admin,
      csv(
        row(1, { department: 'data science' }),
        row(2, { programme: 'mtech ds' }),
        row(3, { department: 'MECHANICAL', programme: 'btech mech' }),
        row(4, { department: 'Data Science' })
      )
    );

    expect(res.status).toBe(207);
    expect(res.body.data.errors).toEqual([
      { line: 2, field: 'department', message: 'Department name is ambiguous' },
      { line: 3, field: 'programme', message: 'Programme name is ambiguous' },
      { line: 5, field: 'department', message: 'Department name is ambiguous' },
    ]);
    expect(res.body.data.imported.map((entry) => entry.email)).toEqual(['s3@college.edu']);
    expect(String((await profileOf('s3@college.edu')).programmeId)).toBe(String(otherDeptProgramme._id));
  });

  it('rejects an inactive programme and completedSemesters beyond the programme duration', async () => {
    await Programme.updateOne({ _id: mgmtProgramme._id }, { active: false });
    const res = await upload(admin, csv(row(1, { programme: 'MBA IT' }), row(2, { completedSemesters: 5 })));

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([
      { line: 2, field: 'programme' },
      { line: 3, field: 'completedSemesters' },
    ]);
    expect(res.body.data.summary.created).toBe(0);
  });

  it('rejects a name or enrollmentNo that starts with =, +, - or @ (CSV injection)', async () => {
    const res = await upload(
      admin,
      csv(
        row(1, { name: '=1+1' }),
        row(2, { name: '+Asha' }),
        row(3, { enrollmentNo: '-IT003' }),
        row(4, { name: '@Asha' })
      )
    );

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([
      { line: 2, field: 'name' },
      { line: 3, field: 'name' },
      { line: 4, field: 'enrollmentNo' },
      { line: 5, field: 'name' },
    ]);
    expect(await User.countDocuments({ role: 'student' })).toBe(0);
  });

  it('gives a row error for the email of a staff account and leaves that account alone', async () => {
    const staff = await createUser({ role: 'coordinator', email: 'staff@college.edu', name: 'Staff Person' });
    const res = await upload(admin, csv(row(1, { email: 'staff@college.edu' })));

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([{ line: 2, field: 'email' }]);
    const after = await User.findById(staff._id).lean();
    expect(after.role).toBe('coordinator');
    expect(after.name).toBe('Staff Person');
    expect(await StudentProfile.countDocuments({})).toBe(0);
  });

  it('gives a row error when the enrollmentNo belongs to another student', async () => {
    await StudentProfile.create(buildStudentProfile({ enrollmentNo: 'IT001' }));
    const res = await upload(admin, csv(row(1)));

    expect(res.status).toBe(207);
    expect(errorsOf(res)).toEqual([{ line: 2, field: 'enrollmentNo' }]);
    expect(await User.exists({ email: 's1@college.edu' })).toBeNull();
  });

  it('gives 207 when no row is valid', async () => {
    const res = await upload(admin, csv(row(1, { batch: 'soon' })));

    expect(res.status).toBe(207);
    expect(res.body.data.summary).toEqual({ totalRows: 1, created: 0, profilesAdded: 0, skipped: 0, failed: 1 });
    expect(errorsOf(res)).toEqual([{ line: 2, field: 'batch' }]);
  });
});

describe('POST /api/students/import: existing accounts', () => {
  it('adds a profile to an existing student without one and keeps their name and password', async () => {
    const student = await createUser({ role: 'student', name: 'Asha Patil', email: 's1@college.edu' });
    const before = await User.findById(student._id).select('+passwordHash').lean();

    const res = await upload(po, csv(row(1, { name: 'Someone Else' })));

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ totalRows: 1, created: 0, profilesAdded: 1, skipped: 0, failed: 0 });
    expect(res.body.data.imported).toEqual([{ line: 2, email: 's1@college.edu', accountCreated: false }]);

    const after = await User.findById(student._id).select('+passwordHash').lean();
    expect(after.name).toBe('Asha Patil');
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(String(after.departmentId)).toBe(String(dept._id));
    expect(String(after.categoryId)).toBe(String(tech._id));
    expect((await profileOf('s1@college.edu')).verified).toBe(false);
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.USER_CREATED })).toBe(0);
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.PROFILE_CREATED })).toBe(1);

    const login = await request(app).post('/api/auth/login').send({ email: 's1@college.edu', password: PASSWORD });
    expect(login.status).toBe(200);
  });

  it('skips and reports a student who already has a profile', async () => {
    const student = await createUser({ role: 'student', email: 's1@college.edu' });
    await StudentProfile.create(
      buildStudentProfile({ userId: student._id, enrollmentNo: 'OLD001', cgpa: 7 })
    );

    const res = await upload(admin, csv(row(1), row(2)));

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ totalRows: 2, created: 1, profilesAdded: 0, skipped: 1, failed: 0 });
    expect(res.body.data.skipped).toEqual([
      { line: 2, email: 's1@college.edu', reason: 'A profile already exists for this student' },
    ]);
    const profile = await profileOf('s1@college.edu');
    expect(profile.enrollmentNo).toBe('OLD001');
    expect(profile.cgpa).toBe(7);
  });
});

describe('POST /api/students/import: scope', () => {
  it("gives 'Outside your scope' for a programme outside the PO's department, and never saves that row", async () => {
    const res = await upload(
      po,
      csv(
        row(1, { department: 'Mechanical', programme: 'BTech Mech' }),
        row(2, { programme: 'MBA IT' }),
        row(3)
      )
    );

    expect(res.status).toBe(207);
    expect(res.body.data.errors).toEqual([
      { line: 2, field: 'programme', message: 'Outside your scope' },
      { line: 3, field: 'programme', message: 'Outside your scope' },
    ]);
    expect(await User.exists({ email: 's1@college.edu' })).toBeNull();
    expect(await User.exists({ email: 's2@college.edu' })).toBeNull();
    expect(await StudentProfile.countDocuments({ programmeId: otherDeptProgramme._id })).toBe(0);
    expect(await StudentProfile.countDocuments({ programmeId: mgmtProgramme._id })).toBe(0);
    expect(await StudentProfile.countDocuments({})).toBe(1);
  });

  it('gives row errors to a coordinator whose assignment lacks registration_verification', async () => {
    await assign(coordinator, { functions: ['assessment'], scope: { departmentId: dept._id } });

    const res = await upload(coordinator, csv(row(1), row(2)));

    expect(res.status).toBe(207);
    expect(res.body.data.errors.map((error) => error.message)).toEqual(['Outside your scope', 'Outside your scope']);
    expect(await User.countDocuments({ role: 'student' })).toBe(0);
  });

  it('gives row errors to a coordinator with no scoped assignment at all', async () => {
    const res = await upload(coordinator, csv(row(1)));

    expect(res.status).toBe(207);
    expect(res.body.data.errors).toEqual([{ line: 2, field: 'programme', message: 'Outside your scope' }]);
  });

  it('lets a coordinator import only the programme their scope covers', async () => {
    await assign(coordinator, {
      functions: ['registration_verification'],
      scope: { programmeIds: [programme._id] },
    });

    const res = await upload(coordinator, csv(row(1), row(2, { programme: 'MBA IT' })));

    expect(res.status).toBe(207);
    expect(res.body.data.imported.map((entry) => entry.email)).toEqual(['s1@college.edu']);
    expect(res.body.data.errors).toEqual([{ line: 3, field: 'programme', message: 'Outside your scope' }]);
    expect(await User.exists({ email: 's2@college.edu' })).toBeNull();
  });
});

describe('POST /api/students/import: file and header checks', () => {
  it('gives 400 listing missing header columns', async () => {
    const header = COLUMNS.filter((column) => column !== 'cgpa' && column !== 'batch').join(',');
    const res = await upload(admin, `${header}\nx`);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toBe('Missing required column(s): batch, cgpa');
    expect(res.body.details.map((d) => d.path)).toEqual(['batch', 'cgpa']);
  });

  it.each([
    ['an empty file', ''],
    ['a file of blank lines', '\n\n  \n'],
    ['a header with no data rows', `${HEADER}\n`],
  ])('gives 400 for %s', async (label, content) => {
    const res = await upload(admin, content);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it("gives 400 'Malformed CSV near line N' for a CSV syntax error", async () => {
    const res = await upload(admin, csv(row(1), 'Asha,"unclosed'));

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Malformed CSV near line 3');
    expect(await User.countDocuments({ role: 'student' })).toBe(0);
  });

  it('gives 400 for a file that is not UTF-8', async () => {
    const res = await upload(admin, Buffer.concat([Buffer.from(`${HEADER}\n`), Buffer.from([0xff, 0xfe, 0x41])]));

    expect(res.status).toBe(400);
  });

  it('accepts 100 data rows (here all invalid, so nothing is hashed) and rejects 101 with 400', async () => {
    const rows = (count) => Array.from({ length: count }, (_, i) => row(i + 1, { programme: 'Unknown' }));

    const hundred = await upload(admin, csv(...rows(100)));
    expect(hundred.status).toBe(207);
    expect(hundred.body.data.summary.failed).toBe(100);
    expect(hundred.body.data.errors[99].line).toBe(101);

    const tooMany = await upload(admin, csv(...rows(101)));
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.message).toBe('The file has more than 100 data rows');
  });

  it('gives 400 for a PNG renamed to .csv (NUL bytes)', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const res = await upload(admin, png, 'photo.csv');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('gives 400 for a name that is not .csv and for an unexpected MIME type', async () => {
    const wrongName = await upload(admin, csv(row(1)), 'students.txt');
    const wrongType = await upload(admin, csv(row(1)), 'students.csv', { contentType: 'image/png' });

    expect(wrongName.status).toBe(400);
    expect(wrongType.status).toBe(400);
    expect(await User.countDocuments({ role: 'student' })).toBe(0);
  });

  it('accepts the CSV MIME types Excel and browsers send', async () => {
    const res = await upload(admin, csv(row(1)), 'students.CSV', { contentType: 'application/vnd.ms-excel' });

    expect(res.status).toBe(200);
  });

  it('gives 413 PAYLOAD_TOO_LARGE for a file over 1 MB, without a stack', async () => {
    const res = await upload(admin, Buffer.alloc(1024 * 1024 + 1, 'a'));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ code: 'PAYLOAD_TOO_LARGE', message: 'The file is too large', details: null });
  });

  it('gives 400 when no file is sent', async () => {
    const res = await request(app).post('/api/students/import').set(authHeader(admin));

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  const UNREADABLE = {
    code: 'VALIDATION_ERROR',
    message: 'The upload could not be read',
    details: [{ path: 'file', message: 'The upload could not be read' }],
  };
  const rawUpload = (contentType, body) =>
    request(app).post('/api/students/import').set(authHeader(admin)).set('Content-Type', contentType).send(body);

  it('gives 400 (not 500) for a multipart body cut off in the middle, without a stack', async () => {
    const body = [
      '--XyZboundary',
      'Content-Disposition: form-data; name="file"; filename="students.csv"',
      'Content-Type: text/csv',
      '',
      `${HEADER}\r\n${row(1).slice(0, 20)}`,
    ].join('\r\n');
    const res = await rawUpload('multipart/form-data; boundary=XyZboundary', body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual(UNREADABLE);
    expect(JSON.stringify(res.body)).not.toMatch(/at .+\.js/);
    expect(await User.countDocuments({ role: 'student' })).toBe(0);
  });

  it('gives 400 (not 500) for a malformed part header in a complete multipart body', async () => {
    const body = [
      '--XyZboundary',
      'Content Disposition: form-data; name="file"; filename="students.csv"',
      '',
      csv(row(1)),
      '--XyZboundary--',
      '',
    ].join('\r\n');
    const res = await rawUpload('multipart/form-data; boundary=XyZboundary', body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual(UNREADABLE);
  });

  it('gives 400 (not 500) for a multipart Content-Type without a boundary', async () => {
    const res = await rawUpload('multipart/form-data', 'name,email\r\nAsha,a@college.edu');

    expect(res.status).toBe(400);
    expect(res.body).toEqual(UNREADABLE);
  });

  it('gives 400 when the file is sent in another field', async () => {
    const res = await request(app)
      .post('/api/students/import')
      .set(authHeader(admin))
      .attach('upload', Buffer.from(csv(row(1))), 'students.csv');

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/students/import: access', () => {
  it('returns 401 without a token', async () => {
    const res = await upload(null, csv(row(1)));

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it.each(['student', 'volunteer', 'training'])('returns 403 for a %s', async (role) => {
    const user = await createUser({ role, departmentId: dept._id });
    const res = await upload(user, csv(row(1)));

    expect(res.status).toBe(403);
    expect(await User.exists({ email: 's1@college.edu' })).toBeNull();
  });
});

describe('temporary password safety', () => {
  it('sets Cache-Control: no-store on the import and on POST /api/users', async () => {
    const imported = await upload(admin, csv(row(1)));
    const failedImport = await upload(admin, csv(row(2, { cgpa: 11 })));
    const created = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({ name: 'New Coordinator', email: 'new.coordinator@college.edu', role: 'coordinator' });

    expect(imported.headers['cache-control']).toBe('no-store');
    expect(failedImport.headers['cache-control']).toBe('no-store');
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
  });

  it('keeps temporary passwords out of audit entries and stores only bcrypt hashes with 10 rounds', async () => {
    const res = await upload(admin, csv(row(1), row(2)));
    const passwords = res.body.data.imported.map((entry) => entry.temporaryPassword);
    expect(passwords).toHaveLength(2);

    const audits = JSON.stringify(await AuditLog.find({}).lean());
    passwords.forEach((password) => expect(audits).not.toContain(password));
    expect(audits).not.toContain('passwordHash');

    const users = await User.find({ email: { $in: ['s1@college.edu', 's2@college.edu'] } })
      .select('+passwordHash')
      .sort({ email: 1 })
      .lean();
    users.forEach((user, i) => {
      expect(passwords).not.toContain(user.passwordHash);
      expect(user.passwordHash).toMatch(/^\$2[aby]\$10\$/);
      expect(bcrypt.compareSync(passwords[i], user.passwordHash)).toBe(true);
    });
  });
});

describe('errorHandler: multer errors', () => {
  const appThrowing = (error) =>
    makeTestApp((testApp) => {
      testApp.post('/upload', () => {
        throw error;
      });
    });

  it('maps LIMIT_FILE_SIZE to 413 PAYLOAD_TOO_LARGE in the standard format', async () => {
    const res = await request(appThrowing(new multer.MulterError('LIMIT_FILE_SIZE', 'file'))).post('/upload');

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ code: 'PAYLOAD_TOO_LARGE', message: 'The file is too large', details: null });
  });

  it('maps any other multer error to 400 VALIDATION_ERROR without a stack', async () => {
    const res = await request(appThrowing(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'upload'))).post('/upload');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Unexpected file field',
      details: [{ path: 'upload', message: 'Unexpected file field' }],
    });
    expect(JSON.stringify(res.body)).not.toMatch(/at .+\.js/);
  });

  it('gives null details when the multer error names no field', async () => {
    const res = await request(appThrowing(new multer.MulterError('LIMIT_PART_COUNT'))).post('/upload');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: 'VALIDATION_ERROR', message: 'Too many parts', details: null });
  });
});
