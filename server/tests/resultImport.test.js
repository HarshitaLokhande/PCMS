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
const CoordinatorAssignment = require('../src/models/CoordinatorAssignment');
const AuditLog = require('../src/models/AuditLog');
const Notification = require('../src/models/Notification');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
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
  buildApplication,
  buildCoordinatorAssignment,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const HEADER = 'enrollmentNo,status,note';
const NOT_FOUND_ROW = 'No application found for this enrollment number on this drive';

const row = (enrollmentNo, status, note) => {
  const cells = [enrollmentNo, status];
  if (note !== undefined) cells.push(note);
  return cells.join(',');
};
const csv = (...rows) => [HEADER, ...rows].join('\n');
const csvWithoutNote = (...rows) => ['enrollmentNo,status', ...rows].join('\n');

const upload = (actor, driveId, content, filename = 'results.csv', options = {}) => {
  const req = request(app).post(`/api/drives/${driveId}/results/import`);
  if (actor) req.set(authHeader(actor));
  return req.attach('file', Buffer.isBuffer(content) ? content : Buffer.from(content), { filename, ...options });
};

const audits = (action, filter = {}) => AuditLog.find({ action, ...filter }).lean();
const notificationsOf = (user, filter = {}) => Notification.find({ userId: user._id, ...filter }).lean();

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
      status: 'Closed',
      criteriaLocked: true,
      publishedAt: new Date(),
      roleTitle: 'Engineer',
      location: 'Pune',
      dates: currentDates(),
      targets: [targetFor(progAX), targetFor(progBX), targetFor(progAY)],
      ...overrides,
    })
  );

const createStudentUser = (prog = progAX) =>
  createUser({ role: 'student', departmentId: prog.departmentId, categoryId: prog.categoryId });

const makeApplication = async ({
  student,
  drive,
  prog = progAX,
  status = 'Applied',
  held = false,
  enrollmentNo,
  snapshot = {},
  ...rest
}) => {
  const owner = student || (await createStudentUser(prog));
  enrollmentSeq += 1;
  const enr = enrollmentNo || `ENR${String(enrollmentSeq).padStart(4, '0')}`;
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
        enrollmentNo: enr,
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
        projects: [],
        links: [],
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

describe('Part A wording (D171)', () => {
  it('Completed-drive withdrawal message', async () => {
    const drive = await createDrive({ status: 'Completed' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });

    const res = await request(app)
      .post(`/api/applications/${application._id}/withdraw`)
      .set(authHeader(student));
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('The drive is completed, so this application can no longer be withdrawn');
  });

  it('absent notification wording', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    const student = await createStudentUser();
    const application = await makeApplication({ student, drive, status: 'Shortlisted' });
    const coord = await createUser({ role: 'coordinator' });
    await assign(coord, drive, { departmentId: deptA._id, categoryId: catX._id }, { functions: ['movement_attendance'] });

    const res = await request(app)
      .post(`/api/applications/${application._id}/rounds`)
      .set(authHeader(coord))
      .send({ name: 'Technical', attendance: 'Absent' });
    expect(res.status).toBe(200);

    const notes = await notificationsOf(student, { type: 'result' });
    expect(notes.some((n) => n.message === 'You were marked absent for Technical (Infosys, Engineer)')).toBe(true);
  });
});

describe('POST /api/drives/:id/results/import: valid files', () => {
  it('all rows valid: 200, history, audit, notifications, Closed becomes InProgress once (T-D6)', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const s1 = await createStudentUser();
    const s2 = await createStudentUser();
    const s3 = await createStudentUser();
    const a1 = await makeApplication({ student: s1, drive, enrollmentNo: 'IT001' });
    const a2 = await makeApplication({ student: s2, drive, enrollmentNo: 'IT002' });
    const a3 = await makeApplication({ student: s3, drive, enrollmentNo: 'IT003' });

    const res = await upload(
      admin,
      drive._id,
      csv(
        row('IT001', 'Shortlisted', 'Round one done'),
        row('IT002', 'Rejected', 'Did not clear'),
        row('IT003', 'Shortlisted', 'Also shortlisted')
      )
    );

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      total: 3,
      succeeded: 3,
      failed: 0,
      errors: [],
    });

    expect((await Application.findById(a1._id).lean()).status).toBe('Shortlisted');
    expect((await Application.findById(a2._id).lean()).status).toBe('Rejected');
    expect((await Application.findById(a3._id).lean()).status).toBe('Shortlisted');

    for (const app of [a1, a2, a3]) {
      const stored = await Application.findById(app._id).lean();
      expect(stored.statusHistory.at(-1).status).toBe(stored.status);
      expect(await audits(AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED, { entityId: app._id })).toHaveLength(1);
    }

    expect((await notificationsOf(s1, { type: 'shortlist' })).length).toBeGreaterThanOrEqual(1);
    expect((await notificationsOf(s2, { type: 'result' })).length).toBeGreaterThanOrEqual(1);
    expect((await Drive.findById(drive._id).lean()).status).toBe('InProgress');
    expect(await audits(AUDIT_ACTIONS.DRIVE_PROCESS_STARTED, { entityId: drive._id })).toHaveLength(1);
  });

  it('mixed file: valid rows saved, bad rows fail with exact lines; 207', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const a1 = await makeApplication({ drive, enrollmentNo: 'OK001' });
    const a2 = await makeApplication({ drive, enrollmentNo: 'OK002' });

    const res = await upload(
      admin,
      drive._id,
      csv(
        row('OK001', 'Shortlisted', 'Good note here'),
        row('MISSING', 'Rejected', 'No such student'),
        row('OK002', 'Rejected', 'Also good note')
      )
    );

    expect(res.status).toBe(207);
    expect(res.body.data.total).toBe(3);
    expect(res.body.data.succeeded).toBe(2);
    expect(res.body.data.failed).toBe(1);
    expect(res.body.data.errors).toEqual([{ line: 3, enrollmentNo: 'MISSING', message: NOT_FOUND_ROW }]);
    expect((await Application.findById(a1._id).lean()).status).toBe('Shortlisted');
    expect((await Application.findById(a2._id).lean()).status).toBe('Rejected');
  });

  it('all rows failing gives 207 (same as student import)', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const res = await upload(
      admin,
      drive._id,
      csv(row('NOPE1', 'Shortlisted', 'Enough chars'), row('NOPE2', 'Rejected', 'Enough chars'))
    );
    expect(res.status).toBe(207);
    expect(res.body.data.succeeded).toBe(0);
    expect(res.body.data.failed).toBe(2);
  });

  it('lowercase and padded enrollment numbers still match', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const app = await makeApplication({ drive, enrollmentNo: 'IT099' });
    const res = await upload(admin, drive._id, csv(row('  it099  ', 'Shortlisted', 'Matched padded')));
    expect(res.status).toBe(200);
    expect((await Application.findById(app._id).lean()).status).toBe('Shortlisted');
  });

  it('same file twice: second upload 409 for Shortlisted rows and changes nothing', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const app = await makeApplication({ drive, enrollmentNo: 'IT010' });
    const body = csv(row('IT010', 'Shortlisted', 'First time ok'));

    expect((await upload(admin, drive._id, body)).status).toBe(200);
    const afterFirst = await Application.findById(app._id).lean();
    expect(afterFirst.status).toBe('Shortlisted');
    expect(afterFirst.statusHistory).toHaveLength(2);

    const second = await upload(admin, drive._id, body);
    expect(second.status).toBe(207);
    expect(second.body.data.errors).toEqual([
      {
        line: 2,
        enrollmentNo: 'IT010',
        message: 'A application cannot move from Shortlisted to Shortlisted',
      },
    ]);
    const afterSecond = await Application.findById(app._id).lean();
    expect(afterSecond.status).toBe('Shortlisted');
    expect(afterSecond.statusHistory).toHaveLength(2);
  });

  it('a bad row never stops later rows; two students on the same drive both succeed', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const a1 = await makeApplication({ drive, enrollmentNo: 'A100' });
    const a2 = await makeApplication({ drive, enrollmentNo: 'A200' });

    const res = await upload(
      admin,
      drive._id,
      csv(
        row('A100', 'Shortlisted', 'First student'),
        row('BAD', 'Selected', 'Would need offer'),
        row('A200', 'Rejected', 'Second student')
      )
    );
    expect(res.status).toBe(207);
    expect(res.body.data.succeeded).toBe(2);
    expect(res.body.data.errors).toEqual([
      {
        line: 3,
        enrollmentNo: 'BAD',
        message: 'Use the select action for Selected, it needs an offer type',
      },
    ]);
    expect((await Application.findById(a1._id).lean()).status).toBe('Shortlisted');
    expect((await Application.findById(a2._id).lean()).status).toBe('Rejected');
  });

  it('header without note column is accepted', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const app = await makeApplication({ drive, enrollmentNo: 'NN001' });
    const res = await upload(admin, drive._id, csvWithoutNote('NN001,Shortlisted'));
    expect(res.status).toBe(200);
    expect((await Application.findById(app._id).lean()).status).toBe('Shortlisted');
  });
});

describe('POST /api/drives/:id/results/import: row errors', () => {
  it('unknown enrollmentNo, other drive, out-of-scope PO, coordinator scope and own application all share the not-found message', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const otherDrive = await createDrive({ status: 'Closed' });
    const onDrive = await makeApplication({ drive, enrollmentNo: 'ON001', prog: progAX });
    const onOther = await makeApplication({ drive: otherDrive, enrollmentNo: 'OTH01', prog: progAX });
    const outOfPo = await makeApplication({ drive, enrollmentNo: 'OUT01', prog: progBX });
    const forCoord = await makeApplication({ drive, enrollmentNo: 'CRD01', prog: progAY });

    const po = await createPo(deptA, catX);
    const ownApp = await makeApplication({ student: po, drive, enrollmentNo: 'OWN01', prog: progAX });

    const unknown = await upload(admin, drive._id, csv(row('ZZZZZ', 'Shortlisted', 'No match here')));
    expect(unknown.status).toBe(207);
    expect(unknown.body.data.errors[0].message).toBe(NOT_FOUND_ROW);

    const other = await upload(admin, drive._id, csv(row('OTH01', 'Shortlisted', 'Wrong drive')));
    expect(other.body.data.errors[0].message).toBe(NOT_FOUND_ROW);
    expect((await Application.findById(onOther._id).lean()).status).toBe('Applied');

    const poRes = await upload(po, drive._id, csv(row('OUT01', 'Rejected', 'Outside PO scope')));
    expect(poRes.status).toBe(207);
    expect(poRes.body.data.errors[0].message).toBe(NOT_FOUND_ROW);
    expect((await Application.findById(outOfPo._id).lean()).status).toBe('Applied');

    const coord = await createUser({ role: 'coordinator' });
    await assign(coord, drive, { departmentId: deptA._id, categoryId: catX._id });
    const coordRes = await upload(coord, drive._id, csv(row('CRD01', 'Shortlisted', 'Outside coord')));
    expect(coordRes.body.data.errors[0].message).toBe(NOT_FOUND_ROW);
    expect((await Application.findById(forCoord._id).lean()).status).toBe('Applied');

    const own = await upload(po, drive._id, csv(row('OWN01', 'Shortlisted', 'Own record try')));
    expect(own.body.data.errors[0].message).toBe(NOT_FOUND_ROW);
    expect((await Application.findById(ownApp._id).lean()).status).toBe('Applied');

    expect((await Application.findById(onDrive._id).lean()).status).toBe('Applied');
  });

  it('Selected, NoShow, Withdrawn and unknown statuses', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await makeApplication({ drive, enrollmentNo: 'ST001' });
    await makeApplication({ drive, enrollmentNo: 'ST002' });
    await makeApplication({ drive, enrollmentNo: 'ST003' });
    await makeApplication({ drive, enrollmentNo: 'ST004' });

    const res = await upload(
      admin,
      drive._id,
      csv(
        row('ST001', 'Selected', 'Needs offer type'),
        row('ST002', 'NoShow', 'Not allowed here'),
        row('ST003', 'Withdrawn', 'Not allowed here'),
        row('ST004', 'Maybe', 'Unknown status')
      )
    );
    expect(res.status).toBe(207);
    expect(res.body.data.errors).toEqual([
      {
        line: 2,
        enrollmentNo: 'ST001',
        message: 'Use the select action for Selected, it needs an offer type',
      },
      { line: 3, enrollmentNo: 'ST002', message: 'Status must be Shortlisted, InRound or Rejected' },
      { line: 4, enrollmentNo: 'ST003', message: 'Status must be Shortlisted, InRound or Rejected' },
      { line: 5, enrollmentNo: 'ST004', message: 'Status must be Shortlisted, InRound or Rejected' },
    ]);
  });

  it('terminal application status and held application give 409 messages from changeStatus', async () => {
    const drive = await createDrive({ status: 'InProgress' });
    await makeApplication({ drive, enrollmentNo: 'TERM1', status: 'Rejected' });
    await makeApplication({ drive, enrollmentNo: 'HELD1', held: true });

    const res = await upload(
      admin,
      drive._id,
      csv(row('TERM1', 'Shortlisted', 'Already terminal'), row('HELD1', 'Shortlisted', 'Still on hold'))
    );
    expect(res.status).toBe(207);
    expect(res.body.data.errors[0].message).toBe('A application cannot move from Rejected to Shortlisted');
    expect(res.body.data.errors[1].message).toBe('A held application cannot be changed until the review is decided');
  });

  it('Shortlisted on an Open drive gives 409 message', async () => {
    const drive = await createDrive({ status: 'Open' });
    await makeApplication({ drive, enrollmentNo: 'OPEN1' });
    const res = await upload(admin, drive._id, csv(row('OPEN1', 'Shortlisted', 'Too early yet')));
    expect(res.status).toBe(207);
    expect(res.body.data.errors[0].message).toBe('Shortlisting needs a Closed or InProgress drive');
  });

  it('duplicate enrollmentNo: second line fails, first line is kept', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const app = await makeApplication({ drive, enrollmentNo: 'DUP01' });
    const res = await upload(
      admin,
      drive._id,
      csv(row('DUP01', 'Shortlisted', 'First wins here'), row('DUP01', 'Rejected', 'Second is dup'))
    );
    expect(res.status).toBe(207);
    expect(res.body.data.succeeded).toBe(1);
    expect(res.body.data.errors).toEqual([
      { line: 3, enrollmentNo: 'DUP01', message: 'Duplicate enrollment number in this file' },
    ]);
    expect((await Application.findById(app._id).lean()).status).toBe('Shortlisted');
  });

  it('injection characters in enrollmentNo and note; note too short and too long; blank enrollmentNo', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await makeApplication({ drive, enrollmentNo: 'SAFE1' });

    const res = await upload(
      admin,
      drive._id,
      csv(
        row('=IT1', 'Shortlisted', 'Injection enroll'),
        row('SAFE1', 'Shortlisted', '+bad note start'),
        row('SAFE2', 'Shortlisted', 'tiny'),
        row('SAFE3', 'Shortlisted', 'x'.repeat(501)),
        row('', 'Shortlisted', 'Blank enroll no')
      )
    );
    expect(res.status).toBe(207);
    expect(res.body.data.errors.map((e) => e.message)).toEqual([
      'Must not start with =, +, - or @',
      'Must not start with =, +, - or @',
      'Note must be between 5 and 500 characters',
      'Note must be between 5 and 500 characters',
      'Enrollment number is required',
    ]);
    expect(res.body.data.errors[4].enrollmentNo).toBe('');
    expect(await Application.countDocuments({ driveId: drive._id, status: { $ne: 'Applied' } })).toBe(0);
  });
});

describe('POST /api/drives/:id/results/import: file errors', () => {
  it('wrong header, missing column, extra column, empty file save nothing', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await makeApplication({ drive, enrollmentNo: 'KEEP1' });

    const wrong = await upload(admin, drive._id, 'name,email\nx,y');
    expect(wrong.status).toBe(400);

    const missing = await upload(admin, drive._id, 'enrollmentNo,note\nKEEP1,hello there');
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/Missing required column/);

    const extra = await upload(admin, drive._id, 'enrollmentNo,status,note,extra\nKEEP1,Shortlisted,Good note,x');
    expect(extra.status).toBe(400);
    expect(extra.body.message).toMatch(/Unexpected column/);

    const empty = await upload(admin, drive._id, '');
    expect(empty.status).toBe(400);

    expect((await Application.findOne({ 'profileSnapshot.enrollmentNo': 'KEEP1' }).lean()).status).toBe('Applied');
  });

  it('201 data rows give 400; 200 invalid rows give 207', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const rows = (count) => Array.from({ length: count }, (_, i) => row(`X${i}`, 'Shortlisted', 'Enough text'));

    const twoHundred = await upload(admin, drive._id, csv(...rows(200)));
    expect(twoHundred.status).toBe(207);
    expect(twoHundred.body.data.failed).toBe(200);

    const tooMany = await upload(admin, drive._id, csv(...rows(201)));
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.message).toBe('The file has more than 200 data rows');
  });

  it('file over 1 MB gives 413; no file and non-CSV broken upload give 400', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await makeApplication({ drive, enrollmentNo: 'KEEP2' });

    const large = await upload(admin, drive._id, Buffer.alloc(1024 * 1024 + 1, 'a'));
    expect(large.status).toBe(413);
    expect(large.body).toEqual({ code: 'PAYLOAD_TOO_LARGE', message: 'The file is too large', details: null });

    const noFile = await request(app)
      .post(`/api/drives/${drive._id}/results/import`)
      .set(authHeader(admin));
    expect(noFile.status).toBe(400);

    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const broken = await upload(admin, drive._id, png, 'photo.csv');
    expect(broken.status).toBe(400);

    const cutOff = [
      '--XyZboundary',
      'Content-Disposition: form-data; name="file"; filename="results.csv"',
      'Content-Type: text/csv',
      '',
      `${HEADER}\r\nKEEP2,Shortlisted,partial`,
    ].join('\r\n');
    const unread = await request(app)
      .post(`/api/drives/${drive._id}/results/import`)
      .set(authHeader(admin))
      .set('Content-Type', 'multipart/form-data; boundary=XyZboundary')
      .send(cutOff);
    expect(unread.status).toBe(400);
    expect(unread.body.message).toBe('The upload could not be read');

    expect((await Application.findOne({ 'profileSnapshot.enrollmentNo': 'KEEP2' }).lean()).status).toBe('Applied');
  });
});

describe('POST /api/drives/:id/results/import: access', () => {
  it('student, volunteer and training get 403', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await makeApplication({ drive, enrollmentNo: 'ACC01' });
    const body = csv(row('ACC01', 'Shortlisted', 'Should refuse'));

    for (const role of ['student', 'volunteer', 'training']) {
      const user = await createUser({ role, departmentId: deptA._id });
      if (role === 'volunteer') {
        await assign(user, drive, { departmentId: deptA._id }, { functions: ['movement_attendance'] });
      }
      expect((await upload(user, drive._id, body)).status).toBe(403);
    }
  });

  it('PO who cannot see the drive gets the same answer as other drive routes', async () => {
    // Only deptA targets so a deptB PO has no visibility (D87 / hiddenDriveError).
    const drive = await createDrive({
      status: 'Closed',
      targets: [targetFor(progAX), targetFor(progAY)],
    });
    await makeApplication({ drive, enrollmentNo: 'ACC02' });
    const outsider = await createPo(deptB, catX);
    const body = csv(row('ACC02', 'Shortlisted', 'Hidden drive'));

    const importRes = await upload(outsider, drive._id, body);
    const getRes = await request(app).get(`/api/drives/${drive._id}`).set(authHeader(outsider));
    expect(getRes.status).toBe(403);
    expect(importRes.status).toBe(getRes.status);
    expect(importRes.body.code).toBe(getRes.body.code);
    expect(importRes.body.message).toBe(getRes.body.message);
  });

  it('PO sees only own-scope applications', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const inScope = await makeApplication({ drive, enrollmentNo: 'POIN1', prog: progAX });
    const outScope = await makeApplication({ drive, enrollmentNo: 'POOUT', prog: progBX });
    const po = await createPo(deptA, catX);

    const res = await upload(
      po,
      drive._id,
      csv(row('POIN1', 'Shortlisted', 'In PO scope'), row('POOUT', 'Rejected', 'Out of scope'))
    );
    expect(res.status).toBe(207);
    expect(res.body.data.succeeded).toBe(1);
    expect(res.body.data.errors).toEqual([{ line: 3, enrollmentNo: 'POOUT', message: NOT_FOUND_ROW }]);
    expect((await Application.findById(inScope._id).lean()).status).toBe('Shortlisted');
    expect((await Application.findById(outScope._id).lean()).status).toBe('Applied');
  });

  it('coordinator with results_status and scope 200; without function 403; without scope rows fail as not-found', async () => {
    const drive = await createDrive({ status: 'Closed' });
    const app = await makeApplication({ drive, enrollmentNo: 'CD001', prog: progAX });
    const body = csv(row('CD001', 'Shortlisted', 'Coord import'));

    const okCoord = await createUser({ role: 'coordinator' });
    await assign(okCoord, drive, { departmentId: deptA._id, categoryId: catX._id });
    expect((await upload(okCoord, drive._id, body)).status).toBe(200);
    expect((await Application.findById(app._id).lean()).status).toBe('Shortlisted');

    const wrongFn = await createUser({ role: 'coordinator' });
    await assign(wrongFn, drive, { departmentId: deptA._id }, { functions: ['registration_verification'] });
    const app2 = await makeApplication({ drive, enrollmentNo: 'CD002', prog: progAX });
    expect((await upload(wrongFn, drive._id, csv(row('CD002', 'Shortlisted', 'No function')))).status).toBe(403);
    expect((await Application.findById(app2._id).lean()).status).toBe('Applied');

    const noScope = await createUser({ role: 'coordinator' });
    await assign(noScope, drive);
    const app3 = await makeApplication({ drive, enrollmentNo: 'CD003', prog: progAX });
    const noScopeRes = await upload(noScope, drive._id, csv(row('CD003', 'Shortlisted', 'No scope set')));
    expect(noScopeRes.status).toBe(207);
    expect(noScopeRes.body.data.errors[0].message).toBe(NOT_FOUND_ROW);
    expect((await Application.findById(app3._id).lean()).status).toBe('Applied');
  });

  it('unassigned coordinator 403 for an existing and a missing drive (same answer)', async () => {
    const drive = await createDrive({ status: 'Closed' });
    await makeApplication({ drive, enrollmentNo: 'UA001' });
    const unassigned = await createUser({ role: 'coordinator' });
    const body = csv(row('UA001', 'Shortlisted', 'Unassigned'));

    const existing = await upload(unassigned, drive._id, body);
    const missing = await upload(unassigned, oid(), body);
    expect(existing.status).toBe(403);
    expect(missing.status).toBe(403);
    expect(existing.body.code).toBe(missing.body.code);
    expect(existing.body.message).toBe(missing.body.message);
  });

  it('admin 404 for a missing drive; Completed drive 409', async () => {
    const missing = await upload(admin, oid(), csv(row('X', 'Shortlisted', 'Missing drive')));
    expect(missing.status).toBe(404);

    const drive = await createDrive({ status: 'Completed' });
    await makeApplication({ drive, enrollmentNo: 'DONE1' });
    const completed = await upload(admin, drive._id, csv(row('DONE1', 'Shortlisted', 'Too late now')));
    expect(completed.status).toBe(409);
    expect(completed.body.message).toBe('A completed drive cannot be changed');
  });
});
