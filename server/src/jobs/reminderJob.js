// D240, D89, D95: reminders every hour. Started from startJobs (index.js only). The service is called through its
// module object so a test can replace it; a failure is logged by error name only and never thrown.
const reminderService = require('../services/reminderService');
const logger = require('../utils/logger');

const REMINDER_SCHEDULE = '0 * * * *';

async function runReminderJob(now = new Date()) {
  try {
    const result = await reminderService.runReminders(now);
    const sent = ((result && result.closingSoon && result.closingSoon.notified) || 0) +
      ((result && result.choiceDeadline && result.choiceDeadline.notified) || 0);
    if (sent > 0) logger.info(`Reminder job sent ${sent} notification(s)`);
    return result;
  } catch (err) {
    logger.error(`Reminder job failed: ${(err && err.name) || 'Error'}`);
    return null;
  }
}

module.exports = { REMINDER_SCHEDULE, runReminderJob };
