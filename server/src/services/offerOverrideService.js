// Day 6: staff override of a fallback decision (D144, D161). Exception to OFFER_TRANSITIONS.
const Offer = require('../models/Offer');
const AuditLog = require('../models/AuditLog');
const { loadOfferForStaff } = require('./offerService');
const offerChoiceService = require('./offerChoiceService');
const { getSystemUserId } = require('./systemUser');
const { audit } = require('./auditService');
const notificationService = require('./notificationService');
const { toOfferDto } = require('./offerDto');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { conflict } = require('../utils/AppError');
const logger = require('../utils/logger');

const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const CHOICE_TYPES = offerChoiceService.CHOICE_TYPES;
const CHOICE_STATUSES = offerChoiceService.CHOICE_STATUSES;
const FALLBACK_NOTE = offerChoiceService.FALLBACK_NOTE;
const REVERT_NOTE = 'Override reverted';

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

async function safeResolveExpiredChoices(studentId, now) {
  try {
    // Call through the module object so tests can replace resolveExpiredChoices (D156).
    await offerChoiceService.resolveExpiredChoices({ studentId, now });
  } catch (err) {
    logger.error(`resolveExpiredChoices failed: ${(err && err.name) || 'Error'}`);
  }
}

function lastHistory(offer) {
  const history = offer.history || [];
  return history.length > 0 ? history[history.length - 1] : null;
}

function restoreStatusFromHistory(offer) {
  const history = offer.history || [];
  if (history.length < 2) return null;
  const previous = history[history.length - 2];
  if (!previous || !CHOICE_STATUSES.includes(previous.status)) return null;
  return previous.status;
}

async function listAllOfferDtos(studentId) {
  const offers = await Offer.find({ studentId }).sort({ createdAt: -1, _id: -1 }).lean();
  return offers.map(toOfferDto);
}

async function override({ user, offerId, reason, now = new Date() }) {
  let { offer: target } = await loadOfferForStaff(user, offerId, now);

  await safeResolveExpiredChoices(target.studentId, now);

  target = await Offer.findById(target._id).lean();
  if (!target) throw conflict('The offer changed in the meantime. Reload it and try again.');

  const systemUserId = await getSystemUserId();
  const last = lastHistory(target);
  if (
    target.status !== 'Declined' ||
    !last ||
    last.status !== 'Declined' ||
    !sameId(last.by, systemUserId) ||
    last.note !== FALLBACK_NOTE
  ) {
    throw conflict(
      'Override is only allowed for an offer declined by the system fallback'
    );
  }

  const finals = await Offer.find({
    studentId: target.studentId,
    type: { $in: [...CHOICE_TYPES] },
    status: { $in: [...CHOICE_STATUSES] },
    isFinal: true,
  }).lean();
  if (finals.length !== 1) {
    throw conflict('Override needs exactly one current final offer for the student');
  }
  const finalOffer = finals[0];

  const fallbackAudits = await AuditLog.find({
    action: AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED,
    entityId: finalOffer._id,
  }).lean();
  const hasTargetInFallback = fallbackAudits.some((entry) => {
    const declined = (entry.after && entry.after.declinedOfferIds) || [];
    return declined.some((id) => sameId(id, target._id));
  });
  if (!hasTargetInFallback) {
    throw conflict('Override is only allowed when the final offer came from the system fallback');
  }

  const restoreStatus = restoreStatusFromHistory(target);
  if (!restoreStatus) {
    throw conflict('Override cannot restore this offer: its previous status is missing or invalid');
  }

  const previousFinalStatus = finalOffer.status;
  const declineEntry = {
    status: 'Declined',
    by: user.id,
    at: now,
    note: reason,
  };

  const declinedFinal = await Offer.findOneAndUpdate(
    { _id: finalOffer._id, status: previousFinalStatus, isFinal: true },
    {
      $set: { status: 'Declined', isFinal: false },
      $unset: { choiceDeadline: 1 },
      $push: { history: declineEntry },
    },
    UPDATE_OPTIONS
  ).lean();
  if (!declinedFinal) {
    throw conflict('The final offer changed in the meantime. Reload it and try again.');
  }

  const restoreEntry = {
    status: restoreStatus,
    by: user.id,
    at: now,
    note: `Override: ${reason}`,
  };

  // D161: this is the only place where a Declined offer is reopened; intended exception to OFFER_TRANSITIONS.
  const restored = await Offer.findOneAndUpdate(
    { _id: target._id, status: 'Declined', isFinal: false },
    {
      $set: { status: restoreStatus, isFinal: true },
      $push: { history: restoreEntry },
    },
    UPDATE_OPTIONS
  ).lean();

  if (!restored) {
    await Offer.findOneAndUpdate(
      { _id: finalOffer._id, status: 'Declined', isFinal: false },
      {
        $set: { status: previousFinalStatus, isFinal: true },
        $push: {
          history: {
            status: previousFinalStatus,
            by: user.id,
            at: now,
            note: REVERT_NOTE,
          },
        },
      },
      UPDATE_OPTIONS
    );
    throw conflict('The target offer changed in the meantime. The final offer was left unchanged.');
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.OFFER_OVERRIDDEN,
    entityType: 'Offer',
    entityId: declinedFinal._id,
    driveId: declinedFinal.driveId,
    before: { status: previousFinalStatus, isFinal: true },
    after: { status: 'Declined', isFinal: false },
    reason,
  });
  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.OFFER_OVERRIDDEN,
    entityType: 'Offer',
    entityId: restored._id,
    driveId: restored.driveId,
    before: { status: 'Declined', isFinal: false },
    after: { status: restoreStatus, isFinal: true },
    reason,
  });

  const label = restored.role || 'the role';
  await notificationService.runTrigger(() =>
    notificationService.notify([String(restored.studentId)], {
      type: 'result',
      message: `The placement cell changed your final offer to ${label}. Reason recorded.`,
      data: { offerId: restored._id, driveId: restored.driveId },
    })
  );

  // Do not call syncChoiceDeadline (D161).
  return { offers: await listAllOfferDtos(restored.studentId) };
}

module.exports = { override };
