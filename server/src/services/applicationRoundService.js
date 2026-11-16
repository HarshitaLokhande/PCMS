// Day 6: round attendance and results (D148, D168, D170, APP-7, T-A6).
const Application = require('../models/Application');
const Company = require('../models/Company');
const { audit } = require('./auditService');
const { closeIfExpired } = require('./driveLifecycleService');
const { canRecordResults } = require('./applicationAccess');
const { toStaffListItem } = require('./applicationService');
const { startProcessIfNeeded } = require('./applicationResultService');
const debarmentService = require('./debarmentService');
const notificationService = require('./notificationService');
const { APPLICATION_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { conflict, forbidden, notFound } = require('../utils/AppError');
const logger = require('../utils/logger');

const ROUND_ROLES = ['admin', 'po', 'coordinator'];
const ACTIVE_STATUSES = new Set(['Applied', 'Shortlisted', 'InRound']);
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const CHANGED_MEANWHILE = 'The application changed in the meantime. Reload it and try again.';
const HELD = 'A held application cannot be changed until the review is decided';
const STAFF_LIST_PROJECTION =
  'studentId driveId targetIndex status review eligibilityResult appliedAt rounds profileSnapshot.name profileSnapshot.email profileSnapshot.enrollmentNo profileSnapshot.programmeId profileSnapshot.batch profileSnapshot.cgpa profileSnapshot.tenthPercent profileSnapshot.twelfthPercent profileSnapshot.activeBacklogs profileSnapshot.verified profileSnapshot.departmentId profileSnapshot.categoryId';

const isCoordinator = (user) => user && user.role === 'coordinator';

const roundEntry = (rounds, name) => {
  const found = (rounds || []).find((round) => round.name === name);
  if (!found) return null;
  return { name: found.name, result: found.result, attendance: found.attendance };
};

function assertDriveAllowsRounds(drive) {
  if (!drive) throw notFound('Drive not found');
  if (drive.status === 'Completed') throw conflict('A completed drive cannot be changed');
  if (drive.status === 'Open') throw conflict('Round attendance needs a Closed or InProgress drive');
  if (drive.status !== 'Closed' && drive.status !== 'InProgress') {
    throw conflict('Round attendance needs a Closed or InProgress drive');
  }
}

async function companyNameOf(drive) {
  if (!drive || !drive.companyId) return 'a company';
  const company = await Company.findById(drive.companyId).select('name').lean();
  return company ? company.name : 'a company';
}

async function saveRound({ application, name, attendance, result, note, user, now }) {
  const becameNoShow = attendance === 'Absent';
  if (becameNoShow) {
    assertTransition(APPLICATION_TRANSITIONS, application.status, 'NoShow', 'application');
  } else if (!ACTIVE_STATUSES.has(application.status)) {
    throw conflict(`A application cannot move from ${application.status} to NoShow`);
  }

  const text = note ? note : undefined;
  const historyEntry = becameNoShow
    ? { status: 'NoShow', by: user.id, at: now, ...(text ? { note: text } : {}) }
    : null;

  const baseFilter = {
    _id: application._id,
    status: application.status,
    'review.status': { $ne: 'Pending' },
  };

  const positionalSet = {};
  if (result !== undefined) positionalSet['rounds.$.result'] = result;
  if (attendance !== undefined) positionalSet['rounds.$.attendance'] = attendance;
  if (becameNoShow) positionalSet.status = 'NoShow';

  const positionalUpdate = {
    $set: positionalSet,
    ...(historyEntry ? { $push: { statusHistory: historyEntry } } : {}),
  };

  let updated = await Application.findOneAndUpdate(
    { ...baseFilter, 'rounds.name': name },
    positionalUpdate,
    UPDATE_OPTIONS
  )
    .select(STAFF_LIST_PROJECTION)
    .lean();
  if (updated) return updated;

  const newRound = {
    name,
    result: result !== undefined ? result : 'Pending',
    attendance: attendance !== undefined ? attendance : 'NotRecorded',
  };
  const pushUpdate = {
    $push: {
      rounds: newRound,
      ...(historyEntry ? { statusHistory: historyEntry } : {}),
    },
    ...(becameNoShow ? { $set: { status: 'NoShow' } } : {}),
  };

  updated = await Application.findOneAndUpdate(
    { ...baseFilter, rounds: { $not: { $elemMatch: { name } } } },
    pushUpdate,
    UPDATE_OPTIONS
  )
    .select(STAFF_LIST_PROJECTION)
    .lean();
  if (updated) return updated;

  throw conflict(CHANGED_MEANWHILE);
}

async function recordRound({ user, applicationId, body, now = new Date() }) {
  if (!user || !ROUND_ROLES.includes(user.role)) {
    throw forbidden('You do not have permission to do this');
  }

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

  const { name, attendance, result, note } = body;
  if (attendance !== undefined) await canRecordResults(user, application, drive, 'movement_attendance');
  if (result !== undefined) await canRecordResults(user, application, drive, 'results_status');

  assertDriveAllowsRounds(drive);
  if (application.review && application.review.status === 'Pending') throw conflict(HELD);

  const beforeRound = roundEntry(application.rounds, name);
  const updated = await saveRound({ application, name, attendance, result, note, user, now });
  const afterRound = roundEntry(updated.rounds, name);
  const becameNoShow = attendance === 'Absent';

  if (drive.status === 'Closed') {
    await startProcessIfNeeded(drive, user);
  }

  const before = {
    ...(becameNoShow ? { status: application.status } : {}),
    round: beforeRound,
  };
  const after = {
    ...(becameNoShow ? { status: updated.status } : {}),
    round: afterRound,
  };

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before,
    after,
    reason: note || undefined,
  });

  if (becameNoShow) {
    try {
      await debarmentService.proposeDebarment({
        studentId: updated.studentId,
        driveId: updated.driveId,
        reason: 'no_show',
        actorId: user.id,
        now,
      });
    } catch (err) {
      logger.error(`proposeDebarment failed: ${(err && err.name) || 'Error'}`);
    }
  }

  await notificationService.runTrigger(async () => {
    if (attendance !== 'Absent') return 0;
    const companyName = await companyNameOf(drive);
    const roleTitle = drive.roleTitle || 'a role';
    return notificationService.notify([String(updated.studentId)], {
      type: 'result',
      message: `You were marked absent for ${name} (${companyName}, ${roleTitle})`,
      data: { driveId: drive._id, applicationId: updated._id },
    });
  });

  return toStaffListItem(updated);
}

module.exports = { recordRound, saveRound };
