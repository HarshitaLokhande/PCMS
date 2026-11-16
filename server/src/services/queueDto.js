const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

function toQueueEntryDto(entry) {
  const plain = toPlain(entry);
  return {
    id: plain._id,
    panelId: plain.panelId,
    roundId: plain.roundId,
    driveId: plain.driveId,
    status: plain.status,
    position: plain.position,
    updatedAt: plain.updatedAt,
  };
}

module.exports = { toQueueEntryDto };
