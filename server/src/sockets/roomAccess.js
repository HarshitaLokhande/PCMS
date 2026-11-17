const mongoose = require('mongoose');
const Drive = require('../models/Drive');
const Panel = require('../models/Panel');
const { loadDriveViewer, canViewDrive } = require('../services/driveAccess');
const { findActiveAssignment, hasFunction } = require('../services/scopeService');
const { assertVolunteerOnPanel } = require('../services/queueService');
const logger = require('../utils/logger');

const ROOM_PATTERN = /^(drive|panel):([0-9a-f]{24})$/;

function parseJoinableRoom(room) {
  if (typeof room !== 'string') return null;
  const match = ROOM_PATTERN.exec(room.toLowerCase());
  if (!match) return null;
  return { kind: match[1], id: match[2] };
}

async function canJoinRoom(user, room) {
  try {
    if (!user || typeof room !== 'string') return false;

    const parsed = parseJoinableRoom(room);
    if (!parsed) return false;
    if (!mongoose.isValidObjectId(parsed.id)) return false;

    const { kind, id } = parsed;

    if (user.role === 'admin') {
      if (kind === 'drive') return !!(await Drive.exists({ _id: id }));
      return !!(await Panel.exists({ _id: id }));
    }

    if (user.role === 'po') {
      let drive;
      if (kind === 'drive') {
        drive = await Drive.findById(id).lean();
      } else {
        const panel = await Panel.findById(id).lean();
        if (!panel) return false;
        drive = await Drive.findById(panel.driveId).lean();
      }
      if (!drive) return false;
      const viewer = await loadDriveViewer(user);
      return canViewDrive(viewer, drive) === true;
    }

    if (user.role === 'coordinator') {
      let driveId;
      if (kind === 'drive') {
        driveId = id;
      } else {
        const panel = await Panel.findById(id).select('driveId').lean();
        if (!panel) return false;
        driveId = String(panel.driveId);
      }
      const assignment = await findActiveAssignment(user.id, driveId);
      return !!(assignment && hasFunction(assignment, ['interview_rooms']));
    }

    if (user.role === 'volunteer') {
      if (kind !== 'panel') return false;
      const panel = await Panel.findById(id).lean();
      if (!panel) return false;
      await assertVolunteerOnPanel(user, panel);
      return true;
    }

    return false;
  } catch (err) {
    logger.error((err && err.name) || 'Error');
    return false;
  }
}

module.exports = { canJoinRoom, parseJoinableRoom };
