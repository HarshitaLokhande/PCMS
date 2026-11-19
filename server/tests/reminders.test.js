// Day 9, prompt 4: reminders (D240, NOT-2, NOT-3) and the hourly reminder job (D89, D95).
// All times go through "now"; nothing here reads the clock. No test opens a network connection.
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const StudentProfile = require('../src/models/StudentProfile');
const Application = require('../src/models/Application');
const Notification = require('../src/models/Notification');
const Offer = require('../src/models/Offer');
const logger = require('../src/utils/logger');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const notificationService = require('../src/services/notificationService');
const offerChoice = require('../src/services/offerChoiceService');
const reminders = require('../src/services/reminderService');
const mailService = require('../src/services/mailService');
const { startJobs } = require('../src/jobs/registrationCloseJob');
const { REMINDER_SCHEDULE, runReminderJob } = require('../src/jobs/reminderJob');
const { createUser } = require('./helpers/auth');
const {
  buildUser,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildStudentProfile,
  buildApplication,
  buildOffer,
} = require('./helpers/builders');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// 2026-11-20 11:30 IST.
const now = new Date('2026-11-20T06:00:00.000Z');
const at = (offsetMs) => new Date(now.getTime() + offsetMs);

let admin;
let programme;
let session;
let company;
let transport;

const targetFor = (prog) => ({
  departmentId: prog.departmentId,
  programmeId: prog._id,
  categoryId: prog.categoryId,
  yearOfPassing: 2027,
  minCgpa: 7,
});

const createDrive = (closesInMs, overrides = {}) =>
  Drive.create(
    buildDrive({
      companyId: company._id,
      sessionId: session._id,
      createdBy: admin._id,
      roleTitle: 'Engineer',
      status: 'Open',
      criteriaLocked: true,
      publishedAt: at(-2 * 24 * HOUR),
      dates: {
        registrationOpensAt: at(-2 * 24 * HOUR),
        registrationClosesAt: at(closesInMs),
        driveDate: at(10 * 24 * HOUR),
      },
      targets: [targetFor(programme)],
      ...overrides,
    })
  );

const profileFields = (user, overrides = {}) =>
  buildStudentProfile({
    userId: user._id,
    programmeId: programme._id,
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
    batch: 2027,
    completedSemesters: 2,
    cgpa: 8.2,
    verified: true,
    declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
    ...overrides,
  });

const createStudent = async ({ user = {}, profile = {} } = {}) => {
  const created = await createUser({
    role: 'student',
    departmentId: programme.departmentId,
    categoryId: programme.categoryId,
    ...user,
  });
  await StudentProfile.create(profileFields(created, profile));
  return created;
};

const recipientsOf = async (filter) =>
  (await Notification.find(filter).lean()).map((notification) => String(notification.userId)).sort();
const ids = (...users) => users.map((user) => String(user._id)).sort();
const closingSoonFilter = (drive) => ({
  type: 'registration_closing',
  'data.driveId': String(drive._id),
  'data.kind': 'closing_soon',
});
const deadlineFilter = { type: 'offer_choice_deadline', 'data.kind': 'deadline_near' };

const createChoiceOffers = (student, deadline, overrides = [{}, {}]) =>
  Offer.insertMany(
    overrides.map((extra) =>
      buildOffer({
        studentId: student._id,
        type: 'fulltime',
        status: 'Selected',
        choiceDeadline: deadline,
        recordedBy: admin._id,
        ...extra,
      })
    )
  );

const sentMails = async () => {
  await mailService.flushMailQueueForTests();
  return transport.sendMail.mock.calls.map((call) => call[0]);
};

const quietLogger = () => ({
  error: jest.spyOn(logger, 'error').mockImplementation(() => {}),
  info: jest.spyOn(logger, 'info').mockImplementation(() => {}),
  warn: jest.spyOn(logger, 'warn').mockImplementation(() => {}),
});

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
    Notification.init(),
    Offer.init(),
  ]);
});

beforeEach(async () => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  mailService.resetMailForTests();
  mailService.setSendGapMsForTests(0);
  await seedDefaultPolicy();

  const [dept, cat] = await Promise.all([Department.create(buildDepartment()), Category.create(buildCategory())]);
  programme = await Programme.create(
    buildProgramme({ departmentId: dept._id, categoryId: cat._id, durationSemesters: 4 })
  );
  session = await Session.create(buildSession({ eligibleBatches: [2027] }));
  company = await Company.create(buildCompany({ name: 'Infosys' }));
  admin = await createUser({ role: 'admin' });
});

afterEach(() => {
  mailService.resetMailForTests();
  jest.restoreAllMocks();
});

describe('selectEligiblePool (D240)', () => {
  it('returns the ids of students whose result is not NotEligible', async () => {
    const [eligible, notEligible] = await Promise.all([createStudent(), createStudent({ profile: { cgpa: 5 } })]);
    const drive = await createDrive(23 * HOUR);

    const pool = await notificationService.selectEligiblePool(drive, now);

    expect(pool.map(String)).toEqual([String(eligible._id).toLowerCase()]);
    expect(pool).not.toContain(String(notEligible._id).toLowerCase());
  });

  it('returns an empty list for a drive without targets', async () => {
    await createStudent();
    expect(await notificationService.selectEligiblePool({ targets: [] }, now)).toEqual([]);
  });
});

describe('sendClosingSoonReminders (D240, NOT-2)', () => {
  it('notifies each eligible student who has not applied, with the IST time in the text', async () => {
    const [a, b] = await Promise.all([createStudent(), createStudent()]);
    const drive = await createDrive(23 * HOUR);

    const result = await reminders.sendClosingSoonReminders(now);

    expect(result).toEqual({ drives: 1, notified: 2 });
    expect(await recipientsOf(closingSoonFilter(drive))).toEqual(ids(a, b));
    const stored = await Notification.findOne({ userId: a._id }).lean();
    expect(stored).toMatchObject({ type: 'registration_closing', read: false });
    expect(stored.data).toEqual({ driveId: String(drive._id), kind: 'closing_soon' });
    // 2026-11-21T05:00:00Z is 10:30 in IST.
    expect(stored.message).toBe('Registration for Infosys, Engineer closes on 21/11/2026, 10:30 IST. Apply before then.');
  });

  it('notifies nobody for a drive outside the window or not Open', async () => {
    await createStudent();
    await Promise.all([
      createDrive(25 * HOUR),
      createDrive(-HOUR),
      createDrive(-MINUTE),
      createDrive(23 * HOUR, { status: 'Draft', criteriaLocked: false, publishedAt: undefined }),
      createDrive(23 * HOUR, { status: 'Closed' }),
      createDrive(23 * HOUR, { status: 'InProgress' }),
      createDrive(23 * HOUR, { status: 'Completed' }),
    ]);

    expect(await reminders.sendClosingSoonReminders(now)).toEqual({ drives: 0, notified: 0 });
    expect(await Notification.countDocuments()).toBe(0);
  });

  it('includes a drive closing in exactly 24 hours and excludes one closing exactly now', async () => {
    const student = await createStudent();
    const edge = await createDrive(24 * HOUR);
    await createDrive(0);

    expect(await reminders.sendClosingSoonReminders(now)).toEqual({ drives: 1, notified: 1 });
    expect(await recipientsOf(closingSoonFilter(edge))).toEqual(ids(student));
    expect(await Notification.countDocuments()).toBe(1);
  });

  it('skips applicants, NotEligible and inactive students and those already reminded; older kinds still get one', async () => {
    const drive = await createDrive(23 * HOUR);
    const otherDrive = await createDrive(23 * HOUR);
    const [fresh, applied, notEligible, inactive, reminded, reopened, noKind, otherDriveOnly] = await Promise.all([
      createStudent(),
      createStudent(),
      createStudent({ profile: { cgpa: 5 } }),
      createStudent({ user: { active: false } }),
      createStudent(),
      createStudent(),
      createStudent(),
      createStudent(),
    ]);
    await Application.create(buildApplication({ studentId: applied._id, driveId: drive._id }));
    const old = (user, driveId, data) =>
      Notification.create({ userId: user._id, type: 'registration_closing', message: 'Earlier', data: { driveId: String(driveId), ...data } });
    await Promise.all([
      old(reminded, drive._id, { kind: 'closing_soon' }),
      old(reopened, drive._id, { kind: 'reopened' }),
      old(noKind, drive._id, {}),
      old(otherDriveOnly, otherDrive._id, { kind: 'closing_soon' }),
    ]);

    await reminders.sendClosingSoonReminders(now);

    const got = await recipientsOf({ ...closingSoonFilter(drive), message: /^Registration for/ });
    expect(got).toEqual(ids(fresh, reopened, noKind, otherDriveOnly));
    for (const excluded of [applied, notEligible, inactive]) {
      expect(got).not.toContain(String(excluded._id));
    }
    // "reminded" keeps its earlier notification and gets one for the other drive (no marker there yet).
    expect(await Notification.countDocuments({ userId: reminded._id })).toBe(2);
  });

  it('is idempotent: the same now twice, and a late wake-up 30 minutes later, send nothing new', async () => {
    const [a, b] = await Promise.all([createStudent(), createStudent()]);
    const drive = await createDrive(23 * HOUR);

    const first = await reminders.runReminders(now);
    const second = await reminders.runReminders(now);
    const late = await reminders.runReminders(at(30 * MINUTE));

    expect(first.closingSoon).toEqual({ drives: 1, notified: 2 });
    expect(second.closingSoon).toEqual({ drives: 1, notified: 0 });
    expect(late.closingSoon).toEqual({ drives: 1, notified: 0 });
    expect(await recipientsOf(closingSoonFilter(drive))).toEqual(ids(a, b));
  });

  it('picks up a student who becomes eligible later, and does not repeat for the others', async () => {
    const early = await createStudent();
    const drive = await createDrive(23 * HOUR);
    await reminders.runReminders(now);

    const later = await createStudent();
    const next = await reminders.runReminders(at(HOUR));

    expect(next.closingSoon.notified).toBe(1);
    expect(await recipientsOf(closingSoonFilter(drive))).toEqual(ids(early, later));
  });

  it('sends 500 recipients in one run and the rest in the next run', async () => {
    const users = await User.insertMany(Array.from({ length: 502 }, () => buildUser({ active: true })));
    await StudentProfile.insertMany(users.map((user) => profileFields(user)));
    const drive = await createDrive(23 * HOUR);

    const first = await reminders.sendClosingSoonReminders(now);
    expect(first.notified).toBe(500);
    expect(await Notification.countDocuments(closingSoonFilter(drive))).toBe(500);

    const second = await reminders.sendClosingSoonReminders(at(MINUTE));
    expect(second.notified).toBe(2);
    expect(await recipientsOf(closingSoonFilter(drive))).toEqual(ids(...users));

    expect((await reminders.sendClosingSoonReminders(at(2 * MINUTE))).notified).toBe(0);
  });

  it('processes drives one after another and a failing drive does not stop the next', async () => {
    const student = await createStudent();
    await createDrive(22 * HOUR); // the older id is processed first and fails
    await createDrive(23 * HOUR);
    const error = quietLogger().error;
    const failure = Object.assign(new Error('mongodb://admin:hunter2@db.example.com'), { name: 'MongoNetworkError' });
    const original = notificationService.selectEligiblePool;
    jest.spyOn(notificationService, 'selectEligiblePool').mockImplementationOnce(() => Promise.reject(failure));
    jest.spyOn(notificationService, 'selectEligiblePool').mockImplementation(original);

    const result = await reminders.sendClosingSoonReminders(now);

    expect(result).toEqual({ drives: 2, notified: 1 });
    expect(await Notification.countDocuments({ userId: student._id })).toBe(1);
    const logged = error.mock.calls.map((call) => call.map(String).join(' ')).join(' ');
    expect(logged).toContain('MongoNetworkError');
    expect(logged).not.toContain('hunter2');
  });
});

describe('sendChoiceDeadlineReminders (D141, D240)', () => {
  it('notifies a student with two fulltime offers and a deadline in 20 hours, once', async () => {
    const student = await createStudent();
    const deadline = at(20 * HOUR);
    await createChoiceOffers(student, deadline);

    const first = await reminders.sendChoiceDeadlineReminders(now);
    const again = await reminders.sendChoiceDeadlineReminders(at(10 * MINUTE));

    expect(first).toEqual({ students: 1, notified: 1 });
    expect(again.notified).toBe(0);
    const stored = await Notification.find({ userId: student._id }).lean();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ type: 'offer_choice_deadline' });
    expect(stored[0].data).toEqual({ kind: 'deadline_near', choiceDeadline: deadline.toISOString() });
    // 2026-11-21T02:00:00Z is 07:30 in IST.
    expect(stored[0].message).toBe(
      'Your offer choice deadline is 21/11/2026, 07:30 IST. If you do not choose, the offer with the earliest joining date is applied.'
    );
  });

  it('includes a deadline in exactly 24 hours and excludes one exactly now', async () => {
    const [edge, atNow] = await Promise.all([createStudent(), createStudent()]);
    await createChoiceOffers(edge, at(24 * HOUR));
    await createChoiceOffers(atNow, now);

    await reminders.sendChoiceDeadlineReminders(now);

    expect(await recipientsOf(deadlineFilter)).toEqual(ids(edge));
  });

  it('notifies nobody for a far or past deadline, a final offer, a single offer, an internship pair or a repeat', async () => {
    const [far, past, final, single, internship, repeat] = await Promise.all(
      Array.from({ length: 6 }, () => createStudent())
    );
    const soon = at(20 * HOUR);
    await createChoiceOffers(far, at(30 * HOUR));
    await createChoiceOffers(past, at(-HOUR));
    await createChoiceOffers(final, soon, [{ isFinal: true }, { isFinal: false }]);
    await createChoiceOffers(single, soon, [{}]);
    await createChoiceOffers(internship, soon, [{}, { type: 'internship' }]);
    await createChoiceOffers(repeat, soon);
    await Notification.create({
      userId: repeat._id,
      type: 'offer_choice_deadline',
      message: 'Earlier reminder',
      data: { kind: 'deadline_near', choiceDeadline: soon.toISOString() },
    });

    const result = await reminders.sendChoiceDeadlineReminders(now);

    expect(result.notified).toBe(0);
    expect(await Notification.countDocuments()).toBe(1);
  });

  it('ignores declined offers: a pair where one offer is Declined is not a choice', async () => {
    const student = await createStudent();
    await createChoiceOffers(student, at(20 * HOUR), [{}, { status: 'Declined' }]);

    expect((await reminders.sendChoiceDeadlineReminders(now)).notified).toBe(0);
  });

  it('reminds again when the deadline changes', async () => {
    const student = await createStudent();
    await createChoiceOffers(student, at(20 * HOUR));
    await reminders.sendChoiceDeadlineReminders(now);

    const changed = at(22 * HOUR);
    await Offer.updateMany({ studentId: student._id }, { $set: { choiceDeadline: changed } });
    const next = await reminders.sendChoiceDeadlineReminders(at(HOUR));

    expect(next.notified).toBe(1);
    const stored = await Notification.find({ userId: student._id }).sort({ _id: 1 }).lean();
    expect(stored.map((n) => n.data.choiceDeadline)).toEqual([at(20 * HOUR).toISOString(), changed.toISOString()]);
  });

  it('asks for the full choice set only when one offer carries the deadline in the window', async () => {
    const [pair, partner] = await Promise.all([createStudent(), createStudent()]);
    await createChoiceOffers(pair, at(20 * HOUR));
    await createChoiceOffers(partner, at(20 * HOUR), [{}, { choiceDeadline: undefined }]);
    const choiceSet = jest.spyOn(offerChoice, 'getChoiceSet');

    const result = await reminders.sendChoiceDeadlineReminders(now);

    expect(choiceSet).toHaveBeenCalledTimes(1);
    expect(choiceSet).toHaveBeenCalledWith(String(partner._id).toLowerCase());
    expect(result.notified).toBe(2);
    expect(await recipientsOf(deadlineFilter)).toEqual(ids(pair, partner));
  });
});

describe('mail (D239, D244)', () => {
  beforeEach(() => {
    transport = { sendMail: jest.fn().mockResolvedValue({}) };
    mailService.setTransportForTests(transport);
  });

  it('sends exactly one email per recipient for closing soon and for deadline near, none to pcms.demo', async () => {
    const [a, b, demo] = await Promise.all([
      createStudent(),
      createStudent(),
      createStudent({ user: { email: 'student1@pcms.demo' } }),
    ]);
    const drive = await createDrive(23 * HOUR);

    await reminders.sendClosingSoonReminders(now);
    const closing = await sentMails();
    expect(closing.map((mail) => mail.to).sort()).toEqual([a.email, b.email].sort());
    expect(closing.every((mail) => mail.subject === 'PCMS: Registration closing')).toBe(true);
    expect(closing[0].text).toContain(`/drives/${drive._id}`);
    expect(closing[0].text).toContain('21/11/2026, 10:30 IST');
    expect(await Notification.countDocuments({ userId: demo._id })).toBe(1);

    transport.sendMail.mockClear();
    await createChoiceOffers(a, at(20 * HOUR));
    await createChoiceOffers(demo, at(20 * HOUR));
    await reminders.sendChoiceDeadlineReminders(now);
    const deadline = await sentMails();
    expect(deadline.map((mail) => mail.to)).toEqual([a.email]);
    expect(deadline[0].subject).toBe('PCMS: Choose your offer');
    expect(await Notification.countDocuments({ userId: demo._id, type: 'offer_choice_deadline' })).toBe(1);

    // A second run sends no further mail.
    transport.sendMail.mockClear();
    await reminders.runReminders(now);
    expect(await sentMails()).toHaveLength(0);
  });

  it('a transport that rejects does not stop the run or the other notifications', async () => {
    const error = quietLogger().error;
    const failure = Object.assign(new Error('550 mailbox refused'), { name: 'SmtpError' });
    transport.sendMail.mockRejectedValue(failure);
    // A student with two active offers is blocked from normal drives (rule 5), so the offers belong to a third one.
    const [a, b, chooser] = await Promise.all([createStudent(), createStudent(), createStudent()]);
    await createDrive(23 * HOUR);
    await createChoiceOffers(chooser, at(20 * HOUR));

    const result = await reminders.runReminders(now);
    await mailService.flushMailQueueForTests();

    expect(result.closingSoon).toEqual({ drives: 1, notified: 2 });
    expect(result.choiceDeadline).toEqual({ students: 1, notified: 1 });
    expect(await recipientsOf({ type: 'registration_closing' })).toEqual(ids(a, b));
    expect(await recipientsOf(deadlineFilter)).toEqual(ids(chooser));
    expect(error).toHaveBeenCalledWith('Mail send failed:', 'SmtpError');
  });
});

describe('runReminders (D125, D240)', () => {
  it('returns both results', async () => {
    expect(await reminders.runReminders(now)).toEqual({
      closingSoon: { drives: 0, notified: 0 },
      choiceDeadline: { students: 0, notified: 0 },
    });
  });

  it('logs a failure inside sendClosingSoonReminders by name only and still runs the choice reminders', async () => {
    const error = quietLogger().error;
    const secret = 'mongodb://admin:hunter2@db.example.com/pcms';
    jest
      .spyOn(reminders, 'sendClosingSoonReminders')
      .mockRejectedValueOnce(Object.assign(new Error(secret), { name: 'MongoNetworkError' }));
    const student = await createStudent();
    await createChoiceOffers(student, at(20 * HOUR));

    const result = await reminders.runReminders(now);

    expect(result.closingSoon).toEqual({ drives: 0, notified: 0 });
    expect(result.choiceDeadline).toEqual({ students: 1, notified: 1 });
    expect(error).toHaveBeenCalledTimes(1);
    const logged = error.mock.calls[0].map(String).join(' ');
    expect(logged).toContain('MongoNetworkError');
    expect(logged).not.toContain('hunter2');
    expect(error.mock.calls[0].some((arg) => arg instanceof Error)).toBe(false);
  });

  it('logs a failure inside sendChoiceDeadlineReminders by name only and keeps the closing result', async () => {
    const error = quietLogger().error;
    jest
      .spyOn(reminders, 'sendChoiceDeadlineReminders')
      .mockRejectedValueOnce(Object.assign(new Error('secret text'), { name: 'MongoError' }));
    await createStudent();
    await createDrive(23 * HOUR);

    const result = await reminders.runReminders(now);

    expect(result.closingSoon).toEqual({ drives: 1, notified: 1 });
    expect(result.choiceDeadline).toEqual({ students: 0, notified: 0 });
    expect(error.mock.calls[0].map(String).join(' ')).toContain('MongoError');
    expect(error.mock.calls[0].map(String).join(' ')).not.toContain('secret text');
  });

  it('passes now to both functions', async () => {
    const closing = jest.spyOn(reminders, 'sendClosingSoonReminders').mockResolvedValue({ drives: 0, notified: 0 });
    const choice = jest.spyOn(reminders, 'sendChoiceDeadlineReminders').mockResolvedValue({ students: 0, notified: 0 });

    await reminders.runReminders(now);

    expect(closing).toHaveBeenCalledWith(now);
    expect(choice).toHaveBeenCalledWith(now);
  });

  it('uses a 24 hour window that is a constant, not a policy value', () => {
    expect(reminders.REMINDER_WINDOW_MS).toBe(24 * HOUR);
    expect(reminders.RECIPIENTS_MAX).toBe(500);
  });
});

describe('reminder job (D89, D95, D240)', () => {
  // The three-task registration outside test is asserted in jobs.test.js.
  it('startJobs returns [] in the test environment and the schedule is hourly at minute 0', () => {
    expect(startJobs()).toEqual([]);
    expect(REMINDER_SCHEDULE).toBe('0 * * * *');
  });

  it('calls runReminders with the given time and returns its result', async () => {
    const result = { closingSoon: { drives: 0, notified: 0 }, choiceDeadline: { students: 0, notified: 0 } };
    const run = jest.spyOn(reminders, 'runReminders').mockResolvedValue(result);

    expect(await runReminderJob(now)).toBe(result);
    expect(run).toHaveBeenCalledWith(now);
  });

  it('a thrown error does not escape and only its name is logged', async () => {
    const error = quietLogger().error;
    jest
      .spyOn(reminders, 'runReminders')
      .mockRejectedValueOnce(Object.assign(new Error('mongodb://admin:hunter2@db'), { name: 'MongoNetworkError' }));

    await expect(runReminderJob(now)).resolves.toBeNull();

    expect(error).toHaveBeenCalledTimes(1);
    const logged = error.mock.calls[0].map(String).join(' ');
    expect(logged).toContain('MongoNetworkError');
    expect(logged).not.toContain('hunter2');
  });

  it('logs a count only when something was sent', async () => {
    const info = quietLogger().info;
    jest
      .spyOn(reminders, 'runReminders')
      .mockResolvedValueOnce({ closingSoon: { drives: 1, notified: 3 }, choiceDeadline: { students: 1, notified: 1 } })
      .mockResolvedValueOnce({ closingSoon: { drives: 0, notified: 0 }, choiceDeadline: { students: 0, notified: 0 } });

    await runReminderJob(now);
    await runReminderJob(now);

    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0].join(' ')).toContain('4');
  });
});