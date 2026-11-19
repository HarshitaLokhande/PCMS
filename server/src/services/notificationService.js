// D125: the only place that creates or reads notifications. Never cached; a user reads only their own (NOT-4).
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const Company = require('../models/Company');
const Application = require('../models/Application');
const { NOTIFICATION_TYPES } = require('../models/enums');
const { evaluateForStudents, idKey } = require('./evaluationService');
const { STATUS } = require('./rulesEngine');
const logger = require('../utils/logger');
const config = require('../config/env');
const mailService = require('./mailService');
const { notFound } = require('../utils/AppError');
const emitter = require('../sockets/emitter');

const MESSAGE_MAX = 300;
const DATA_MAX_KEYS = 10;

const IST_FORMAT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const formatIst = (date) => `${IST_FORMAT.format(date)} IST`;

// Messages carry user text (company names, review reasons), so they are cut to the allowed length.
const fitMessage = (text) => {
  const value = String(text).trim();
  return value.length <= MESSAGE_MAX ? value : `${value.slice(0, MESSAGE_MAX - 1)}…`;
};

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

function toData(data) {
  if (data === undefined) return undefined;
  if (!isPlainObject(data) || Object.keys(data).length > DATA_MAX_KEYS) {
    throw new TypeError('Notification data must be a small plain object');
  }
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, value instanceof mongoose.Types.ObjectId ? String(value) : value])
  );
}

const logFailure = (err) => logger.error('Notification failed:', (err && err.name) || 'Error');

// D239: at most this many emails for one notification event.
const EMAIL_RECIPIENTS_MAX = 100;

// D239: one plain-text email per active recipient with an address, queued and never awaited.
// A failure here is logged by error name only and never changes what notify returns (D125).
async function queueEmails(userIds, { type, message, data }) {
  if (!mailService.EMAIL_TYPES.includes(type) || !mailService.isEnabled()) return;
  try {
    const users = await User.find({ _id: { $in: userIds }, active: true, email: { $exists: true, $ne: '' } })
      .select('email')
      .sort({ _id: 1 })
      .limit(EMAIL_RECIPIENTS_MAX + 1)
      .lean();
    if (users.length > EMAIL_RECIPIENTS_MAX) logger.warn('Email recipients cut to the limit of one event');

    const messages = [];
    for (const user of users.slice(0, EMAIL_RECIPIENTS_MAX)) {
      const mail = mailService.buildNotificationMail({ type, message, data, clientOrigin: config.clientUrl });
      if (mail) messages.push({ to: user.email, subject: mail.subject, text: mail.text });
    }
    mailService.enqueueMail(messages);
  } catch (err) {
    logger.error('Notification email failed:', (err && err.name) || 'Error');
  }
}

// Returns the number of notifications created; never throws (D125).
async function notify(userIds, { type, message, data } = {}) {
  try {
    if (!NOTIFICATION_TYPES.includes(type)) throw new TypeError('Unknown notification type');
    const text = typeof message === 'string' ? message.trim() : '';
    if (text.length < 1 || text.length > MESSAGE_MAX) throw new TypeError('Notification message must be 1 to 300 characters');
    const payload = toData(data);

    const ids = [...new Set((userIds || []).filter((id) => mongoose.isObjectIdOrHexString(id)).map(idKey))];
    if (ids.length === 0) return 0;
    const created = await Notification.insertMany(
      ids.map((userId) => ({ userId, type, message: text, ...(payload ? { data: payload } : {}) }))
    );
    if (created.length > 0) {
      emitter.safely(() => emitter.emitNotificationNew(ids, type));
      await queueEmails(ids, { type, message: text, data: payload });
    }
    return created.length;
  } catch (err) {
    logFailure(err);
    return 0;
  }
}

// Runs a trigger so that its failure can never fail the action that caused it (D125).
async function runTrigger(trigger) {
  try {
    return await trigger();
  } catch (err) {
    logFailure(err);
    return 0;
  }
}

function toNotificationDto(notification) {
  return {
    id: notification._id,
    type: notification.type,
    message: notification.message,
    data: notification.data ?? null,
    read: notification.read,
    createdAt: notification.createdAt,
  };
}

async function listMine(actor, query) {
  const { page, limit, unread } = query;
  const filter = { userId: actor.id };
  if (unread !== undefined) filter.read = !unread;
  const [notifications, total] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
  ]);
  return { items: notifications.map(toNotificationDto), meta: { page, limit, total } };
}

async function unreadCount(actor) {
  return { count: await Notification.countDocuments({ userId: actor.id, read: false }) };
}

// Another user's notification gives the same 404 as an unknown id.
async function markRead(id, actor) {
  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId: actor.id },
    { $set: { read: true } },
    { returnDocument: 'after' }
  ).lean();
  if (!notification) throw notFound('Notification not found');
  return toNotificationDto(notification);
}

async function markAllRead(actor) {
  const result = await Notification.updateMany({ userId: actor.id, read: false }, { $set: { read: true } });
  return { updated: result.modifiedCount };
}

// D26: active POs of the snapshot's department and, when the PO has a category, the same category.
async function poRecipientsFor(snapshotLike) {
  if (!snapshotLike || snapshotLike.departmentId == null) return [];
  const categoryMatch = [{ categoryId: null }];
  if (snapshotLike.categoryId != null) categoryMatch.push({ categoryId: snapshotLike.categoryId });
  const users = await User.find({
    role: 'po',
    active: true,
    departmentId: snapshotLike.departmentId,
    $or: categoryMatch,
  })
    .select('_id')
    .lean();
  return users.map((user) => String(user._id));
}

async function companyNameOf(drive) {
  const company = await Company.findById(drive.companyId).select('name').lean();
  return company ? company.name : 'a company';
}

// D119, D126: every student of a target's programme and batch whose engine result is not NotEligible.
// The pool the publish trigger and the reminders (D240) share: user ids as lowercase strings.
// Reads the database; does not filter inactive users (the callers decide that).
async function selectEligiblePool(drive, now = new Date()) {
  const targets = drive.targets || [];
  if (targets.length === 0) return [];
  const profiles = await StudentProfile.find({
    $or: targets.map((target) => ({ programmeId: target.programmeId, batch: target.yearOfPassing })),
  })
    .select('userId')
    .lean();
  if (profiles.length === 0) return [];

  const results = await evaluateForStudents(
    drive,
    profiles.map((profile) => profile.userId),
    now
  );
  return [...results.entries()]
    .filter(([, evaluation]) => evaluation.result.status !== STATUS.NOT_ELIGIBLE)
    .map(([userId]) => userId);
}

async function notifyEligiblePool(drive, now = new Date()) {
  return runTrigger(async () => {
    const recipients = await selectEligiblePool(drive, now);
    if (recipients.length === 0) return 0;
    const companyName = await companyNameOf(drive);
    return notify(recipients, {
      type: 'drive_new',
      message: fitMessage(
        `New drive: ${companyName}, ${drive.roleTitle}. Register by ${formatIst(drive.dates.registrationClosesAt)}`
      ),
      data: { driveId: drive._id },
    });
  });
}

// D240: who already got the "closing soon" reminder of a drive (one query). Only these are read by the reminders.
async function userIdsWithClosingReminder(drive, userIds) {
  const found = await Notification.distinct('userId', {
    type: 'registration_closing',
    userId: { $in: userIds },
    'data.driveId': String(drive._id),
    'data.kind': 'closing_soon',
  });
  return found.map(idKey);
}

// D240: "studentId|deadline ISO" keys of the deadline_near reminders already sent (one query).
async function deadlineReminderKeys(userIds, deadlineIsoList) {
  const found = await Notification.find({
    type: 'offer_choice_deadline',
    userId: { $in: userIds },
    'data.kind': 'deadline_near',
    'data.choiceDeadline': { $in: deadlineIsoList },
  })
    .select('userId data.choiceDeadline')
    .lean();
  return found.map((entry) => `${idKey(entry.userId)}|${entry.data.choiceDeadline}`);
}

async function notifyApplicants(drive, type, buildMessage) {
  return runTrigger(async () => {
    const [studentIds, companyName] = await Promise.all([
      Application.distinct('studentId', { driveId: drive._id }),
      companyNameOf(drive),
    ]);
    if (studentIds.length === 0) return 0;
    return notify(
      studentIds.map(String),
      { type, message: fitMessage(buildMessage(companyName)), data: { driveId: drive._id } }
    );
  });
}

const notifyCriteriaUnlocked = (drive) =>
  notifyApplicants(drive, 'criteria_unlocked', (companyName) => `Criteria were unlocked for ${companyName}`);

const notifyRegistrationReopened = (drive) =>
  notifyApplicants(
    drive,
    'registration_closing',
    (companyName) =>
      `Registration was reopened for ${companyName} until ${formatIst(drive.dates.registrationClosesAt)}`
  );

// B.1, D126: the student hears that the application arrived; a held one also goes to the POs in scope.
async function notifyApplicationReceived(application, drive) {
  return runTrigger(async () => {
    const held = application.review && application.review.status === 'Pending';
    const snapshot = application.profileSnapshot || {};
    const [companyName, poIds] = await Promise.all([
      companyNameOf(drive),
      held ? poRecipientsFor(snapshot) : [],
    ]);
    const sent = await notify([String(application.studentId)], {
      type: 'application_received',
      message: fitMessage(
        held
          ? `Your application to ${companyName} is held for review`
          : `Your application to ${companyName} was received`
      ),
      data: { driveId: drive._id, applicationId: application._id },
    });
    if (!held) return sent;
    return (
      sent +
      (await notify(poIds, {
        type: 'review_pending',
        message: fitMessage(`Review needed: ${snapshot.name || 'A student'} applied to ${companyName}`),
        data: { applicationId: application._id },
      }))
    );
  });
}

async function notifyReviewDecision(application, drive, { decision, reason }) {
  return runTrigger(async () => {
    const companyName = await companyNameOf(drive);
    return notify([String(application.studentId)], {
      type: 'result',
      message: fitMessage(
        decision === 'approve'
          ? `Your application to ${companyName} was approved on review`
          : `Your application to ${companyName} was rejected on review: ${reason}`
      ),
      data: { driveId: drive._id, applicationId: application._id },
    });
  });
}

// D149: Shortlisted → shortlist; Rejected / Selected → result; InRound sends none.
async function notifyApplicationResult(application, drive, status) {
  if (status === 'InRound') return 0;
  if (status !== 'Shortlisted' && status !== 'Rejected' && status !== 'Selected') return 0;
  const companyName = await companyNameOf(drive);
  const roleTitle = drive.roleTitle || 'a role';
  if (status === 'Shortlisted') {
    return notify([String(application.studentId)], {
      type: 'shortlist',
      message: fitMessage(`You were shortlisted for ${companyName}, ${roleTitle}`),
      data: { driveId: drive._id, applicationId: application._id },
    });
  }
  if (status === 'Selected') {
    return notify([String(application.studentId)], {
      type: 'result',
      message: fitMessage(`You were selected for ${companyName}, ${roleTitle}`),
      data: { driveId: drive._id, applicationId: application._id },
    });
  }
  return notify([String(application.studentId)], {
    type: 'result',
    message: fitMessage(`Your application to ${companyName} for ${roleTitle} was rejected`),
    data: { driveId: drive._id, applicationId: application._id },
  });
}

const OFFER_STATUS_MESSAGES = Object.freeze({
  OfferLetterReceived: (companyName, role) => `Offer letter received for ${companyName}, ${role}`,
  Accepted: (companyName, role) => `Your offer from ${companyName} for ${role} was marked Accepted`,
  Declined: (companyName, role) => `Your offer from ${companyName} for ${role} was declined`,
  CancelledByCompany: (companyName, role) =>
    `Your offer from ${companyName} for ${role} was cancelled by the company`,
});

// D149: OfferLetterReceived (and other staff offer changes) → result. Failures never fail the action (D125).
async function notifyOfferStatus(offer, drive, status) {
  const build = OFFER_STATUS_MESSAGES[status];
  if (!build) return 0;
  const companyName = await companyNameOf(drive);
  const role = offer.role || drive.roleTitle || 'a role';
  return notify([String(offer.studentId)], {
    type: 'result',
    message: fitMessage(build(companyName, role)),
    data: { driveId: drive._id, offerId: offer._id, applicationId: offer.applicationId },
  });
}

module.exports = {
  MESSAGE_MAX,
  notify,
  runTrigger,
  listMine,
  unreadCount,
  markRead,
  markAllRead,
  poRecipientsFor,
  selectEligiblePool,
  userIdsWithClosingReminder,
  deadlineReminderKeys,
  notifyEligiblePool,
  notifyCriteriaUnlocked,
  notifyRegistrationReopened,
  notifyApplicationReceived,
  notifyReviewDecision,
  notifyApplicationResult,
  notifyOfferStatus,
};
