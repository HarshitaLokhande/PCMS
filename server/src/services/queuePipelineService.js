// Day 7 prompt 5: link queue Ongoing/Completed to the application pipeline (D194, D204).
const Application = require('../models/Application');
const InterviewRound = require('../models/InterviewRound');
const { saveRound } = require('./applicationRoundService');
const { audit } = require('./auditService');
const { APPLICATION_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { AUDIT_ACTIONS } = require('../utils/auditActions');

const ACTIVE_STATUSES = new Set(['Applied', 'Shortlisted', 'InRound']);
const TERMINAL_STATUSES = new Set(['Selected', 'Rejected', 'Withdrawn', 'NoShow']);
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };

const roundEntry = (rounds, name) => {
  const found = (rounds || []).find((round) => round.name === name);
  if (!found) return null;
  return { name: found.name, result: found.result, attendance: found.attendance };
};

async function moveShortlistedToInRound({ application, round, actor, now }) {
  if (application.status !== 'Shortlisted') return;

  assertTransition(APPLICATION_TRANSITIONS, 'Shortlisted', 'InRound', 'application');

  const historyEntry = {
    status: 'InRound',
    by: actor.id,
    at: now,
    note: `Interview started: ${round.name}`,
  };

  const updated = await Application.findOneAndUpdate(
    {
      _id: application._id,
      status: 'Shortlisted',
      'review.status': { $ne: 'Pending' },
    },
    { $set: { status: 'InRound' }, $push: { statusHistory: historyEntry } },
    UPDATE_OPTIONS
  ).lean();

  if (!updated) return;

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: 'Shortlisted' },
    after: { status: 'InRound' },
    reason: 'Interview started',
  });
}

async function recordPresentOnComplete({ application, round, actor, now }) {
  if (TERMINAL_STATUSES.has(application.status)) return;
  if (!ACTIVE_STATUSES.has(application.status)) return;

  const beforeRound = roundEntry(application.rounds, round.name);

  let updated;
  try {
    updated = await saveRound({
      application,
      name: round.name,
      attendance: 'Present',
      user: actor,
      now,
    });
  } catch (err) {
    if (err && err.statusCode === 409) return;
    throw err;
  }

  const afterRound = roundEntry(updated.rounds, round.name);

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.APPLICATION_STATUS_CHANGED,
    entityType: 'Application',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { round: beforeRound },
    after: { round: afterRound },
    reason: 'Interview completed',
  });
}

async function afterQueueChange({ entry, previousStatus, actor, now = new Date() }) {
  void previousStatus;

  if (!entry || (entry.status !== 'Ongoing' && entry.status !== 'Completed')) return;

  const [application, round] = await Promise.all([
    Application.findOne({ driveId: entry.driveId, studentId: entry.studentId }).lean(),
    InterviewRound.findById(entry.roundId).lean(),
  ]);
  if (!application || !round) return;

  if (entry.status === 'Ongoing') {
    await moveShortlistedToInRound({ application, round, actor, now });
    return;
  }

  await recordPresentOnComplete({ application, round, actor, now });
}

module.exports = { afterQueueChange };
