// Day 6: Shortlisted, InRound and Rejected (D135–D138, D149, D150). Withdraw is unchanged.
const Application = require('../models/Application');
const Drive = require('../models/Drive');
const { audit } = require('./auditService');
const { closeIfExpired } = require('./driveLifecycleService');
const { canRecordResults } = require('./applicationAccess');
const { toStaffListItem } = require('./applicationService');
const notificationService = require('./notificationService');
const { APPLICATION_TRANSITIONS, DRIVE_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { conflict, forbidden, notFound } = require('../utils/AppError');

const RESULT_STATUSES = Object.freeze(['Shortlisted', 'InRound', 'Rejected']);
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const CHANGED_MEANWHILE = 'The application changed in the meantime. Reload it and try again.';
const HELD = 'A held application cannot be changed until the review is decided';
const STAFF_LIST_PROJECTION =
  'studentId driveId targetIndex status review eligibilityResult appliedAt rounds profileSnapshot.name profileSnapshot.email profileSnapshot.enrollmentNo profileSnapshot.programmeId profileSnapshot.batch profileSnapshot.cgpa profileSnapshot.tenthPercent profileSnapshot.twelfthPercent profileSnapshot.activeBacklogs profileSnapshot.verified profileSnapshot.departmentId profileSnapshot.categoryId';

const isCoordinator = (user) => user && user.role === 'coordinator';

// D137: drive status rules after closeIfExpired.
function assertDriveAllows(drive, status) {
  if (!drive) throw notFound('Drive not found');
  if (drive.status === 'Completed') throw conflict('A completed drive cannot be changed');
  if (status === 'Shortlisted' && drive.status !== 'Closed' && drive.status !== 'InProgress') {
    throw conflict('Shortlisting needs a Closed or InProgress drive');
  }
  if (status === 'InRound' && drive.status !== 'InProgress') {
    throw conflict('Moving to InRound needs an InProgress drive');
  }
  if (status === 'Rejected' && !['Open', 'Closed', 'InProgress'].includes(drive.status)) {
    throw conflict('Rejecting needs an Open, Closed or InProgress drive');
  }
}

// D138: first shortlist on a Closed drive moves it to InProgress; zero matches is fine.
async function startProcessIfNeeded(drive, actor) {
  if (!drive || drive.status !== 'Closed') return null;
  assertTransition(DRIVE_TRANSITIONS, 'Closed', 'InProgress', 'drive');
  const updated = await Drive.findOneAndUpdate(
    { _id: drive._id, status: 'Closed' },
    { $set: { status: 'InProgress' } },
    { returnDocument: 'after', runValidators: true }
  ).lean();
  if (!updated) return null;
  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.DRIVE_PROCESS_STARTED,
    entityType: 'Drive',
    entityId: updated._id,
    driveId: updated._id,
    before: { status: 'Closed' },
    after: { status: 'InProgress' },
  });
  return updated;
}

async function changeStatus({ user, applicationId, status, note, now = new Date() }) {
  const application = await Application.findById(applicationId).lean();
  // D27: coordinators never learn whether a missing application exists.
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

  assertDriveAllows(drive, status);
  if (application.review && application.review.status === 'Pending') throw conflict(HELD);
  assertTransition(APPLICATION_TRANSITIONS, application.status, status, 'application');

  const text = note ? note : undefined;
  const entry = { status, by: user.id, at: now, ...(text ? { note: text } : {}) };
  const updated = await Application.findOneAndUpdate(
    {
      _id: application._id,
      status: application.status,
      'review.status': { $ne: 'Pending' },
    },
    { $set: { status }, $push: { statusHistory: entry } },
    UPDATE_OPTIONS
  )
    .select(STAFF_LIST_PROJECTION)
    .lean();
  if (!updated) throw conflict(CHANGED_MEANWHILE);

  if (status === 'Shortlisted' && drive.status === 'Closed') {
    await startProcessIfNeeded(drive, user);
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: application.status },
    after: { status: updated.status },
    reason: text,
  });

  await notificationService.runTrigger(() =>
    notificationService.notifyApplicationResult(updated, drive, status)
  );

  return toStaffListItem(updated);
}

module.exports = { changeStatus, startProcessIfNeeded, RESULT_STATUSES };
