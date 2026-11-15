const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

function toDebarmentDto(debarment) {
  const plain = toPlain(debarment);
  return {
    id: plain._id,
    studentId: plain.studentId,
    driveId: plain.driveId ?? null,
    reason: plain.reason,
    status: plain.status,
    drivesRemaining: plain.drivesRemaining == null ? null : plain.drivesRemaining,
    countedDriveIds: Array.isArray(plain.countedDriveIds) ? plain.countedDriveIds.length : 0,
    proposedAt: plain.proposedAt,
    decidedAt: plain.decidedAt ?? null,
    decisionReason: plain.decisionReason ?? null,
    createdAt: plain.createdAt,
  };
}

module.exports = { toDebarmentDto };
