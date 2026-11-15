// Day 6: multi-offer choice deadline, choose, and earliest-joining-date fallback (D141–D143, D153–D156).
const Offer = require('../models/Offer');
const Application = require('../models/Application');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const StudentProfile = require('../models/StudentProfile');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');
const { getPolicy } = require('./policyService');
const { audit } = require('./auditService');
const { getSystemUserId } = require('./systemUser');
const { canViewStudent, scopeCovers, applicationScopeFor } = require('./studentScopeService');
const { findActiveAssignment, hasFunction } = require('./scopeService');
const {
  loadDriveViewer,
  canViewDrive,
  hiddenDriveError,
} = require('./driveAccess');
const { toOfferDto } = require('./offerDto');
const notificationService = require('./notificationService');
const { formatIst } = require('../utils/formatIst');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const CHOICE_TYPES = Object.freeze(['fulltime', 'ppo']);
const CHOICE_STATUSES = Object.freeze(['Selected', 'OfferLetterReceived', 'Accepted']);
const FALLBACK_NOTE = 'Not chosen: fallback to the earliest joining date';
const CHOOSE_NOTE = 'Not chosen';
const ALLOWED_FALLBACK = 'earliestJoiningDate';
const STUDENT_BATCH = 200;
const OFFER_READ_CAP = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const NO_CHOICE_PENDING = 'No choice is pending';

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
const idKey = (id) => String(id).toLowerCase();

function choiceSetFilter(studentId) {
  return {
    studentId,
    type: { $in: [...CHOICE_TYPES] },
    status: { $in: [...CHOICE_STATUSES] },
  };
}

async function getChoiceSet(studentId) {
  return Offer.find(choiceSetFilter(studentId)).lean();
}

function requireChoiceDeadlineDays(policy) {
  if (policy.offerChoiceDeadlineDays == null) {
    throw new Error('Missing policy setting offerChoiceDeadlineDays');
  }
  return policy.offerChoiceDeadlineDays;
}

function requireFallbackMode(policy) {
  if (policy.multiOfferFallback !== ALLOWED_FALLBACK) {
    throw new Error(`Unsupported multiOfferFallback: ${policy.multiOfferFallback}`);
  }
}

function earliestDeadline(offers) {
  return offers
    .filter((offer) => offer.choiceDeadline)
    .map((offer) => new Date(offer.choiceDeadline))
    .sort((a, b) => a - b)[0] || null;
}

async function notifyChoiceDeadline(studentId, deadline) {
  // D125, D160: failure is caught and logged by name; never fails the sync or resolve loop.
  await notificationService.runTrigger(() =>
    notificationService.notify([String(studentId)], {
      type: 'offer_choice_deadline',
      message: `You have more than one offer. Choose by ${formatIst(deadline)}.`,
      data: { choiceDeadline: deadline },
    })
  );
}

// D141, D153, D158: idempotent. Failure after a saved offer is logged by the caller (D153).
// reopenAfterFinal: only select may clear a final choice and start a fresh deadline.
async function syncChoiceDeadline(studentId, now = new Date(), { reopenAfterFinal = false } = {}) {
  const policy = await getPolicy();
  const days = requireChoiceDeadlineDays(policy);
  const set = await getChoiceSet(studentId);
  const ids = set.map((offer) => offer._id);

  if (set.length < 2) {
    if (ids.length > 0) {
      await Offer.updateMany({ _id: { $in: ids }, choiceDeadline: { $ne: null } }, { $unset: { choiceDeadline: 1 } });
    }
    return;
  }

  const hasFinal = set.some((offer) => offer.isFinal === true);
  const hasNonFinal = set.some((offer) => offer.isFinal !== true);

  if (hasFinal && hasNonFinal) {
    if (!reopenAfterFinal) return;
    const deadline = new Date(now.getTime() + days * DAY_MS);
    await Offer.updateMany(
      { _id: { $in: ids }, isFinal: true },
      { $set: { isFinal: false } }
    );
    await Offer.updateMany({ _id: { $in: ids } }, { $set: { choiceDeadline: deadline, isFinal: false } });
    await notifyChoiceDeadline(studentId, deadline);
    return;
  }

  const withDeadline = set.filter((offer) => offer.choiceDeadline != null);
  if (withDeadline.length > 0) {
    const deadline = earliestDeadline(withDeadline);
    const lackingIds = set.filter((offer) => offer.choiceDeadline == null).map((offer) => offer._id);
    if (lackingIds.length > 0) {
      await Offer.updateMany({ _id: { $in: lackingIds } }, { $set: { choiceDeadline: deadline } });
    }
    return;
  }

  const deadline = new Date(now.getTime() + days * DAY_MS);
  await Offer.updateMany({ _id: { $in: ids } }, { $set: { choiceDeadline: deadline } });
  await notifyChoiceDeadline(studentId, deadline);
}

function compareForFallback(a, b) {
  const aHas = a.joiningDate != null;
  const bHas = b.joiningDate != null;
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;
  if (aHas && bHas) {
    const byJoin = new Date(a.joiningDate) - new Date(b.joiningDate);
    if (byJoin !== 0) return byJoin;
  }
  const byCreated = new Date(a.createdAt) - new Date(b.createdAt);
  if (byCreated !== 0) return byCreated;
  return String(a._id) < String(b._id) ? -1 : String(a._id) > String(b._id) ? 1 : 0;
}

async function declineOfferAtomically({ offer, actorId, now, note }) {
  const entry = { status: 'Declined', by: actorId, at: now, note };
  return Offer.findOneAndUpdate(
    { _id: offer._id, status: offer.status },
    {
      $set: { status: 'Declined', isFinal: false },
      $unset: { choiceDeadline: 1 },
      $push: { history: entry },
    },
    UPDATE_OPTIONS
  ).lean();
}

async function auditDeclined(actorId, before, after, reason) {
  await audit({
    actorId,
    action: AUDIT_ACTIONS.OFFER_STATUS_CHANGED,
    entityType: 'Offer',
    entityId: after._id,
    driveId: after.driveId,
    before: { status: before.status },
    after: { status: after.status },
    reason,
  });
}

async function listAllOfferDtos(studentId) {
  const offers = await Offer.find({ studentId }).sort({ createdAt: -1, _id: -1 }).lean();
  return offers.map(toOfferDto);
}

// D142: student chooses one offer before the deadline.
async function choose({ user, offerId, now = new Date() }) {
  if (!user || user.role !== 'student') throw forbidden('You do not have permission to do this');

  await resolveExpiredChoices({ studentId: user.id, now });

  const offer = await Offer.findById(offerId).lean();
  if (!offer || !sameId(offer.studentId, user.id)) throw notFound('Offer not found');

  const set = await getChoiceSet(user.id);
  const inSet = set.some((item) => sameId(item._id, offer._id));
  if (!inSet) throw conflict('This offer is not in the choice set');

  const deadlineOk =
    set.length >= 2 && offer.choiceDeadline != null && new Date(offer.choiceDeadline) > now;
  if (!deadlineOk) throw conflict(NO_CHOICE_PENDING);

  const chosen = await Offer.findOneAndUpdate(
    {
      _id: offer._id,
      studentId: user.id,
      status: { $in: [...CHOICE_STATUSES] },
      isFinal: false,
      choiceDeadline: { $gt: now },
    },
    { $set: { isFinal: true }, $unset: { choiceDeadline: 1 } },
    UPDATE_OPTIONS
  ).lean();
  if (!chosen) throw conflict(NO_CHOICE_PENDING);

  // Concurrent choose of a different offer: only one final may remain (smaller _id wins).
  const rival = await Offer.findOne({
    studentId: user.id,
    _id: { $ne: chosen._id },
    type: { $in: [...CHOICE_TYPES] },
    status: { $in: [...CHOICE_STATUSES] },
    isFinal: true,
  }).lean();
  if (rival) {
    if (String(chosen._id) < String(rival._id)) {
      await Offer.findOneAndUpdate(
        { _id: rival._id, isFinal: true },
        { $set: { isFinal: false } },
        UPDATE_OPTIONS
      );
    } else {
      await Offer.findOneAndUpdate(
        { _id: chosen._id, isFinal: true },
        { $set: { isFinal: false } },
        UPDATE_OPTIONS
      );
      throw conflict(NO_CHOICE_PENDING);
    }
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.OFFER_CHOSEN,
    entityType: 'Offer',
    entityId: chosen._id,
    driveId: chosen.driveId,
    before: { isFinal: false },
    after: { isFinal: true },
  });

  const others = set.filter((item) => !sameId(item._id, chosen._id));
  for (const other of others) {
    const declined = await declineOfferAtomically({
      offer: other,
      actorId: user.id,
      now,
      note: CHOOSE_NOTE,
    });
    if (declined) {
      await auditDeclined(user.id, other, declined, CHOOSE_NOTE);
    } else {
      // Rival may already have declined this offer, or it was the cleared rival final.
      const current = await Offer.findById(other._id).lean();
      if (current && CHOICE_STATUSES.includes(current.status) && current.isFinal !== true) {
        const forced = await declineOfferAtomically({
          offer: current,
          actorId: user.id,
          now,
          note: CHOOSE_NOTE,
        });
        if (forced) await auditDeclined(user.id, current, forced, CHOOSE_NOTE);
      }
    }
  }

  await notificationService.runTrigger(() =>
    notificationService.notify([String(user.id)], {
      type: 'result',
      message: `You chose your offer for ${chosen.role || 'the role'}.`,
      data: { offerId: chosen._id, driveId: chosen.driveId },
    })
  );

  return { offers: await listAllOfferDtos(user.id) };
}

async function resolveOneStudent(studentId, now) {
  await syncChoiceDeadline(studentId, now);
  const set = await getChoiceSet(studentId);
  const expired = set.filter(
    (offer) =>
      offer.isFinal !== true &&
      offer.choiceDeadline != null &&
      new Date(offer.choiceDeadline) <= now
  );
  if (expired.length < 2) return false;

  const sorted = [...expired].sort(compareForFallback);
  const winner = sorted[0];

  const claimed = await Offer.findOneAndUpdate(
    {
      _id: winner._id,
      status: winner.status,
      isFinal: false,
      choiceDeadline: { $lte: now },
    },
    { $set: { isFinal: true }, $unset: { choiceDeadline: 1 } },
    UPDATE_OPTIONS
  ).lean();
  if (!claimed) return false;

  const systemUserId = await getSystemUserId();
  const declinedIds = [];
  const others = set.filter((offer) => !sameId(offer._id, claimed._id));
  for (const other of others) {
    const declined = await declineOfferAtomically({
      offer: other,
      actorId: systemUserId,
      now,
      note: FALLBACK_NOTE,
    });
    if (declined) {
      declinedIds.push(declined._id);
      await auditDeclined(systemUserId, other, declined, FALLBACK_NOTE);
    }
  }

  await audit({
    actorId: systemUserId,
    action: AUDIT_ACTIONS.OFFER_FALLBACK_APPLIED,
    entityType: 'Offer',
    entityId: claimed._id,
    driveId: claimed.driveId,
    before: { isFinal: false },
    after: { isFinal: true, declinedOfferIds: declinedIds.map(String) },
  });

  await notificationService.runTrigger(() =>
    notificationService.notify([String(studentId)], {
      type: 'offer_fallback_applied',
      message: 'Your offer choice deadline passed. The offer with the earliest joining date was applied.',
      data: { offerId: claimed._id, driveId: claimed.driveId },
    })
  );

  return true;
}

// D143, D156: job and every offer read/write call the same function.
async function resolveExpiredChoices({ studentId, now = new Date() } = {}) {
  const policy = await getPolicy();
  requireFallbackMode(policy);

  let studentIds;
  if (studentId != null) {
    studentIds = [studentId];
  } else {
    const filter = {
      type: { $in: [...CHOICE_TYPES] },
      status: { $in: [...CHOICE_STATUSES] },
      isFinal: false,
      choiceDeadline: { $lte: now },
    };
    studentIds = await Offer.distinct('studentId', filter);
    studentIds = studentIds.slice(0, STUDENT_BATCH);
  }

  let resolvedStudents = 0;
  for (const id of studentIds) {
    if (await resolveOneStudent(id, now)) resolvedStudents += 1;
  }
  return { resolvedStudents };
}

async function safeResolveExpiredChoices(studentId, now) {
  try {
    // Call through the module object so tests can replace resolveExpiredChoices (D156).
    await offerChoiceService.resolveExpiredChoices({ studentId, now });
  } catch (err) {
    logger.error(`resolveExpiredChoices failed: ${(err && err.name) || 'Error'}`);
  }
}

async function loadDriveCompanyMaps(driveIds) {
  const drives = await Drive.find({ _id: { $in: driveIds } })
    .select('_id companyId roleTitle isDream')
    .lean();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies = await Company.find({ _id: { $in: companyIds } }).select('_id name').lean();
  const companyById = new Map(companies.map((company) => [String(company._id), company]));
  const driveById = new Map(
    drives.map((drive) => [
      String(drive._id),
      {
        id: drive._id,
        companyName: (companyById.get(String(drive.companyId)) || {}).name || null,
        roleTitle: drive.roleTitle,
        isDream: drive.isDream === true,
      },
    ])
  );
  return driveById;
}

// D154, D160: student own offers, or staff in scope (coordinator needs results_status).
// Access checks run before lazy resolve so a refused caller never causes a write.
async function listStudentOffers({ user, userId, now = new Date() }) {
  if (!user) throw forbidden('You do not have permission to do this');

  let driveIdAllow = null;

  if (user.role === 'student') {
    if (!sameId(user.id, userId)) throw forbidden("You cannot view another student's offers");
  } else if (user.role === 'admin') {
    // all offers for the student
  } else if (user.role === 'po') {
    const profile = await StudentProfile.findOne({ userId }).lean();
    if (!profile || !(await canViewStudent(user, profile))) {
      throw forbidden('This student is outside your scope');
    }
  } else if (user.role === 'coordinator') {
    const profile = await StudentProfile.findOne({ userId }).lean();
    if (!profile) throw forbidden('This student is outside your scope');
    const assignments = await CoordinatorAssignment.find({
      userId: user.id,
      active: true,
      functions: 'results_status',
    }).lean();
    const covering = assignments.filter((assignment) => scopeCovers(assignment.scope, profile));
    if (covering.length === 0) throw forbidden('This student is outside your scope');
    driveIdAllow = new Set(covering.map((assignment) => idKey(assignment.driveId)));
  } else {
    throw forbidden('You do not have permission to do this');
  }

  await safeResolveExpiredChoices(userId, now);

  let offers = await Offer.find({ studentId: userId }).sort({ createdAt: -1, _id: -1 }).lean();
  if (driveIdAllow) {
    offers = offers.filter((offer) => driveIdAllow.has(idKey(offer.driveId)));
  }

  const driveById = await loadDriveCompanyMaps(offers.map((offer) => offer.driveId));
  const enriched = offers.map((offer) => ({
    ...toOfferDto(offer),
    drive: driveById.get(String(offer.driveId)) || {
      id: offer.driveId,
      companyName: null,
      roleTitle: null,
      isDream: false,
    },
  }));

  const set = offers.filter(
    (offer) => CHOICE_TYPES.includes(offer.type) && CHOICE_STATUSES.includes(offer.status)
  );
  const deadline = earliestDeadline(set);
  const pending =
    set.length >= 2 && set.every((offer) => offer.isFinal !== true) && deadline != null;

  return {
    offers: enriched,
    choice: { pending, deadline },
  };
}

// D154, D136: drive-scoped offer list with bulk snapshot fields.
async function listDriveOffers({ user, driveId, now = new Date() }) {
  if (!user) throw forbidden('You do not have permission to do this');

  let covers = () => true;
  let drive = null;

  if (user.role === 'admin') {
    drive = await Drive.findById(driveId).lean();
    if (!drive) throw notFound('Drive not found');
  } else if (user.role === 'po') {
    drive = await Drive.findById(driveId).lean();
    const viewer = await loadDriveViewer(user);
    if (!drive || !canViewDrive(viewer, drive)) throw hiddenDriveError(user, drive);
    const scope = applicationScopeFor(user);
    if (!scope) throw forbidden('This drive is outside your scope');
    covers = scope.covers;
  } else if (user.role === 'coordinator') {
    drive = await Drive.findById(driveId).lean();
    const assignment = await findActiveAssignment(user.id, driveId);
    if (!assignment || !hasFunction(assignment, ['results_status'])) {
      throw forbidden('You are not assigned to this drive for this task');
    }
    const scope = applicationScopeFor(user, assignment);
    covers = scope ? scope.covers : () => false;
  } else {
    throw forbidden('You do not have permission to do this');
  }

  let offers = await Offer.find({ driveId }).sort({ createdAt: -1, _id: -1 }).limit(OFFER_READ_CAP).lean();
  const studentIds = [...new Set(offers.map((offer) => String(offer.studentId)))];
  for (const sid of studentIds) {
    await safeResolveExpiredChoices(sid, now);
  }
  offers = await Offer.find({ driveId }).sort({ createdAt: -1, _id: -1 }).limit(OFFER_READ_CAP).lean();

  const applicationIds = offers.map((offer) => offer.applicationId);
  // Scope checks need department/category/programme on the snapshot (D123), not only display fields.
  const applications = await Application.find({ _id: { $in: applicationIds } })
    .select('_id profileSnapshot')
    .lean();
  const appById = new Map(applications.map((app) => [String(app._id), app]));

  const items = [];
  for (const offer of offers) {
    const application = appById.get(String(offer.applicationId));
    const snapshot = (application && application.profileSnapshot) || {};
    if (!covers(snapshot)) continue;
    items.push({
      ...toOfferDto(offer),
      student: {
        name: snapshot.name ?? null,
        enrollmentNo: snapshot.enrollmentNo ?? null,
      },
    });
  }

  return { items };
}

const offerChoiceService = {
  CHOICE_TYPES,
  CHOICE_STATUSES,
  FALLBACK_NOTE,
  getChoiceSet,
  syncChoiceDeadline,
  choose,
  resolveExpiredChoices,
  listStudentOffers,
  listDriveOffers,
  safeResolveExpiredChoices,
};

module.exports = offerChoiceService;
