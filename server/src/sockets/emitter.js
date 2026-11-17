// Day 8: emit after saved actions; never throw; no personal data in payloads (D216, D219).
const { getIo } = require('./ioRegistry');
const logger = require('../utils/logger');

function asId(value) {
  return value == null ? null : String(value).toLowerCase();
}

function roomUser(userId) {
  return `user:${asId(userId)}`;
}

function roomDrive(driveId) {
  return `drive:${asId(driveId)}`;
}

function roomPanel(panelId) {
  return `panel:${asId(panelId)}`;
}

function uniqueRooms(rooms) {
  return [...new Set(rooms.filter(Boolean))];
}

function safely(fn) {
  try {
    fn();
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

function emitToRooms(rooms, event, payload) {
  const io = getIo();
  if (!io) return;
  const list = uniqueRooms(rooms);
  if (list.length === 0) return;
  io.to(list).emit(event, payload);
}

function emitQueueUpdated({ entry, action }) {
  try {
    if (!entry) return;
    const driveId = asId(entry.driveId);
    const panelId = asId(entry.panelId);
    const roundId = asId(entry.roundId);
    const entryId = asId(entry._id || entry.id);
    const studentId = asId(entry.studentId);
    if (!driveId || !panelId || !roundId || !entryId || !studentId) return;

    const payload = {
      driveId,
      panelId,
      roundId,
      entryId,
      status: entry.status,
      action,
      at: new Date().toISOString(),
    };
    emitToRooms([roomPanel(panelId), roomDrive(driveId), roomUser(studentId)], 'queue:updated', payload);
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

function emitQueueAdded({ driveId, panelId, roundId, entries }) {
  try {
    const dId = asId(driveId);
    const pId = asId(panelId);
    const rId = asId(roundId);
    if (!dId || !pId || !rId) return;

    const at = new Date().toISOString();
    const shared = {
      driveId: dId,
      panelId: pId,
      roundId: rId,
      entryId: null,
      status: 'NotArrived',
      action: 'added',
      at,
    };
    emitToRooms([roomPanel(pId), roomDrive(dId)], 'queue:updated', shared);

    for (const entry of entries || []) {
      const entryId = asId(entry._id || entry.id);
      const studentId = asId(entry.studentId);
      if (!entryId || !studentId) continue;
      emitToRooms([roomUser(studentId)], 'queue:updated', {
        driveId: dId,
        panelId: pId,
        roundId: rId,
        entryId,
        status: 'NotArrived',
        action: 'added',
        at,
      });
    }
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

function emitPanelUpdated({ driveId, roundId, panelId, kind, panelIds, userIds }) {
  try {
    const dId = asId(driveId);
    if (!dId) return;

    const payload = {
      driveId: dId,
      roundId: roundId == null ? null : asId(roundId),
      panelId: panelId == null ? null : asId(panelId),
      kind,
      at: new Date().toISOString(),
    };

    const rooms = [roomDrive(dId)];
    if (panelId != null) rooms.push(roomPanel(panelId));
    for (const id of panelIds || []) {
      if (id != null) rooms.push(roomPanel(id));
    }
    for (const id of userIds || []) {
      if (id != null) rooms.push(roomUser(id));
    }
    emitToRooms(rooms, 'panel:updated', payload);
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

function emitNotificationNew(userIds, type) {
  try {
    const ids = [...new Set((userIds || []).filter((id) => id != null).map(asId))];
    if (ids.length === 0) return;
    const payload = { type, at: new Date().toISOString() };
    emitToRooms(
      ids.map((id) => roomUser(id)),
      'notification:new',
      payload
    );
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

function revokeRooms({ userId, driveId, panelIds }) {
  try {
    const io = getIo();
    if (!io || userId == null) return;
    const rooms = [];
    if (driveId != null) rooms.push(roomDrive(driveId));
    for (const id of panelIds || []) {
      if (id != null) rooms.push(roomPanel(id));
    }
    const list = uniqueRooms(rooms);
    if (list.length === 0) return;
    io.in(roomUser(userId)).socketsLeave(list);
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

function disconnectUser(userId) {
  try {
    const io = getIo();
    if (!io || userId == null) return;
    io.in(roomUser(userId)).disconnectSockets(true);
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }
}

const emitter = {
  safely,
  emitQueueUpdated,
  emitQueueAdded,
  emitPanelUpdated,
  emitNotificationNew,
  revokeRooms,
  disconnectUser,
};

module.exports = emitter;
