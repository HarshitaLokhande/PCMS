// Day 7: interview rounds and panels (INT-1, INT-2; D189, D190, D198, D199).
const mongoose = require('mongoose');
const Drive = require('../models/Drive');
const User = require('../models/User');
const InterviewRound = require('../models/InterviewRound');
const Panel = require('../models/Panel');
const QueueEntry = require('../models/QueueEntry');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');
const { audit } = require('./auditService');
const { findActiveAssignment, hasFunction } = require('./scopeService');
const { loadDriveViewer, canViewDrive } = require('./driveAccess');
const { closeIfExpired } = require('./driveLifecycleService');
const { startProcessIfNeeded } = require('./applicationResultService');
const notificationService = require('./notificationService');
const { toRoundDto, toPanelDto } = require('./interviewDto');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { escapeRegex } = require('../utils/escapeRegex');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const emitter = require('../sockets/emitter');

const DUPLICATE_KEY = 11000;
const MANAGER_ROLES = new Set(['admin', 'po', 'coordinator']);
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const RELOAD_ROUND = 'The round changed while you were editing it. Reload it and try again.';
const RELOAD_PANEL = 'The panel changed while you were editing it. Reload it and try again.';
const DRIVE_STATUS_ROUND =
  'Interview rounds can only be created or edited while the drive is Closed or InProgress';
const DRIVE_STATUS_PANEL =
  'Panels can only be created or edited while the drive is Closed or InProgress';
const DUPLICATE_ROUND_NAME = 'A round with this name already exists on this drive';
const RENAME_WITH_ENTRIES = 'This round already has queue entries, so its name cannot be changed';
const BAD_VOLUNTEER =
  'Each volunteer must be an active volunteer with an active interview_rooms assignment on this drive';

const idKey = (id) => String(id).toLowerCase();
const isEmptyId = (id) => id == null || id === '';

function denyMissing(user, resource) {
  if (user.role === 'admin') throw notFound(`${resource} not found`);
  throw forbidden(`This ${resource.toLowerCase()} is outside your scope`);
}

function assertManagerRole(user) {
  if (!user || !MANAGER_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

// D27 / D189: admin always; PO needs canViewDrive; coordinator needs interview_rooms on the drive.
// resourceName keeps missing and forbidden answers identical for that entity (Drive / Round / Panel).
async function assertInterviewManager(user, drive, resourceName = 'Drive') {
  assertManagerRole(user);
  const denied = () => forbidden(`This ${resourceName.toLowerCase()} is outside your scope`);
  if (user.role === 'admin') return;
  if (!drive) throw denied();

  if (user.role === 'po') {
    const viewer = await loadDriveViewer(user);
    if (canViewDrive(viewer, drive) !== true) throw denied();
    return;
  }

  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, drive._id || drive.id);
    if (!assignment || !hasFunction(assignment, ['interview_rooms'])) throw denied();
    return;
  }

  throw forbidden('You do not have permission to do this');
}

async function loadDriveOrDeny(user, driveId) {
  if (!mongoose.isObjectIdOrHexString(driveId)) denyMissing(user, 'Drive');
  const drive = await Drive.findById(driveId).lean();
  if (!drive) denyMissing(user, 'Drive');
  return drive;
}

async function loadRoundOrDeny(user, id) {
  if (!mongoose.isObjectIdOrHexString(id)) denyMissing(user, 'Round');
  const round = await InterviewRound.findById(id).lean();
  if (!round) denyMissing(user, 'Round');
  return round;
}

async function loadPanelOrDeny(user, id) {
  if (!mongoose.isObjectIdOrHexString(id)) denyMissing(user, 'Panel');
  const panel = await Panel.findById(id).lean();
  if (!panel) denyMissing(user, 'Panel');
  return panel;
}

function assertDriveAllowsInterview(drive, message) {
  if (!drive) throw notFound('Drive not found');
  if (drive.status !== 'Closed' && drive.status !== 'InProgress') {
    throw conflict(message);
  }
}

function normalizeLocation(value) {
  if (value === undefined) return undefined;
  const trimmed = typeof value === 'string' ? value.trim() : value;
  return trimmed === '' ? null : trimmed;
}

function roundAuditSlice(round) {
  return {
    name: round.name,
    mode: round.mode,
    dateTime: round.dateTime,
    location: round.location == null || round.location === '' ? null : round.location,
  };
}

function panelAuditSlice(panel) {
  return {
    name: panel.name,
    room: panel.room,
    volunteerIds: [...(panel.volunteerIds || [])],
  };
}

async function assertRoundNameFree(driveId, name, excludeId = null) {
  const filter = {
    driveId,
    name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' },
  };
  if (excludeId) filter._id = { $ne: excludeId };
  if (await InterviewRound.exists(filter)) throw conflict(DUPLICATE_ROUND_NAME);
}

async function createRound({ user, body, now = new Date() }) {
  assertManagerRole(user);

  let drive = await loadDriveOrDeny(user, body.driveId);
  await assertInterviewManager(user, drive, 'Drive');

  drive = (await closeIfExpired(drive._id, now)) || drive;
  assertDriveAllowsInterview(drive, DRIVE_STATUS_ROUND);

  const name = body.name.trim();
  await assertRoundNameFree(drive._id, name);

  const location = normalizeLocation(body.location);
  let saved;
  try {
    saved = await InterviewRound.create({
      driveId: drive._id,
      name,
      mode: body.mode,
      dateTime: body.dateTime,
      ...(location !== undefined ? { location } : {}),
      createdBy: user.id,
    });
  } catch (err) {
    if (err && err.code === DUPLICATE_KEY) throw conflict(DUPLICATE_ROUND_NAME);
    throw err;
  }

  const plain = saved.toObject();
  if (drive.status === 'Closed') {
    await startProcessIfNeeded(drive, user);
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.INTERVIEW_ROUND_CHANGED,
    entityType: 'InterviewRound',
    entityId: plain._id,
    driveId: plain.driveId,
    before: null,
    after: roundAuditSlice(plain),
  });

  const roundPanels = await Panel.find({ roundId: plain._id }).select('_id').lean();
  emitter.safely(() =>
    emitter.emitPanelUpdated({
      driveId: plain.driveId,
      roundId: plain._id,
      panelId: null,
      kind: 'round',
      panelIds: roundPanels.map((row) => row._id),
      userIds: [],
    })
  );

  return toRoundDto(plain);
}

async function updateRound({ user, id, body, now = new Date() }) {
  assertManagerRole(user);

  const round = await loadRoundOrDeny(user, id);
  let drive = await loadDriveOrDeny(user, round.driveId);
  await assertInterviewManager(user, drive, 'Round');

  drive = (await closeIfExpired(drive._id, now)) || drive;
  assertDriveAllowsInterview(drive, DRIVE_STATUS_ROUND);

  const $set = {};
  const changedFields = [];

  if (body.name !== undefined) {
    const name = body.name.trim();
    if (name !== round.name) {
      const entryCount = await QueueEntry.countDocuments({ roundId: round._id });
      if (entryCount > 0) throw conflict(RENAME_WITH_ENTRIES);
      if (name.toLowerCase() !== String(round.name).toLowerCase()) {
        await assertRoundNameFree(drive._id, name, round._id);
      }
    }
    $set.name = name;
    changedFields.push('name');
  }
  if (body.mode !== undefined) {
    $set.mode = body.mode;
    changedFields.push('mode');
  }
  if (body.dateTime !== undefined) {
    $set.dateTime = body.dateTime;
    changedFields.push('dateTime');
  }
  if (body.location !== undefined) {
    $set.location = normalizeLocation(body.location);
    changedFields.push('location');
  }

  let updated;
  try {
    updated = await InterviewRound.findOneAndUpdate(
      { _id: round._id, updatedAt: round.updatedAt },
      { $set },
      UPDATE_OPTIONS
    ).lean();
  } catch (err) {
    if (err && err.code === DUPLICATE_KEY) throw conflict(DUPLICATE_ROUND_NAME);
    throw err;
  }
  if (!updated) throw conflict(RELOAD_ROUND);

  const beforeSlice = roundAuditSlice(round);
  const afterSlice = roundAuditSlice(updated);
  const before = {};
  const after = {};
  for (const field of changedFields) {
    before[field] = beforeSlice[field];
    after[field] = afterSlice[field];
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.INTERVIEW_ROUND_CHANGED,
    entityType: 'InterviewRound',
    entityId: updated._id,
    driveId: updated.driveId,
    before,
    after,
  });

  const roundPanels = await Panel.find({ roundId: updated._id }).select('_id').lean();
  emitter.safely(() =>
    emitter.emitPanelUpdated({
      driveId: updated.driveId,
      roundId: updated._id,
      panelId: null,
      kind: 'round',
      panelIds: roundPanels.map((row) => row._id),
      userIds: [],
    })
  );

  return toRoundDto(updated);
}

async function listRounds({ user, query }) {
  assertManagerRole(user);

  const drive = await loadDriveOrDeny(user, query.driveId);
  await assertInterviewManager(user, drive, 'Drive');

  const rounds = await InterviewRound.find({ driveId: drive._id })
    .sort({ dateTime: 1, _id: 1 })
    .lean();

  const counts =
    rounds.length === 0
      ? []
      : await Panel.aggregate([
          { $match: { roundId: { $in: rounds.map((row) => row._id) } } },
          { $group: { _id: '$roundId', count: { $sum: 1 } } },
        ]);
  const countByRound = new Map(counts.map((row) => [String(row._id), row.count]));

  return {
    items: rounds.map((row) => ({
      ...toRoundDto(row),
      panelCount: countByRound.get(String(row._id)) || 0,
    })),
  };
}

async function validateVolunteers(driveId, volunteerIds) {
  if (!volunteerIds || volunteerIds.length === 0) return [];

  const ids = volunteerIds.map(String);
  const users = await User.find({ _id: { $in: ids } })
    .select('role active')
    .lean();
  const userById = new Map(users.map((row) => [idKey(row._id), row]));

  const assignments = await CoordinatorAssignment.find({
    userId: { $in: ids },
    driveId,
    active: true,
  })
    .select('userId functions')
    .lean();
  const assignmentByUser = new Map(assignments.map((row) => [idKey(row.userId), row]));

  const details = [];
  for (let index = 0; index < volunteerIds.length; index += 1) {
    const id = volunteerIds[index];
    const person = userById.get(idKey(id));
    const assignment = assignmentByUser.get(idKey(id));
    const ok =
      person &&
      person.active === true &&
      person.role === 'volunteer' &&
      assignment &&
      hasFunction(assignment, ['interview_rooms']);
    if (!ok) {
      details.push({ path: `body.volunteerIds.${index}`, message: BAD_VOLUNTEER });
    }
  }
  if (details.length > 0) throw badRequest(BAD_VOLUNTEER, details);
  return volunteerIds;
}

async function notifyPanelVolunteers(volunteerIds, round, panel) {
  if (!volunteerIds || volunteerIds.length === 0) return;
  await notificationService.runTrigger(async () => {
    const text = `You were assigned to panel ${panel.name} (${panel.room}) for round ${round.name}`;
    const message =
      text.length <= notificationService.MESSAGE_MAX
        ? text
        : `${text.slice(0, notificationService.MESSAGE_MAX - 1)}…`;
    return notificationService.notify(volunteerIds.map(String), {
      type: 'assignment',
      message,
      data: { driveId: panel.driveId, roundId: round._id, panelId: panel._id },
    });
  });
}

async function createPanel({ user, body, now = new Date() }) {
  assertManagerRole(user);

  const round = await loadRoundOrDeny(user, body.roundId);
  let drive = await loadDriveOrDeny(user, round.driveId);
  await assertInterviewManager(user, drive, 'Round');

  drive = (await closeIfExpired(drive._id, now)) || drive;
  assertDriveAllowsInterview(drive, DRIVE_STATUS_PANEL);

  const volunteerIds = await validateVolunteers(drive._id, body.volunteerIds || []);
  const name = body.name.trim();
  const room = body.room.trim();

  const saved = await Panel.create({
    roundId: round._id,
    driveId: round.driveId,
    name,
    room,
    volunteerIds,
    createdBy: user.id,
  });
  const plain = saved.toObject();

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.PANEL_CHANGED,
    entityType: 'Panel',
    entityId: plain._id,
    driveId: plain.driveId,
    before: null,
    after: panelAuditSlice(plain),
  });

  await notifyPanelVolunteers(volunteerIds, round, plain);

  emitter.safely(() =>
    emitter.emitPanelUpdated({
      driveId: plain.driveId,
      roundId: plain.roundId,
      panelId: plain._id,
      kind: 'panel',
      panelIds: [],
      userIds: volunteerIds.map(String),
    })
  );

  return toPanelDto(plain);
}

async function updatePanel({ user, id, body, now = new Date() }) {
  assertManagerRole(user);

  const panel = await loadPanelOrDeny(user, id);
  const round = await loadRoundOrDeny(user, panel.roundId);
  let drive = await loadDriveOrDeny(user, panel.driveId);
  await assertInterviewManager(user, drive, 'Panel');

  drive = (await closeIfExpired(drive._id, now)) || drive;
  assertDriveAllowsInterview(drive, DRIVE_STATUS_PANEL);

  const $set = {};
  const changedFields = [];
  let nextVolunteers = panel.volunteerIds || [];

  if (body.name !== undefined) {
    $set.name = body.name.trim();
    changedFields.push('name');
  }
  if (body.room !== undefined) {
    $set.room = body.room.trim();
    changedFields.push('room');
  }
  if (body.volunteerIds !== undefined) {
    nextVolunteers = await validateVolunteers(drive._id, body.volunteerIds);
    $set.volunteerIds = nextVolunteers;
    changedFields.push('volunteerIds');
  }

  const updated = await Panel.findOneAndUpdate(
    { _id: panel._id, updatedAt: panel.updatedAt },
    { $set },
    UPDATE_OPTIONS
  ).lean();
  if (!updated) throw conflict(RELOAD_PANEL);

  const beforeSlice = panelAuditSlice(panel);
  const afterSlice = panelAuditSlice(updated);
  const before = {};
  const after = {};
  for (const field of changedFields) {
    before[field] = beforeSlice[field];
    after[field] = afterSlice[field];
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.PANEL_CHANGED,
    entityType: 'Panel',
    entityId: updated._id,
    driveId: updated.driveId,
    before,
    after,
  });

  let volunteerUserIds = [];
  if (body.volunteerIds !== undefined) {
    const previous = new Set((panel.volunteerIds || []).map(idKey));
    const next = new Set((updated.volunteerIds || []).map(idKey));
    const newlyAdded = (updated.volunteerIds || []).filter((vid) => !previous.has(idKey(vid)));
    const removed = [...previous].filter((vid) => !next.has(vid));
    volunteerUserIds = [...new Set([...newlyAdded.map(String), ...removed.map(String)])];
    await notifyPanelVolunteers(newlyAdded, round, updated);

    for (const userId of removed) {
      emitter.safely(() =>
        emitter.revokeRooms({
          userId,
          driveId: updated.driveId,
          panelIds: [updated._id],
        })
      );
    }
  }

  emitter.safely(() =>
    emitter.emitPanelUpdated({
      driveId: updated.driveId,
      roundId: updated.roundId,
      panelId: updated._id,
      kind: 'panel',
      panelIds: [],
      userIds: volunteerUserIds,
    })
  );

  return toPanelDto(updated);
}

async function listPanels({ user, query }) {
  assertManagerRole(user);

  let filter;

  if (!isEmptyId(query.roundId)) {
    const round = await loadRoundOrDeny(user, query.roundId);
    const drive = await loadDriveOrDeny(user, round.driveId);
    await assertInterviewManager(user, drive, 'Round');
    filter = { roundId: round._id };
  } else {
    const drive = await loadDriveOrDeny(user, query.driveId);
    await assertInterviewManager(user, drive, 'Drive');
    filter = { driveId: drive._id };
  }

  const panels = await Panel.find(filter).sort({ room: 1, name: 1, _id: 1 }).lean();
  if (panels.length === 0) return { items: [] };

  const panelIds = panels.map((row) => row._id);
  const volunteerIdSet = new Set();
  for (const panel of panels) {
    for (const vid of panel.volunteerIds || []) volunteerIdSet.add(String(vid));
  }
  const volunteerIds = [...volunteerIdSet];

  const [entryCounts, volunteers] = await Promise.all([
    QueueEntry.aggregate([
      { $match: { panelId: { $in: panelIds } } },
      { $group: { _id: '$panelId', count: { $sum: 1 } } },
    ]),
    volunteerIds.length === 0
      ? Promise.resolve([])
      : User.find({ _id: { $in: volunteerIds } })
          .select('name')
          .lean(),
  ]);

  const countByPanel = new Map(entryCounts.map((row) => [String(row._id), row.count]));
  const nameById = new Map(volunteers.map((row) => [String(row._id), row.name]));

  return {
    items: panels.map((row) => ({
      ...toPanelDto(row),
      volunteers: (row.volunteerIds || []).map((vid) => ({
        id: vid,
        name: nameById.get(String(vid)) || null,
      })),
      entryCount: countByPanel.get(String(row._id)) || 0,
    })),
  };
}

module.exports = {
  assertInterviewManager,
  createRound,
  updateRound,
  listRounds,
  createPanel,
  updatePanel,
  listPanels,
};
