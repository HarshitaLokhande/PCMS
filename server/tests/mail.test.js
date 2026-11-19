// Day 9, prompt 3: email through Nodemailer (D239, D125, NOT-3, EXT-4). No test opens a network connection.
const request = require('supertest');
const app = require('../src/app');
const config = require('../src/config/env');
const User = require('../src/models/User');
const Department = require('../src/models/Department');
const Category = require('../src/models/Category');
const Programme = require('../src/models/Programme');
const Session = require('../src/models/Session');
const Company = require('../src/models/Company');
const Drive = require('../src/models/Drive');
const StudentProfile = require('../src/models/StudentProfile');
const Notification = require('../src/models/Notification');
const logger = require('../src/utils/logger');
const { resetLoginLimiterForTests } = require('../src/middleware/rateLimiters');
const { seedDefaultPolicy, _resetPolicyCacheForTests } = require('../src/services/policyService');
const notificationService = require('../src/services/notificationService');
const mailService = require('../src/services/mailService');
const { createUser, authHeader } = require('./helpers/auth');
const {
  oid,
  buildUser,
  buildDepartment,
  buildCategory,
  buildProgramme,
  buildSession,
  buildCompany,
  buildDrive,
  buildStudentProfile,
} = require('./helpers/builders');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MAIL_FROM = 'PCMS <no-reply@pcms.test>';
const FOOTER = 'You get this email because you have an account at PCMS.';
const ORIGIN = 'http://localhost:5173';

const NON_EMAIL_TYPES = [
  'application_received',
  'review_pending',
  'queue_status',
  'assignment',
  'criteria_unlocked',
  'debarment_set',
];

const SUBJECTS = {
  drive_new: 'PCMS: New drive for you',
  registration_closing: 'PCMS: Registration closing',
  shortlist: 'PCMS: You are shortlisted',
  result: 'PCMS: Result update',
  interview_scheduled: 'PCMS: Interview scheduled',
  offer_choice_deadline: 'PCMS: Choose your offer',
  offer_fallback_applied: 'PCMS: Offer decision applied',
};

let transport;
let captured;

const flush = () => mailService.flushMailQueueForTests();
const sentMails = async () => {
  await flush();
  return transport.sendMail.mock.calls.map((call) => call[0]);
};
const message = 'Something happened in the placement cell';
const notifyType = (users, type, data) =>
  notificationService.notify(
    users.map((user) => user._id),
    { type, message, ...(data ? { data } : {}) }
  );

// Collects everything written through the logger or the console.
function captureOutput() {
  const spies = [
    jest.spyOn(logger, 'info'),
    jest.spyOn(logger, 'warn'),
    jest.spyOn(logger, 'error'),
    jest.spyOn(console, 'log').mockImplementation(() => {}),
    jest.spyOn(console, 'info').mockImplementation(() => {}),
    jest.spyOn(console, 'warn').mockImplementation(() => {}),
    jest.spyOn(console, 'error').mockImplementation(() => {}),
  ];
  return () => JSON.stringify(spies.flatMap((spy) => spy.mock.calls.map((call) => call.map(String))));
}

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
    Notification.init(),
  ]);
});

beforeEach(() => {
  resetLoginLimiterForTests();
  _resetPolicyCacheForTests();
  mailService.resetMailForTests();
  mailService.setSendGapMsForTests(0);
  transport = { sendMail: jest.fn().mockResolvedValue({}) };
  mailService.setTransportForTests(transport);
  captured = captureOutput();
});

afterEach(() => {
  mailService.resetMailForTests();
  jest.restoreAllMocks();
});

describe('config (D239)', () => {
  const MAIL_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'NODE_ENV'];
  const FULL = {
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '2525',
    SMTP_USER: 'user',
    SMTP_PASS: 'pass',
    MAIL_FROM: 'PCMS <no-reply@pcms.test>',
    NODE_ENV: 'development',
  };

  function loadConfig(env) {
    const saved = Object.fromEntries(MAIL_KEYS.map((key) => [key, process.env[key]]));
    try {
      for (const key of MAIL_KEYS) process.env[key] = env[key] ?? '';
      let loaded;
      jest.isolateModules(() => {
        loaded = require('../src/config/env');
      });
      return loaded;
    } finally {
      for (const key of MAIL_KEYS) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    }
  }

  it('is enabled only when the four required values are set and NODE_ENV is not test', () => {
    expect(loadConfig(FULL).mail.enabled).toBe(true);
    expect(loadConfig({ ...FULL, NODE_ENV: 'production' }).mail.enabled).toBe(true);
    expect(loadConfig({ ...FULL, NODE_ENV: 'test' }).mail.enabled).toBe(false);
  });

  it.each(['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'])('is disabled without %s and the start does not abort', (key) => {
    const loaded = loadConfig({ ...FULL, [key]: '' });
    expect(loaded.mail.enabled).toBe(false);
  });

  it('defaults the port to 2525 and never aborts on a bad port', () => {
    expect(loadConfig({ ...FULL, SMTP_PORT: '' }).mail.port).toBe(2525);
    expect(loadConfig({ ...FULL, SMTP_PORT: 'abc' }).mail.port).toBe(2525);
    expect(loadConfig({ ...FULL, SMTP_PORT: '587' }).mail.port).toBe(587);
  });

  it('is disabled in the test run itself, and nothing is sent without an injected transport', async () => {
    expect(config.mail.enabled).toBe(false);
    mailService.resetMailForTests();
    expect(mailService.isEnabled()).toBe(false);

    const user = await createUser();
    expect(await mailService.sendMail({ to: user.email, subject: 'PCMS: x', text: 'y' })).toBe(false);
    expect(mailService.enqueueMail([{ to: user.email, subject: 'PCMS: x', text: 'y' }])).toBe(0);
    await notifyType([user], 'drive_new');
    await flush();
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it('builds the transport options: STARTTLS on 2525 and 587, implicit TLS on 465', () => {
    const base = { host: 'smtp.example.test', user: 'u', pass: 'p' };
    for (const port of [2525, 587]) {
      const options = mailService.buildTransportOptions({ ...base, port });
      expect(options).toMatchObject({ host: base.host, port, secure: false, requireTLS: true });
    }
    const tls = mailService.buildTransportOptions({ ...base, port: 465 });
    expect(tls).toMatchObject({ port: 465, secure: true, requireTLS: false });
    expect(tls.auth).toEqual({ user: 'u', pass: 'p' });
    expect(tls).toMatchObject({ connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  });
});

describe('one message per recipient', () => {
  it('sends one plain-text mail per user with a single "to", no cc, bcc or html', async () => {
    const users = await Promise.all([createUser(), createUser(), createUser()]);

    await notifyType(users, 'drive_new', { driveId: oid() });
    const mails = await sentMails();

    expect(transport.sendMail).toHaveBeenCalledTimes(3);
    expect(mails.map((mail) => mail.to).sort()).toEqual(users.map((user) => user.email).sort());
    for (const mail of mails) {
      expect(typeof mail.to).toBe('string');
      expect(mail.from).toBe(MAIL_FROM);
      expect(Object.keys(mail).sort()).toEqual(['from', 'subject', 'text', 'to']);
      expect(mail).not.toHaveProperty('cc');
      expect(mail).not.toHaveProperty('bcc');
      expect(mail).not.toHaveProperty('html');
      expect(mail).not.toHaveProperty('replyTo');
    }
  });

  it('refuses a recipient that is not exactly one address', async () => {
    for (const to of ['a@b.com,c@d.com', 'a@b.com;c@d.com', 'a@b.com\nbcc: c@d.com', 'nobody', '', null, ['a@b.com']]) {
      expect(await mailService.sendMail({ to, subject: 'PCMS: x', text: 'y' })).toBe(false);
    }
    expect(await mailService.sendMail({ to: 'a@b.com', subject: 'PCMS: x\nBcc: c@d.com', text: 'y' })).toBe(false);
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(await mailService.sendMail({ to: 'a@b.com', subject: 'PCMS: x', text: 'y' })).toBe(true);
  });
});

describe('types (D239)', () => {
  it('lists exactly the seven email types and freezes the list', () => {
    expect([...mailService.EMAIL_TYPES].sort()).toEqual(Object.keys(SUBJECTS).sort());
    expect(Object.isFrozen(mailService.EMAIL_TYPES)).toBe(true);
  });

  it.each(Object.keys(SUBJECTS))('%s sends one mail', async (type) => {
    const user = await createUser();
    await notifyType([user], type);
    const mails = await sentMails();
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(SUBJECTS[type]);
  });

  it.each(NON_EMAIL_TYPES)('%s sends nothing but the notification exists', async (type) => {
    const user = await createUser();
    expect(await notifyType([user], type)).toBe(1);
    expect(await sentMails()).toHaveLength(0);
    expect(await Notification.countDocuments({ userId: user._id, type })).toBe(1);
  });

  it('buildNotificationMail returns null for other types', () => {
    for (const type of NON_EMAIL_TYPES) {
      expect(mailService.buildNotificationMail({ type, message, clientOrigin: ORIGIN })).toBeNull();
    }
    expect(mailService.buildNotificationMail({ type: 'unknown', message, clientOrigin: ORIGIN })).toBeNull();
  });
});

describe('recipients and limits', () => {
  it('sends nothing to inactive users or users without an email', async () => {
    const [active, inactive] = await Promise.all([createUser(), createUser({ active: false })]);
    const noEmail = await User.collection.insertOne({
      name: 'No Email',
      passwordHash: 'x',
      role: 'student',
      active: true,
    });

    await notificationService.notify([active._id, inactive._id, noEmail.insertedId], { type: 'result', message });
    const mails = await sentMails();

    expect(mails.map((mail) => mail.to)).toEqual([active.email]);
    expect(await Notification.countDocuments()).toBe(3);
  });

  it('keeps at most 100 recipients per event', async () => {
    const docs = Array.from({ length: 120 }, () => buildUser());
    const created = await User.insertMany(docs);

    const result = await notificationService.notify(
      created.map((user) => user._id),
      { type: 'drive_new', message }
    );
    await flush();

    expect(result).toBe(120);
    expect(await Notification.countDocuments()).toBe(120);
    expect(transport.sendMail).toHaveBeenCalledTimes(100);
    expect(logger.warn).toHaveBeenCalledWith('Email recipients cut to the limit of one event');
  });

  it('stops at 250 messages a day per process and logs the limit once', async () => {
    for (let i = 0; i < 250; i += 1) {
      expect(await mailService.sendMail({ to: `student${i}@college.edu`, subject: 'PCMS: x', text: 'y' })).toBe(true);
    }
    expect(await mailService.sendMail({ to: 'one@college.edu', subject: 'PCMS: x', text: 'y' })).toBe(false);
    expect(await mailService.sendMail({ to: 'two@college.edu', subject: 'PCMS: x', text: 'y' })).toBe(false);

    expect(transport.sendMail).toHaveBeenCalledTimes(250);
    expect(logger.warn.mock.calls.filter((call) => /daily limit/.test(call[0]))).toHaveLength(1);
  });

  it('the test helper sets the daily counter, and a new UTC day starts again', async () => {
    mailService.setDailyCountForTests(250);
    expect(await mailService.sendMail({ to: 'a@college.edu', subject: 'PCMS: x', text: 'y' })).toBe(false);

    jest.useFakeTimers({ now: new Date(Date.now() + DAY + HOUR), doNotFake: ['setTimeout', 'setImmediate', 'nextTick'] });
    try {
      expect(await mailService.sendMail({ to: 'a@college.edu', subject: 'PCMS: x', text: 'y' })).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('content', () => {
  it.each(Object.keys(SUBJECTS))('%s has the subject, the message, one link and the footer', (type) => {
    const driveId = String(oid());
    const mail = mailService.buildNotificationMail({ type, message, data: { driveId }, clientOrigin: ORIGIN });

    expect(mail.subject).toBe(SUBJECTS[type]);
    const expectedLink = {
      drive_new: `${ORIGIN}/drives/${driveId}`,
      registration_closing: `${ORIGIN}/drives/${driveId}`,
      shortlist: `${ORIGIN}/drives/${driveId}`,
      result: `${ORIGIN}/drives/${driveId}`,
      interview_scheduled: `${ORIGIN}/interview-status`,
      offer_choice_deadline: `${ORIGIN}/offers`,
      offer_fallback_applied: `${ORIGIN}/offers`,
    }[type];
    expect(mail.text).toBe(`${message}\n\n${expectedLink}\n\n${FOOTER}`);
  });

  it('falls back to /notifications without a usable drive id and uses the first CLIENT_URL origin', () => {
    const mail = mailService.buildNotificationMail({
      type: 'drive_new',
      message,
      data: { driveId: 'not an id/../..' },
      clientOrigin: 'https://pcms.example.edu/app/, http://localhost:5173',
    });
    expect(mail.text).toBe(`${message}\n\nhttps://pcms.example.edu/notifications\n\n${FOOTER}`);
    expect(
      mailService.buildNotificationMail({ type: 'result', message, clientOrigin: 'http://localhost:5173' }).text
    ).toContain('http://localhost:5173/notifications');
  });

  it('a queued drive_new mail has the drive link, the message, the footer and nothing else personal', async () => {
    const user = await createUser();
    const driveId = oid();

    await notifyType([user], 'drive_new', { driveId });
    const [mail] = await sentMails();

    expect(mail.text).toContain(`${ORIGIN}/drives/${driveId}`);
    expect(mail.text).toBe(`${message}\n\n${ORIGIN}/drives/${driveId}\n\n${FOOTER}`);
    expect(mail.text).not.toContain(user.name);
    expect(mail.text).not.toContain(user.email);
    expect(mail.subject).not.toContain(user.name);
  });

  it('builds the reset mail with the fragment link (D237)', () => {
    const token = 'a'.repeat(64);
    const mail = mailService.buildResetMail({ token, clientOrigin: `${ORIGIN}, https://other.example` });
    expect(mail.subject).toBe('PCMS: reset your password');
    expect(mail.text).toContain(`${ORIGIN}/reset-password#token=${token}`);
    expect(mail.text).toContain(
      'The link works once and expires in 30 minutes. If you did not ask for this, ignore this email.'
    );
    expect(mail.text.endsWith(FOOTER)).toBe(true);
    expect(mail.text).not.toContain('other.example');
  });
});

describe('failure isolation (D125, D239)', () => {
  let admin;
  let student;
  let programme;
  let session;
  let company;

  const currentDates = () => {
    const now = Date.now();
    return {
      registrationOpensAt: new Date(now - HOUR),
      registrationClosesAt: new Date(now + 2 * DAY),
      driveDate: new Date(now + 5 * DAY),
    };
  };

  beforeEach(async () => {
    await seedDefaultPolicy();
    const [dept, cat] = await Promise.all([Department.create(buildDepartment()), Category.create(buildCategory())]);
    programme = await Programme.create(
      buildProgramme({ departmentId: dept._id, categoryId: cat._id, durationSemesters: 4 })
    );
    session = await Session.create(buildSession({ eligibleBatches: [2027] }));
    company = await Company.create(buildCompany({ name: 'Infosys' }));
    admin = await createUser({ role: 'admin' });
    student = await createUser({ departmentId: dept._id, categoryId: cat._id });
    await StudentProfile.create(
      buildStudentProfile({
        userId: student._id,
        programmeId: programme._id,
        departmentId: dept._id,
        categoryId: cat._id,
        batch: 2027,
        completedSemesters: 2,
        cgpa: 8.2,
        verified: true,
        declaration: { sessionId: session._id, choice: 'agree', at: new Date('2026-08-01T00:00:00Z') },
      })
    );
  });

  const createDraft = () =>
    Drive.create(
      buildDrive({
        companyId: company._id,
        sessionId: session._id,
        createdBy: admin._id,
        roleTitle: 'Engineer',
        dates: currentDates(),
        targets: [
          {
            departmentId: programme.departmentId,
            programmeId: programme._id,
            categoryId: programme.categoryId,
            yearOfPassing: 2027,
            minCgpa: 7,
          },
        ],
      })
    );

  const publish = (drive) => request(app).post(`/api/drives/${drive._id}/publish`).set(authHeader(admin)).send({});

  it('a rejecting transport changes nothing: publish returns 200, the notification exists, nothing personal is logged', async () => {
    const failure = new Error(`550 mailbox ${student.email} refused: Infosys Engineer`);
    failure.name = 'SmtpError';
    transport.sendMail.mockRejectedValue(failure);
    const drive = await createDraft();

    const res = await publish(drive);
    await flush();

    expect(res.status).toBe(200);
    expect(res.body.data.drive.status).toBe('Open');
    expect(await Notification.countDocuments({ userId: student._id, type: 'drive_new' })).toBe(1);
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith('Mail send failed:', 'SmtpError');

    const output = captured();
    expect(output).not.toContain(student.email);
    expect(output).not.toContain('New drive for you');
    expect(output).not.toContain('Infosys');
    expect(output).not.toContain('Register by');
  });

  it('a transport that throws synchronously is also contained', async () => {
    transport.sendMail.mockImplementation(() => {
      throw new TypeError(`bad ${student.email}`);
    });
    const user = await createUser();

    expect(await notifyType([user], 'result')).toBe(1);
    await flush();

    expect(logger.error).toHaveBeenCalledWith('Mail send failed:', 'TypeError');
    expect(captured()).not.toContain(user.email);
  });

  it('a failing user lookup is logged by error name and notify still returns the count', async () => {
    jest.spyOn(User, 'find').mockImplementation(() => {
      const err = new Error(`down ${student.email}`);
      err.name = 'MongoError';
      throw err;
    });

    expect(await notifyType([student], 'drive_new')).toBe(1);

    expect(logger.error).toHaveBeenCalledWith('Notification email failed:', 'MongoError');
    expect(await Notification.countDocuments()).toBe(1);
    expect(captured()).not.toContain(student.email);
  });

  it('a transport that never answers does not block notify', async () => {
    transport.sendMail.mockReturnValue(new Promise(() => {}));
    const user = await createUser();

    expect(await notifyType([user], 'result')).toBe(1);
    await new Promise((resolve) => setImmediate(resolve));
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
  });
});

describe('queue', () => {
  const messagesFor = (count) =>
    Array.from({ length: count }, (_, i) => ({ to: `student${i}@college.edu`, subject: 'PCMS: x', text: `t${i}` }));

  it('sends one at a time and in order', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const order = [];
    transport.sendMail.mockImplementation(async (mail) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      order.push(mail.to);
      inFlight -= 1;
    });
    const messages = messagesFor(12);

    expect(mailService.enqueueMail(messages)).toBe(12);
    await flush();

    expect(maxInFlight).toBe(1);
    expect(order).toEqual(messages.map((entry) => entry.to));
  });

  it('keeps a gap between sends when the gap is set', async () => {
    mailService.setSendGapMsForTests(40);
    const times = [];
    transport.sendMail.mockImplementation(async () => {
      times.push(Date.now());
    });

    mailService.enqueueMail(messagesFor(3));
    await flush();

    expect(times).toHaveLength(3);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(35);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(35);
  });

  it('drops messages above 500 with a fixed log phrase', async () => {
    mailService.setDailyCountForTests(-1000); // keep the daily cap of 250 out of this check
    expect(mailService.enqueueMail(messagesFor(501))).toBe(500);
    await flush();

    expect(transport.sendMail).toHaveBeenCalledTimes(500);
    expect(logger.warn).toHaveBeenCalledWith('Mail queue is full; some emails were dropped');
    expect(captured()).not.toContain('college.edu');
  });

  it('flush resolves at once for an empty queue and enqueue does nothing when mail is disabled', async () => {
    await flush();
    mailService.resetMailForTests();
    expect(mailService.enqueueMail(messagesFor(2))).toBe(0);
    await flush();
    expect(transport.sendMail).not.toHaveBeenCalled();
  });

  it('keeps working after a failed send', async () => {
    transport.sendMail.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({});

    mailService.enqueueMail(messagesFor(3));
    await flush();

    expect(transport.sendMail).toHaveBeenCalledTimes(3);
  });
});

describe('demo addresses (D244)', () => {
  const send = (to) => mailService.sendMail({ to, subject: 'PCMS: x', text: 'y' });

  it('never passes a pcms.demo address to the transport, does not use the daily count and logs nothing', async () => {
    expect(await send('student1@pcms.demo')).toBe(false);

    // 250 skipped messages leave the whole daily allowance for a normal address.
    for (let i = 0; i < 250; i += 1) expect(await send(`student${i}@pcms.demo`)).toBe(false);
    expect(await send('real.student@college.edu')).toBe(true);

    expect(transport.sendMail).toHaveBeenCalledTimes(1);
    expect(transport.sendMail.mock.calls[0][0].to).toBe('real.student@college.edu');
    expect(captured()).toBe('[]');
  });

  it('skips a demo address in the queue worker and still sends the normal one', async () => {
    const messages = ['student1@pcms.demo', 'real.student@college.edu'].map((to) => ({
      to,
      subject: 'PCMS: x',
      text: 'y',
    }));
    expect(mailService.enqueueMail(messages)).toBe(2);
    const mails = await sentMails();

    expect(mails.map((mail) => mail.to)).toEqual(['real.student@college.edu']);
    expect(captured()).toBe('[]');
  });

  it('sends the same message to a normal address', async () => {
    expect(await send('student1@college.edu')).toBe(true);
    expect(transport.sendMail).toHaveBeenCalledTimes(1);
  });

  it('ignores case in the domain and does not skip a lookalike domain', async () => {
    for (const to of ['student1@PCMS.DEMO', 'student1@Pcms.Demo']) expect(await send(to)).toBe(false);
    for (const to of ['student1@pcms.demo.example.com', 'student1@mypcms.demo', 'pcms.demo@college.edu']) {
      expect(await send(to)).toBe(true);
    }
    expect(transport.sendMail).toHaveBeenCalledTimes(3);
    expect(mailService.SKIPPED_DOMAINS).toEqual(['pcms.demo']);
    expect(Object.isFrozen(mailService.SKIPPED_DOMAINS)).toBe(true);
  });
});
