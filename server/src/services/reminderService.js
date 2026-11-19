// D240: reminders for "registration closing soon" and "offer choice deadline near" (NOT-2, NOT-3).
// They are presentation, not rules, so there is no request-time check; only the hourly job triggers them.
// Every function takes the time as a parameter (now = new Date()) and sends through notificationService.notify,
// which never throws and queues the emails (D125, D239). Only error names are logged.
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const Application = require('../models/Application');
const Offer = require('../models/Offer');
const User = require('../models/User');
const notificationService = require('./notificationService');
const offerChoice = require('./offerChoiceService');
const { formatIst } = require('../utils/formatIst');
const logger = require('../utils/logger');

// D240: how far ahead a reminder looks. This is a presentation value, not a policy setting (AGENTS rule 3).
const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;
const RECIPIENTS_MAX = 500;
const KIND_CLOSING_SOON = 'closing_soon';
const KIND_DEADLINE_NEAR = 'deadline_near';

const idKey = (id) => String(id).toLowerCase();

const fit = (text) => {
  const value = String(text).trim();
  const max = notificationService.MESSAGE_MAX;
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
};

const errorName = (err) => (err && err.name) || 'Error';

// One drive: the shared eligible pool, minus applicants, minus people already reminded, active users only.
async function remindDrive(drive, now) {
  const pool = await notificationService.selectEligiblePool(drive, now);
  if (pool.length === 0) return 0;

  const [applied, reminded] = await Promise.all([
    Application.distinct('studentId', { driveId: drive._id, studentId: { $in: pool } }),
    notificationService.userIdsWithClosingReminder(drive, pool),
  ]);
  const excluded = new Set([...applied, ...reminded].map(idKey));
  const candidates = pool.filter((userId) => !excluded.has(idKey(userId)));
  if (candidates.length === 0) return 0;

  // The cut to 500 happens after every exclusion, in a fixed order, so the rest are reached by the next run.
  const recipients = await User.find({ _id: { $in: candidates }, active: true })
    .select('_id')
    .sort({ _id: 1 })
    .limit(RECIPIENTS_MAX)
    .lean();
  if (recipients.length === 0) return 0;

  const company = await Company.findById(drive.companyId).select('name').lean();
  const companyName = company ? company.name : 'a company';
  const roleTitle = drive.roleTitle || 'a role';
  return notificationService.notify(
    recipients.map((user) => String(user._id)),
    {
      type: 'registration_closing',
      message: fit(
        `Registration for ${companyName}, ${roleTitle} closes on ${formatIst(drive.dates.registrationClosesAt)}. Apply before then.`
      ),
      data: { driveId: drive._id, kind: KIND_CLOSING_SOON },
    }
  );
}

// Open drives whose registration closes after now and at most 24 hours later (D240).
async function sendClosingSoonReminders(now = new Date()) {
  const until = new Date(now.getTime() + REMINDER_WINDOW_MS);
  const drives = await Drive.find({
    status: 'Open',
    'dates.registrationClosesAt': { $gt: now, $lte: until },
  })
    .sort({ _id: 1 })
    .lean();

  let notified = 0;
  for (const drive of drives) {
    try {
      notified += await remindDrive(drive, now);
    } catch (err) {
      logger.error(`Closing reminder failed: ${errorName(err)}`);
    }
  }
  return { drives: drives.length, notified };
}

const earliest = (offers) => new Date(Math.min(...offers.map((offer) => new Date(offer.choiceDeadline).getTime())));

// Students with two or more choice-set offers, none final, whose deadline is in the next 24 hours (D141, D240).
async function sendChoiceDeadlineReminders(now = new Date()) {
  const until = new Date(now.getTime() + REMINDER_WINDOW_MS);
  const offers = await Offer.find({
    type: { $in: [...offerChoice.CHOICE_TYPES] },
    status: { $in: [...offerChoice.CHOICE_STATUSES] },
    choiceDeadline: { $gt: now, $lte: until },
  })
    .select('studentId isFinal choiceDeadline')
    .lean();

  const byStudent = new Map();
  for (const offer of offers) {
    const key = idKey(offer.studentId);
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key).push(offer);
  }

  const due = [];
  for (const [studentId, group] of byStudent) {
    if (group.some((offer) => offer.isFinal === true)) continue;
    if (group.length < 2) {
      // One offer carries the deadline in the window: only the full choice set can say whether a choice is pending.
      const set = await offerChoice.getChoiceSet(studentId);
      if (set.length < 2 || set.some((offer) => offer.isFinal === true)) continue;
    }
    due.push({ studentId, choiceDeadline: earliest(group).toISOString() });
  }
  if (due.length === 0) return { students: 0, notified: 0 };

  const sent = new Set(
    await notificationService.deadlineReminderKeys(
      due.map((entry) => entry.studentId),
      due.map((entry) => entry.choiceDeadline)
    )
  );

  let notified = 0;
  for (const { studentId, choiceDeadline } of due) {
    if (sent.has(`${studentId}|${choiceDeadline}`)) continue;
    notified += await notificationService.notify([studentId], {
      type: 'offer_choice_deadline',
      message: fit(
        `Your offer choice deadline is ${formatIst(choiceDeadline)}. If you do not choose, the offer with the earliest joining date is applied.`
      ),
      data: { kind: KIND_DEADLINE_NEAR, choiceDeadline },
    });
  }
  return { students: due.length, notified };
}

// Each reminder runs in its own try and catch, so one failure never stops the other (D125).
// The functions are called through the exports object so a test can replace them.
async function runReminders(now = new Date()) {
  let closingSoon = { drives: 0, notified: 0 };
  let choiceDeadline = { students: 0, notified: 0 };
  try {
    closingSoon = await module.exports.sendClosingSoonReminders(now);
  } catch (err) {
    logger.error(`Closing reminders failed: ${errorName(err)}`);
  }
  try {
    choiceDeadline = await module.exports.sendChoiceDeadlineReminders(now);
  } catch (err) {
    logger.error(`Choice deadline reminders failed: ${errorName(err)}`);
  }
  return { closingSoon, choiceDeadline };
}

module.exports = {
  REMINDER_WINDOW_MS,
  RECIPIENTS_MAX,
  sendClosingSoonReminders,
  sendChoiceDeadlineReminders,
  runReminders,
};
