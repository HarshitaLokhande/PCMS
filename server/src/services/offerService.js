// Day 6: select creates the offer; staff and student offer status changes (D139, D140, D28).
// Choice deadline hooks (D153) and lazy resolve before mutations (D143, D156).
const Application = require('../models/Application');
const Drive = require('../models/Drive');
const Offer = require('../models/Offer');
const { audit } = require('./auditService');
const { closeIfExpired } = require('./driveLifecycleService');
const { canRecordResults } = require('./applicationAccess');
const { toStaffListItem } = require('./applicationService');
const { toOfferDto } = require('./offerDto');
const offerChoice = require('./offerChoiceService');
const notificationService = require('./notificationService');
const { APPLICATION_TRANSITIONS, OFFER_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const DUPLICATE_KEY = 11000;
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const CHANGED_MEANWHILE = 'The application changed in the meantime. Reload it and try again.';
const OFFER_CHANGED_MEANWHILE = 'The offer changed in the meantime. Reload it and try again.';
const HELD = 'A held application cannot be changed until the review is decided';
const REVERT_NOTE = 'Selection reverted: the offer could not be saved';
const DUPLICATE_OFFER = 'An offer already exists for this student and drive';
const REASON_REQUIRED = 'A reason of 5 to 500 characters is required';
const JOINING_REQUIRED = 'A joining date is required for OfferLetterReceived';
const INTERNSHIP_DATES = 'An internship offer needs both startDate and endDate, with endDate after startDate';
const NO_DATES_FOR_TYPE = 'startDate and endDate are only allowed for internship offers';

const STAFF_LIST_PROJECTION =
  'studentId driveId targetIndex status review eligibilityResult appliedAt profileSnapshot.name profileSnapshot.email profileSnapshot.enrollmentNo profileSnapshot.programmeId profileSnapshot.batch profileSnapshot.cgpa profileSnapshot.tenthPercent profileSnapshot.twelfthPercent profileSnapshot.activeBacklogs profileSnapshot.verified profileSnapshot.departmentId profileSnapshot.categoryId';

const isCoordinator = (user) => user && user.role === 'coordinator';
const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

async function safeSyncChoiceDeadline(studentId, now, options) {
  try {
    await offerChoice.syncChoiceDeadline(studentId, now, options);
  } catch (err) {
    logger.error(`syncChoiceDeadline failed: ${(err && err.name) || 'Error'}`);
  }
}

async function safeResolveExpiredChoices(studentId, now) {
  try {
    await offerChoice.resolveExpiredChoices({ studentId, now });
  } catch (err) {
    logger.error(`resolveExpiredChoices failed: ${(err && err.name) || 'Error'}`);
  }
}

async function revertSelection(applicationId, previousStatus, actorId, now) {
  return Application.findOneAndUpdate(
    { _id: applicationId, status: 'Selected' },
    {
      $set: { status: previousStatus },
      $push: {
        statusHistory: { status: previousStatus, by: actorId, at: now, note: REVERT_NOTE },
      },
    },
    UPDATE_OPTIONS
  ).lean();
}

async function select({ user, applicationId, body, now = new Date() }) {
  const application = await Application.findById(applicationId).lean();
  if (!application) {
    if (isCoordinator(user)) throw forbidden('You are not assigned to this drive for this task');
    throw notFound('Application not found');
  }

  const drive = await closeIfExpired(application.driveId, now);
  if (!drive) {
    if (isCoordinator(user)) throw forbidden('You are not assigned to this drive for this task');
    throw notFound('Drive not found');
  }

  await canRecordResults(user, application, drive);

  if (drive.status !== 'InProgress') throw conflict('Selecting needs an InProgress drive');
  if (application.review && application.review.status === 'Pending') throw conflict(HELD);
  assertTransition(APPLICATION_TRANSITIONS, application.status, 'Selected', 'application');

  const { type, role, packageLpa, startDate, endDate, note } = body;
  if (type === 'internship') {
    if (!startDate || !endDate || !(endDate > startDate)) throw badRequest(INTERNSHIP_DATES);
  } else if (startDate != null || endDate != null) {
    throw badRequest(NO_DATES_FOR_TYPE);
  }

  const text = note ? note : undefined;
  const historyEntry = { status: 'Selected', by: user.id, at: now, ...(text ? { note: text } : {}) };
  const previousStatus = application.status;

  const updated = await Application.findOneAndUpdate(
    {
      _id: application._id,
      status: application.status,
      'review.status': { $ne: 'Pending' },
    },
    { $set: { status: 'Selected' }, $push: { statusHistory: historyEntry } },
    UPDATE_OPTIONS
  )
    .select(STAFF_LIST_PROJECTION)
    .lean();
  if (!updated) throw conflict(CHANGED_MEANWHILE);

  const offerRole = role != null && role !== '' ? role : drive.roleTitle;
  const offerPackage = packageLpa != null ? packageLpa : drive.packageLpa;
  let offer;
  try {
    offer = await Offer.create({
      studentId: application.studentId,
      driveId: application.driveId,
      applicationId: application._id,
      type,
      status: 'Selected',
      role: offerRole,
      packageLpa: offerPackage,
      ...(type === 'internship' ? { startDate, endDate } : {}),
      isFinal: false,
      recordedBy: user.id,
      history: [{ status: 'Selected', by: user.id, at: now, ...(text ? { note: text } : {}) }],
    });
  } catch (err) {
    await revertSelection(application._id, previousStatus, user.id, now);
    if (err && err.code === DUPLICATE_KEY) throw conflict(DUPLICATE_OFFER);
    throw err;
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: previousStatus },
    after: { status: 'Selected' },
    reason: text,
  });
  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.OFFER_STATUS_CHANGED,
    entityType: 'Offer',
    entityId: offer._id,
    driveId: offer.driveId,
    before: null,
    after: { status: 'Selected', type },
    reason: text,
  });

  await notificationService.runTrigger(() =>
    notificationService.notifyApplicationResult(updated, drive, 'Selected')
  );

  // D158: only select may reopen a final choice when a new offer joins the set.
  await safeSyncChoiceDeadline(application.studentId, now, { reopenAfterFinal: true });

  return { application: toStaffListItem(updated), offer: toOfferDto(offer) };
}

async function loadOfferForStaff(user, offerId, now) {
  const offer = await Offer.findById(offerId).lean();
  if (!offer) {
    if (isCoordinator(user)) throw forbidden('You are not assigned to this drive for this task');
    throw notFound('Offer not found');
  }

  const application = await Application.findById(offer.applicationId).lean();
  if (!application) {
    if (isCoordinator(user)) throw forbidden('You are not assigned to this drive for this task');
    throw notFound('Application not found');
  }

  const drive = await closeIfExpired(offer.driveId, now);
  if (!drive) {
    if (isCoordinator(user)) throw forbidden('You are not assigned to this drive for this task');
    throw notFound('Drive not found');
  }

  await canRecordResults(user, application, drive);
  return { offer, application, drive };
}

async function changeStatus({ user, offerId, body, now = new Date() }) {
  let { offer, drive } = await loadOfferForStaff(user, offerId, now);
  await safeResolveExpiredChoices(offer.studentId, now);

  const reloaded = await Offer.findById(offer._id).lean();
  if (!reloaded) {
    if (isCoordinator(user)) throw forbidden('You are not assigned to this drive for this task');
    throw notFound('Offer not found');
  }
  offer = reloaded;

  const { status, joiningDate, reason, note } = body;

  assertTransition(OFFER_TRANSITIONS, offer.status, status, 'offer');

  let nextJoiningDate = offer.joiningDate;
  if (status === 'OfferLetterReceived') {
    const date = joiningDate || offer.joiningDate;
    if (!date) throw badRequest(JOINING_REQUIRED);
    nextJoiningDate = joiningDate || offer.joiningDate;
  }

  if (status === 'Declined' || status === 'CancelledByCompany') {
    if (typeof reason !== 'string' || reason.length < 5 || reason.length > 500) {
      throw badRequest(REASON_REQUIRED);
    }
  }

  const historyNote = reason || note || undefined;
  const entry = {
    status,
    by: user.id,
    at: now,
    ...(historyNote ? { note: historyNote } : {}),
  };

  const setFields = { status };
  if (status === 'OfferLetterReceived') setFields.joiningDate = nextJoiningDate;
  // D155: cancelling also clears isFinal on that offer.
  if (status === 'CancelledByCompany') setFields.isFinal = false;

  const updated = await Offer.findOneAndUpdate(
    { _id: offer._id, status: offer.status },
    { $set: setFields, $push: { history: entry } },
    UPDATE_OPTIONS
  ).lean();
  if (!updated) throw conflict(OFFER_CHANGED_MEANWHILE);

  const auditAction =
    status === 'CancelledByCompany' ? AUDIT_ACTIONS.COMPANY_OFFER_CANCELLED : AUDIT_ACTIONS.OFFER_STATUS_CHANGED;
  await audit({
    actorId: user.id,
    action: auditAction,
    entityType: 'Offer',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: offer.status },
    after: { status: updated.status },
    reason: reason || note,
  });

  await notificationService.runTrigger(() => notificationService.notifyOfferStatus(updated, drive, status));

  if (status === 'Declined' || status === 'CancelledByCompany') {
    await safeSyncChoiceDeadline(updated.studentId, now);
  }

  return { offer: toOfferDto(updated) };
}

async function loadOwnOffer(user, offerId) {
  const offer = await Offer.findById(offerId).lean();
  if (!offer || !sameId(offer.studentId, user.id)) throw notFound('Offer not found');
  return offer;
}

async function transitionOwnOffer({ user, offerId, toStatus, note, now = new Date() }) {
  let offer = await loadOwnOffer(user, offerId);
  await safeResolveExpiredChoices(offer.studentId, now);
  offer = await loadOwnOffer(user, offerId);

  assertTransition(OFFER_TRANSITIONS, offer.status, toStatus, 'offer');

  const entry = {
    status: toStatus,
    by: user.id,
    at: now,
    ...(note ? { note } : {}),
  };

  const updated = await Offer.findOneAndUpdate(
    { _id: offer._id, status: offer.status },
    { $set: { status: toStatus }, $push: { history: entry } },
    UPDATE_OPTIONS
  ).lean();
  if (!updated) throw conflict(OFFER_CHANGED_MEANWHILE);

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.OFFER_STATUS_CHANGED,
    entityType: 'Offer',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: offer.status },
    after: { status: updated.status },
    reason: note,
  });

  if (toStatus === 'Declined') {
    await safeSyncChoiceDeadline(updated.studentId, now);
  }

  return { offer: toOfferDto(updated) };
}

async function accept({ user, offerId, body, now = new Date() }) {
  return transitionOwnOffer({
    user,
    offerId,
    toStatus: 'Accepted',
    note: body.note,
    now,
  });
}

async function decline({ user, offerId, body, now = new Date() }) {
  return transitionOwnOffer({
    user,
    offerId,
    toStatus: 'Declined',
    note: body.reason,
    now,
  });
}

module.exports = { select, changeStatus, accept, decline, loadOfferForStaff };
