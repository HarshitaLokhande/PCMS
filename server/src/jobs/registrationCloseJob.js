const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const driveLifecycle = require('../services/driveLifecycleService');
const { OFFER_FALLBACK_SCHEDULE, runOfferFallback } = require('./offerFallbackJob');

const { REMINDER_SCHEDULE, runReminderJob } = require('./reminderJob');

const REGISTRATION_CLOSE_SCHEDULE = '*/5 * * * *';

let tasks = [];

// D89: a failure is logged by error name only (messages can carry connection strings) and never thrown.
async function runRegistrationClose(now = new Date()) {
  try {
    const closed = await driveLifecycle.closeExpiredDrives(now);
    if (closed > 0) logger.info(`Registration close job closed ${closed} drive(s)`);
    return closed;
  } catch (err) {
    logger.error(`Registration close job failed: ${(err && err.name) || 'Error'}`);
    return 0;
  }
}

function startJobs() {
  if (config.nodeEnv === 'test') return [];
  if (tasks.length > 0) return [...tasks];
  tasks = [
    cron.schedule(REGISTRATION_CLOSE_SCHEDULE, () => runRegistrationClose(), {
      name: 'registration-close',
      noOverlap: true,
    }),
    cron.schedule(OFFER_FALLBACK_SCHEDULE, () => runOfferFallback(), {
      name: 'offer-fallback',
      noOverlap: true,
    }),
    cron.schedule(REMINDER_SCHEDULE, () => runReminderJob(), {
      name: 'reminders',
      noOverlap: true,
    }),
  ];
  return [...tasks];
}

async function stopJobs() {
  const running = tasks;
  tasks = [];
  await Promise.all(running.map((task) => task.stop()));
}

module.exports = { REGISTRATION_CLOSE_SCHEDULE, runRegistrationClose, startJobs, stopJobs };
