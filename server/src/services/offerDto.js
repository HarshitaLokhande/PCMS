const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

function toHistoryEntry(entry) {
  return {
    status: entry.status,
    by: entry.by ?? null,
    at: entry.at,
    note: entry.note ?? null,
  };
}

function toOfferDto(offer) {
  const plain = toPlain(offer);
  return {
    id: plain._id,
    studentId: plain.studentId,
    driveId: plain.driveId,
    applicationId: plain.applicationId,
    type: plain.type,
    status: plain.status,
    role: plain.role ?? null,
    packageLpa: plain.packageLpa ?? null,
    joiningDate: plain.joiningDate ?? null,
    startDate: plain.startDate ?? null,
    endDate: plain.endDate ?? null,
    choiceDeadline: plain.choiceDeadline ?? null,
    isFinal: plain.isFinal === true,
    history: (plain.history || []).map(toHistoryEntry),
    createdAt: plain.createdAt,
  };
}

module.exports = { toOfferDto };
