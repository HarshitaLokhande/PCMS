const Drive = require('../models/Drive');
const Company = require('../models/Company');
const { audit } = require('./auditService');
const { getPolicy } = require('./policyService');
const { getSystemUserId } = require('./systemUser');
const { isDriveOwner, mayReopenRegistration } = require('./driveAccess');
const { toDriveDto } = require('./driveDto');
const notificationService = require('./notificationService');
const debarmentService = require('./debarmentService');
const { DRIVE_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const AUTO_CLOSE_REASON = 'Registration deadline passed';
const READ_ONLY_STATUSES = ['Draft', 'Completed'];

const fieldError = (path, message) => badRequest(message, [{ path, message }]);

const toDto = async (drive) =>
  toDriveDto(drive, { company: await Company.findById(drive.companyId).select('name').lean() });

const auditDrive = (actorId, action, driveId, { before, after, reason } = {}) =>
  audit({ actorId, action, entityType: 'Drive', entityId: driveId, driveId, before, after, reason });

// One atomic update; when nothing matched, 404 if the drive is gone, otherwise 409 (it changed meanwhile).
async function moveDrive(filter, set) {
  const drive = await Drive.findOneAndUpdate(filter, { $set: set }, { returnDocument: 'after', runValidators: true }).lean();
  if (drive) return drive;
  if (!(await Drive.exists({ _id: filter._id }))) throw notFound('Drive not found');
  throw conflict('The drive changed in the meantime. Reload it and try again.');
}

// D165: counting after a close that this call won; failures never undo the close.
async function countAfterClose(drive, closedAt, now) {
  try {
    await debarmentService.countClosedDrive({ drive, closedAt, now });
  } catch (err) {
    logger.error(`countClosedDrive failed: ${(err && err.name) || 'Error'}`);
  }
}

// D85: the only place where registration closes at the deadline (scheduled job and lazy checks).
async function closeOneExpired(driveId, now) {
  const drive = await Drive.findOneAndUpdate(
    { _id: driveId, status: 'Open', 'dates.registrationClosesAt': { $lte: now } },
    { $set: { status: 'Closed' } },
    { returnDocument: 'after' }
  ).lean();
  if (!drive) return null;
  await auditDrive(await getSystemUserId(), AUDIT_ACTIONS.REGISTRATION_CLOSED_AUTO, drive._id, {
    before: { status: 'Open' },
    after: { status: 'Closed' },
    reason: AUTO_CLOSE_REASON,
  });
  await countAfterClose(drive, drive.dates.registrationClosesAt, now);
  return drive;
}

async function closeExpiredDrives(now = new Date()) {
  const expired = await Drive.find({ status: 'Open', 'dates.registrationClosesAt': { $lte: now } })
    .select('_id')
    .lean();
  let closed = 0;
  for (const { _id } of expired) {
    if (await closeOneExpired(_id, now)) closed += 1;
  }
  return closed;
}

// Returns the current drive (lean), closing it first if its deadline has passed; null if it does not exist.
async function closeIfExpired(driveId, now = new Date()) {
  const drive = await Drive.findById(driveId).lean();
  if (!drive || drive.status !== 'Open' || drive.dates.registrationClosesAt.getTime() > now.getTime()) {
    return drive;
  }
  return (await closeOneExpired(drive._id, now)) || Drive.findById(driveId).lean();
}

async function loadCurrentDrive(driveId, now) {
  const drive = await closeIfExpired(driveId, now);
  if (!drive) throw notFound('Drive not found');
  return drive;
}

function assertOwner(actor, drive, action) {
  if (!isDriveOwner(actor, drive)) throw forbidden(`You can ${action} only drives you own`);
}

async function criteriaLockSetting() {
  const { criteriaLockAfterPublish } = await getPolicy();
  if (typeof criteriaLockAfterPublish !== 'boolean') {
    throw new Error('The criteriaLockAfterPublish policy setting is missing');
  }
  return criteriaLockAfterPublish;
}

async function publish(driveId, actor, now = new Date()) {
  const drive = await loadCurrentDrive(driveId, now);
  assertOwner(actor, drive, 'publish');
  assertTransition(DRIVE_TRANSITIONS, drive.status, 'Open', 'drive');

  if (!drive.targets || drive.targets.length === 0) {
    throw fieldError('targets', 'Add at least one target before publishing');
  }
  const { registrationOpensAt, registrationClosesAt } = drive.dates;
  if (registrationClosesAt.getTime() <= now.getTime()) {
    throw fieldError('dates.registrationClosesAt', 'registrationClosesAt must be in the future');
  }
  if (registrationOpensAt.getTime() >= registrationClosesAt.getTime()) {
    throw fieldError('dates.registrationOpensAt', 'registrationOpensAt must be before registrationClosesAt');
  }

  const criteriaLocked = await criteriaLockSetting();
  // The filter repeats the checked values so an edit made since loading gives 409 instead of a bad publish.
  const published = await moveDrive(
    {
      _id: drive._id,
      status: 'Draft',
      'targets.0': { $exists: true },
      'dates.registrationOpensAt': registrationOpensAt,
      'dates.registrationClosesAt': registrationClosesAt,
    },
    { status: 'Open', criteriaLocked, publishedAt: now }
  );

  await auditDrive(actor.id, AUDIT_ACTIONS.DRIVE_PUBLISHED, drive._id, {
    before: { status: drive.status, criteriaLocked: drive.criteriaLocked, publishedAt: drive.publishedAt ?? null },
    after: { status: published.status, criteriaLocked: published.criteriaLocked, publishedAt: published.publishedAt },
  });
  await notificationService.runTrigger(() => notificationService.notifyEligiblePool(published, now));
  return toDto(published);
}

async function close(driveId, actor, now = new Date()) {
  const drive = await loadCurrentDrive(driveId, now);
  assertOwner(actor, drive, 'close');
  assertTransition(DRIVE_TRANSITIONS, drive.status, 'Closed', 'drive');

  const closed = await moveDrive({ _id: drive._id, status: 'Open' }, { status: 'Closed' });
  await auditDrive(actor.id, AUDIT_ACTIONS.REGISTRATION_CLOSED, drive._id, {
    before: { status: drive.status },
    after: { status: closed.status },
  });
  await countAfterClose(closed, now, now);
  return toDto(closed);
}

function assertNewCloseTime(drive, closesAt, now) {
  const path = 'body.registrationClosesAt';
  if (closesAt.getTime() <= now.getTime()) throw fieldError(path, 'registrationClosesAt must be in the future');
  if (closesAt.getTime() <= drive.dates.registrationOpensAt.getTime()) {
    throw fieldError(path, 'registrationClosesAt must be after registrationOpensAt');
  }
  if (drive.dates.driveDate.getTime() < closesAt.getTime()) {
    throw fieldError(path, 'registrationClosesAt must not be after the driveDate');
  }
}

async function reopen(driveId, { reason, registrationClosesAt }, actor, now = new Date()) {
  const drive = await loadCurrentDrive(driveId, now);
  if (!mayReopenRegistration(actor, drive)) {
    throw forbidden(
      drive.level === 'university'
        ? 'Only an admin can reopen registration for a university drive'
        : "Only the owner department's placement officer can reopen registration"
    );
  }
  const { registrationReopen } = await getPolicy();
  if (registrationReopen !== 'poOnly') throw conflict('Reopening registration is disabled by the policy settings');
  assertTransition(DRIVE_TRANSITIONS, drive.status, 'Open', 'drive');
  assertNewCloseTime(drive, registrationClosesAt, now);

  const reopened = await moveDrive(
    { _id: drive._id, status: 'Closed' },
    { status: 'Open', 'dates.registrationClosesAt': registrationClosesAt }
  );
  await auditDrive(actor.id, AUDIT_ACTIONS.REGISTRATION_REOPENED, drive._id, {
    before: { status: drive.status, dates: { registrationClosesAt: drive.dates.registrationClosesAt } },
    after: { status: reopened.status, dates: { registrationClosesAt: reopened.dates.registrationClosesAt } },
    reason,
  });
  await notificationService.runTrigger(() => notificationService.notifyRegistrationReopened(reopened));
  return toDto(reopened);
}

async function unlockCriteria(driveId, { reason }, actor, now = new Date()) {
  const drive = await loadCurrentDrive(driveId, now);
  assertOwner(actor, drive, 'unlock criteria of');
  if (drive.status === 'Draft') throw conflict('A Draft has no locked criteria');
  if (drive.status === 'Completed') throw conflict('A completed drive can only be read');
  if (!drive.criteriaLocked) throw conflict('Criteria are already unlocked');

  const unlocked = await moveDrive(
    { _id: drive._id, status: { $nin: READ_ONLY_STATUSES }, criteriaLocked: true },
    { criteriaLocked: false }
  );
  await auditDrive(actor.id, AUDIT_ACTIONS.CRITERIA_UNLOCKED, drive._id, {
    before: { criteriaLocked: true },
    after: { criteriaLocked: false },
    reason,
  });
  await notificationService.runTrigger(() => notificationService.notifyCriteriaUnlocked(unlocked));
  return toDto(unlocked);
}

async function lockCriteria(driveId, actor, now = new Date()) {
  const drive = await loadCurrentDrive(driveId, now);
  assertOwner(actor, drive, 'lock criteria of');
  if (drive.status === 'Draft') throw conflict('Criteria of a Draft are locked by publishing it');
  if (drive.status === 'Completed') throw conflict('A completed drive can only be read');
  if (drive.criteriaLocked) throw conflict('Criteria are already locked');

  const locked = await moveDrive(
    { _id: drive._id, status: { $nin: READ_ONLY_STATUSES }, criteriaLocked: false },
    { criteriaLocked: true }
  );
  await auditDrive(actor.id, AUDIT_ACTIONS.CRITERIA_LOCKED, drive._id, {
    before: { criteriaLocked: false },
    after: { criteriaLocked: true },
  });
  return toDto(locked);
}

async function complete(driveId, actor, now = new Date()) {
  const drive = await loadCurrentDrive(driveId, now);
  assertOwner(actor, drive, 'complete');
  assertTransition(DRIVE_TRANSITIONS, drive.status, 'Completed', 'drive');

  const completed = await moveDrive({ _id: drive._id, status: 'InProgress' }, { status: 'Completed' });
  await auditDrive(actor.id, AUDIT_ACTIONS.DRIVE_COMPLETED, drive._id, {
    before: { status: drive.status },
    after: { status: completed.status },
  });
  return toDto(completed);
}

module.exports = {
  moveDrive,
  closeExpiredDrives,
  closeIfExpired,
  publish,
  close,
  reopen,
  unlockCriteria,
  lockCriteria,
  complete,
};
