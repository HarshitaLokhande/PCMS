jest.mock('node-cron', () => ({
  schedule: jest.fn(() => ({ stop: jest.fn() })),
}));

const Drive = require('../src/models/Drive');
const AuditLog = require('../src/models/AuditLog');
const logger = require('../src/utils/logger');
const lifecycle = require('../src/services/driveLifecycleService');
const { AUDIT_ACTIONS } = require('../src/utils/auditActions');
const { runRegistrationClose } = require('../src/jobs/registrationCloseJob');
const { buildDrive } = require('./helpers/builders');

const now = new Date('2026-11-20T11:30:00.000Z');
const datesClosingAt = (registrationClosesAt) => ({
  registrationOpensAt: new Date('2026-11-18T04:30:00.000Z'),
  registrationClosesAt,
  driveDate: new Date('2026-11-25T04:30:00.000Z'),
});
const createOpenDrive = (registrationClosesAt) =>
  Drive.create(
    buildDrive({
      status: 'Open',
      criteriaLocked: true,
      publishedAt: new Date('2026-11-18T04:30:00.000Z'),
      dates: datesClosingAt(registrationClosesAt),
    })
  );

// Loads the job module and its node-cron mock in a fresh module registry, so config.nodeEnv is read again.
function loadJobsWithNodeEnv(nodeEnv) {
  const saved = process.env.NODE_ENV;
  process.env.NODE_ENV = nodeEnv;
  let jobs;
  let cron;
  try {
    jest.isolateModules(() => {
      cron = require('node-cron');
      jobs = require('../src/jobs/registrationCloseJob');
    });
  } finally {
    process.env.NODE_ENV = saved;
  }
  cron.schedule.mockClear();
  return { jobs, cron };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('runRegistrationClose (D85, D89)', () => {
  it('closes an expired drive, returns the count and logs it', async () => {
    const info = jest.spyOn(logger, 'info');
    const expired = await createOpenDrive(new Date('2026-11-20T11:00:00.000Z'));
    const future = await createOpenDrive(new Date('2026-11-21T11:30:00.000Z'));

    expect(await runRegistrationClose(now)).toBe(1);

    expect((await Drive.findById(expired._id)).status).toBe('Closed');
    expect((await Drive.findById(future._id)).status).toBe('Open');
    expect(await AuditLog.countDocuments({ action: AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, entityId: expired._id })).toBe(1);
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0].join(' ')).toContain('1');
  });

  it('returns 0 and logs nothing when no drive has expired', async () => {
    const info = jest.spyOn(logger, 'info');
    await createOpenDrive(new Date('2026-11-21T11:30:00.000Z'));

    expect(await runRegistrationClose(now)).toBe(0);
    expect(info).not.toHaveBeenCalled();
  });

  it('passes the given time to closeExpiredDrives', async () => {
    const sweep = jest.spyOn(lifecycle, 'closeExpiredDrives').mockResolvedValueOnce(0);

    await runRegistrationClose(now);
    expect(sweep).toHaveBeenCalledWith(now);
  });

  it('returns 0 without throwing when closeExpiredDrives fails, and logs the error name only', async () => {
    const secret = 'connect failed mongodb://admin:hunter2@db.example.com/pcms';
    const failure = new Error(secret);
    failure.name = 'MongoNetworkError';
    jest.spyOn(lifecycle, 'closeExpiredDrives').mockRejectedValueOnce(failure);
    const error = jest.spyOn(logger, 'error');

    await expect(runRegistrationClose(now)).resolves.toBe(0);

    expect(error).toHaveBeenCalledTimes(1);
    const logged = error.mock.calls[0].map(String).join(' ');
    expect(logged).toContain('MongoNetworkError');
    expect(logged).not.toContain(secret);
    expect(logged).not.toContain('hunter2');
    expect(error.mock.calls[0].some((arg) => arg instanceof Error)).toBe(false);
  });
});

describe('startJobs and stopJobs (D89)', () => {
  // Updated for Day 6: startJobs also registers the offer-fallback job (D89, D95).
  // Updated for Day 9 (prompt 4): startJobs also registers the hourly reminders job (D240); the cron task
  // count went from 2 to 3 (see the three "toHaveBeenCalledTimes"/"toHaveLength" values below).
  it('schedules registration-close and offer-fallback every 5 minutes and reminders every hour outside test, and a second call does not schedule again', async () => {
    const { jobs, cron } = loadJobsWithNodeEnv('production');

    const tasks = jobs.startJobs();
    expect(cron.schedule).toHaveBeenCalledTimes(3);
    expect(cron.schedule.mock.calls[0][0]).toBe('*/5 * * * *');
    expect(cron.schedule.mock.calls[1][0]).toBe('*/5 * * * *');
    expect(cron.schedule.mock.calls[2][0]).toBe('0 * * * *');
    expect(cron.schedule.mock.calls[0][2]).toMatchObject({ name: 'registration-close', noOverlap: true });
    expect(cron.schedule.mock.calls[1][2]).toMatchObject({ name: 'offer-fallback', noOverlap: true });
    expect(cron.schedule.mock.calls[2][2]).toMatchObject({ name: 'reminders', noOverlap: true });
    expect(tasks).toHaveLength(3);

    const again = jobs.startJobs();
    expect(cron.schedule).toHaveBeenCalledTimes(3);
    expect(again).toEqual(tasks);

    await jobs.stopJobs();
  });

  it('schedules nothing when NODE_ENV is test', () => {
    const { jobs, cron } = loadJobsWithNodeEnv('test');

    expect(jobs.startJobs()).toEqual([]);
    expect(cron.schedule).not.toHaveBeenCalled();
  });

  it('stopJobs stops the tasks, and startJobs can schedule again afterwards', async () => {
    const { jobs, cron } = loadJobsWithNodeEnv('production');

    const started = jobs.startJobs();
    expect(started).toHaveLength(3);
    await jobs.stopJobs();
    expect(started[0].stop).toHaveBeenCalledTimes(1);
    expect(started[1].stop).toHaveBeenCalledTimes(1);
    expect(started[2].stop).toHaveBeenCalledTimes(1);

    await jobs.stopJobs();
    expect(started[0].stop).toHaveBeenCalledTimes(1);

    jobs.startJobs();
    expect(cron.schedule).toHaveBeenCalledTimes(6);
    await jobs.stopJobs();
  });
});
