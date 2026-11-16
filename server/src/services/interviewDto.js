const toPlain = (doc) => (doc && typeof doc.toObject === 'function' ? doc.toObject() : doc);

function toRoundDto(round) {
  const plain = toPlain(round);
  return {
    id: plain._id,
    driveId: plain.driveId,
    name: plain.name,
    mode: plain.mode,
    dateTime: plain.dateTime,
    location: plain.location == null || plain.location === '' ? null : plain.location,
    createdBy: plain.createdBy,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

function toPanelDto(panel) {
  const plain = toPlain(panel);
  return {
    id: plain._id,
    roundId: plain.roundId,
    driveId: plain.driveId,
    name: plain.name,
    room: plain.room,
    volunteerIds: plain.volunteerIds || [],
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  };
}

module.exports = { toRoundDto, toPanelDto };
