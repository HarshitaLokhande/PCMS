// Day 7: queue entries and boards (INT-2, INT-8; D191, D193, D200–D202).
const mongoose = require('mongoose');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const Application = require('../models/Application');
const Programme = require('../models/Programme');
const InterviewRound = require('../models/InterviewRound');
const Panel = require('../models/Panel');
const QueueEntry = require('../models/QueueEntry');
const { audit } = require('./auditService');
const { assertInterviewManager } = require('./interviewService');
const { findActiveAssignment, hasFunction } = require('./scopeService');
const { applicationScopeFor } = require('./studentScopeService');
const { loadDriveViewer, canViewDrive } = require('./driveAccess');
const { closeIfExpired } = require('./driveLifecycleService');
const notificationService = require('./notificationService');
const queuePipelineService = require('./queuePipelineService');
const { toPanelDto } = require('./interviewDto');
const { toQueueEntryDto } = require('./queueDto');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { formatIst } = require('../utils/formatIst');
const { QUEUE_TRANSITIONS, assertTransition } = require('../utils/transitions');
const { conflict, forbidden, notFound } = require('../utils/AppError');
const { QUEUE_STATUSES } = require('../models/enums');
const logger = require('../utils/logger');
const emitter = require('../sockets/emitter');

const DUPLICATE_KEY = 11000;
const MANAGER_ROLES = new Set(['admin', 'po', 'coordinator']);
const BOARD_ROLES = new Set(['admin', 'po', 'coordinator', 'volunteer']);
const ELIGIBLE_APP_STATUSES = new Set(['Shortlisted', 'InRound']);
const TERMINAL_QUEUE = new Set(['Completed', 'Absent']);
const PANEL_BOARD_LIMIT = 500;
const DRIVE_BOARD_LIMIT = 1000;
const MY_INTERVIEWS_LIMIT = 100;
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };

const CANNOT_ADD = 'This student cannot be added: no shortlisted application on this drive';
const ALREADY_IN_ROUND = 'This student is already in a queue for this round';
const DRIVE_NOT_IN_PROGRESS = 'Students can only be added to a queue while the drive is InProgress';
const STATUS_DRIVE_NOT_IN_PROGRESS = 'Queue status can only be updated while the drive is InProgress';
const REMOVE_NOT_NOT_ARRIVED = 'Only a NotArrived entry can be removed from the queue';
const ENTRY_CHANGED = 'The queue entry changed in the meantime. Reload it and try again.';
const ENTRY_OUTSIDE_SCOPE = 'This queue entry is outside your scope';
const OWN_RECORD = 'You cannot change the status of your own record';

const idKey = (id) => String(id).toLowerCase();
const sameId = (a, b) => a != null && b != null && idKey(a) === idKey(b);

function denyMissing(user, resource) {
  if (user.role === 'admin') throw notFound(`${resource} not found`);
  throw forbidden(`This ${resource.toLowerCase()} is outside your scope`);
}

function assertManagerRole(user) {
  if (!user || !MANAGER_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

function assertBoardRole(user) {
  if (!user || !BOARD_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

function fitMessage(text) {
  const value = String(text).trim();
  return value.length <= notificationService.MESSAGE_MAX
    ? value
    : `${value.slice(0, notificationService.MESSAGE_MAX - 1)}…`;
}

function roundSummary(round) {
  return {
    id: round._id,
    name: round.name,
    mode: round.mode,
    dateTime: round.dateTime,
    location: round.location == null || round.location === '' ? null : round.location,
  };
}

function emptyCounts() {
  return Object.fromEntries(QUEUE_STATUSES.map((status) => [status, 0]));
}

async function loadPanelOrDeny(user, id) {
  if (!mongoose.isObjectIdOrHexString(id)) denyMissing(user, 'Panel');
  const panel = await Panel.findById(id).lean();
  if (!panel) denyMissing(user, 'Panel');
  return panel;
}

async function loadEntryOrDeny(user, id) {
  if (!mongoose.isObjectIdOrHexString(id)) denyMissing(user, 'Queue entry');
  const entry = await QueueEntry.findById(id).lean();
  if (!entry) denyMissing(user, 'Queue entry');
  return entry;
}

async function loadDriveOrDeny(user, driveId, resourceName = 'Drive') {
  if (!mongoose.isObjectIdOrHexString(driveId)) denyMissing(user, resourceName);
  const drive = await Drive.findById(driveId).lean();
  if (!drive) denyMissing(user, resourceName);
  return drive;
}

// Volunteer rule from requirePanelAccess: listed on the panel and active interview_rooms on the drive.
async function assertVolunteerOnPanel(user, panel) {
  const listed = (panel.volunteerIds || []).some((vid) => sameId(vid, user.id));
  if (!listed) throw forbidden('This panel is outside your scope');
  const assignment = await findActiveAssignment(user.id, panel.driveId);
  if (!assignment || !hasFunction(assignment, ['interview_rooms'])) {
    throw forbidden('This panel is outside your scope');
  }
}

async function assertPanelBoardAccess(user, panel) {
  assertBoardRole(user);
  if (user.role === 'admin') return { assignment: null };

  if (user.role === 'volunteer') {
    await assertVolunteerOnPanel(user, panel);
    return { assignment: null };
  }

  const drive = await Drive.findById(panel.driveId).lean();
  if (!drive) throw forbidden('This panel is outside your scope');

  if (user.role === 'po') {
    const viewer = await loadDriveViewer(user);
    if (canViewDrive(viewer, drive) !== true) throw forbidden('This panel is outside your scope');
    return { assignment: null };
  }

  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, drive._id);
    if (!assignment || !hasFunction(assignment, ['interview_rooms'])) {
      throw forbidden('This panel is outside your scope');
    }
    return { assignment };
  }

  throw forbidden('You do not have permission to do this');
}

async function resolveAddScope(user, drive) {
  if (user.role === 'admin') return applicationScopeFor(user);
  if (user.role === 'po') return applicationScopeFor(user);
  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, drive._id);
    return applicationScopeFor(user, assignment);
  }
  return null;
}

async function resolveBoardScope(user, drive, assignment) {
  if (user.role === 'admin' || user.role === 'volunteer') return null;
  if (user.role === 'po') return applicationScopeFor(user);
  if (user.role === 'coordinator') return applicationScopeFor(user, assignment);
  return null;
}

function snapshotVisible(scope, snapshot) {
  if (!scope) return true;
  if (!snapshot) return false;
  return scope.covers(snapshot) === true;
}

async function loadSnapshotsByStudents(driveId, studentIds) {
  if (studentIds.length === 0) return new Map();
  const applications = await Application.find({
    driveId,
    studentId: { $in: studentIds },
  })
    .select('studentId profileSnapshot.name profileSnapshot.enrollmentNo profileSnapshot.programmeId profileSnapshot.departmentId profileSnapshot.categoryId')
    .lean();
  return new Map(applications.map((row) => [idKey(row.studentId), row]));
}

async function loadProgrammeNames(programmeIds) {
  if (programmeIds.length === 0) return new Map();
  const programmes = await Programme.find({ _id: { $in: programmeIds } })
    .select('name')
    .lean();
  return new Map(programmes.map((row) => [String(row._id), row.name]));
}

function toBoardEntryItem(entry, application, programmeName, includeStaffFields) {
  const snapshot = (application && application.profileSnapshot) || {};
  const item = {
    id: entry._id,
    status: entry.status,
    position: entry.position,
    updatedAt: entry.updatedAt,
    name: snapshot.name ?? null,
    enrollmentNo: snapshot.enrollmentNo ?? null,
  };
  if (includeStaffFields) {
    item.studentId = entry.studentId;
    item.programmeName = programmeName ?? null;
  }
  return item;
}

function compareEntries(a, b) {
  if (a.position !== b.position) return a.position - b.position;
  return String(a._id).localeCompare(String(b._id));
}

function queuePositionFor(entry, activeByPanel) {
  if (TERMINAL_QUEUE.has(entry.status)) return null;
  const peers = activeByPanel.get(idKey(entry.panelId)) || [];
  let earlier = 0;
  for (const peer of peers) {
    if (peer.position < entry.position) {
      earlier += 1;
    } else if (peer.position === entry.position && String(peer._id) < String(entry._id)) {
      earlier += 1;
    }
  }
  return earlier + 1;
}

async function addEntries({ user, panelId, body, now = new Date() }) {
  assertManagerRole(user);

  const panel = await loadPanelOrDeny(user, panelId);
  let drive = await loadDriveOrDeny(user, panel.driveId, 'Panel');
  await assertInterviewManager(user, drive, 'Panel');

  drive = (await closeIfExpired(drive._id, now)) || drive;
  if (!drive || drive.status !== 'InProgress') throw conflict(DRIVE_NOT_IN_PROGRESS);

  const studentIds = body.studentIds;
  const scope = await resolveAddScope(user, drive);

  const [applications, existingEntries, maxRow, round, company] = await Promise.all([
    Application.find({
      driveId: drive._id,
      studentId: { $in: studentIds },
      status: { $in: [...ELIGIBLE_APP_STATUSES] },
    })
      .select('studentId status profileSnapshot')
      .lean(),
    QueueEntry.find({
      roundId: panel.roundId,
      studentId: { $in: studentIds },
    })
      .select('studentId')
      .lean(),
    QueueEntry.findOne({ panelId: panel._id })
      .sort({ position: -1, _id: -1 })
      .select('position')
      .lean(),
    InterviewRound.findById(panel.roundId).lean(),
    Company.findById(drive.companyId).select('name').lean(),
  ]);

  const appByStudent = new Map(applications.map((row) => [idKey(row.studentId), row]));
  const existingStudents = new Set(existingEntries.map((row) => idKey(row.studentId)));

  let nextPosition = (maxRow && typeof maxRow.position === 'number' ? maxRow.position : 0) + 1;
  const errors = [];
  const created = [];
  const notifiedIds = [];

  for (let i = 0; i < studentIds.length; i += 1) {
    const studentId = studentIds[i];
    const index = i + 1;
    const key = idKey(studentId);

    if (existingStudents.has(key)) {
      errors.push({ index, studentId, message: ALREADY_IN_ROUND });
      continue;
    }

    const application = appByStudent.get(key);
    const covered =
      application &&
      ELIGIBLE_APP_STATUSES.has(application.status) &&
      scope &&
      scope.covers(application.profileSnapshot || {}) === true;
    if (!covered) {
      errors.push({ index, studentId, message: CANNOT_ADD });
      continue;
    }

    try {
      const saved = await QueueEntry.create({
        studentId,
        panelId: panel._id,
        roundId: panel.roundId,
        driveId: drive._id,
        status: 'NotArrived',
        position: nextPosition,
        updatedBy: user.id,
      });
      const plain = saved.toObject();
      nextPosition += 1;
      existingStudents.add(key);
      created.push(plain);
      notifiedIds.push(String(studentId));

      await audit({
        actorId: user.id,
        action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
        entityType: 'QueueEntry',
        entityId: plain._id,
        driveId: drive._id,
        before: null,
        after: {
          status: 'NotArrived',
          panelId: panel._id,
          roundId: panel.roundId,
          position: plain.position,
        },
      });
    } catch (err) {
      if (err && err.code === DUPLICATE_KEY) {
        existingStudents.add(key);
        errors.push({ index, studentId, message: ALREADY_IN_ROUND });
        continue;
      }
      throw err;
    }
  }

  if (notifiedIds.length > 0 && round) {
    const companyName = (company && company.name) || 'the company';
    const role = drive.roleTitle || 'a role';
    const when = formatIst(round.dateTime);
    const text = `Interview scheduled: ${round.name} for ${companyName} (${role}) on ${when}. Panel ${panel.name}, room ${panel.room}.`;
    await notificationService.runTrigger(() =>
      notificationService.notify(notifiedIds, {
        type: 'interview_scheduled',
        message: fitMessage(text),
        data: { driveId: drive._id, roundId: panel.roundId, panelId: panel._id },
      })
    );
  }

  if (created.length > 0) {
    emitter.safely(() =>
      emitter.emitQueueAdded({
        driveId: drive._id,
        panelId: panel._id,
        roundId: panel.roundId,
        entries: created,
      })
    );
  }

  return {
    total: studentIds.length,
    succeeded: created.length,
    failed: errors.length,
    errors,
    entries: created.map(toQueueEntryDto),
  };
}

async function removeEntry({ user, id, body, now = new Date() }) {
  assertManagerRole(user);

  const entry = await loadEntryOrDeny(user, id);
  const panel = await loadPanelOrDeny(user, entry.panelId);
  let drive = await loadDriveOrDeny(user, entry.driveId, 'Queue entry');
  await assertInterviewManager(user, drive, 'Queue entry');

  drive = (await closeIfExpired(drive._id, now)) || drive;

  if (user.role === 'po' || user.role === 'coordinator') {
    const assignment =
      user.role === 'coordinator' ? await findActiveAssignment(user.id, drive._id) : null;
    const scope = applicationScopeFor(user, assignment);
    const application = await Application.findOne({
      driveId: drive._id,
      studentId: entry.studentId,
    })
      .select('profileSnapshot')
      .lean();
    if (!scope || !application || scope.covers(application.profileSnapshot || {}) !== true) {
      throw forbidden('This queue entry is outside your scope');
    }
  }

  if (entry.status !== 'NotArrived') throw conflict(REMOVE_NOT_NOT_ARRIVED);

  const deleted = await QueueEntry.deleteOne({ _id: entry._id, status: 'NotArrived' });
  if (!deleted || deleted.deletedCount !== 1) throw conflict(ENTRY_CHANGED);

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
    entityType: 'QueueEntry',
    entityId: entry._id,
    driveId: entry.driveId,
    before: {
      status: 'NotArrived',
      panelId: entry.panelId,
      roundId: entry.roundId,
      position: entry.position,
    },
    after: null,
    reason: body.reason,
  });

  emitter.safely(() => emitter.emitQueueUpdated({ entry, action: 'removed' }));

  return { removed: true };
}

async function getPanelBoard({ user, panelId }) {
  assertBoardRole(user);

  const panel = await loadPanelOrDeny(user, panelId);
  const { assignment } = await assertPanelBoardAccess(user, panel);

  const drive = await Drive.findById(panel.driveId).lean();
  if (!drive) denyMissing(user, 'Panel');

  const scope = await resolveBoardScope(user, drive, assignment);
  const includeStaffFields = user.role !== 'volunteer';

  const [round, entries] = await Promise.all([
    InterviewRound.findById(panel.roundId).lean(),
    QueueEntry.find({ panelId: panel._id })
      .sort({ position: 1, _id: 1 })
      .limit(PANEL_BOARD_LIMIT)
      .lean(),
  ]);
  if (!round) denyMissing(user, 'Panel');

  const studentIds = entries.map((row) => row.studentId);
  const appsByStudent = await loadSnapshotsByStudents(drive._id, studentIds);

  const visible = [];
  for (const entry of entries) {
    const application = appsByStudent.get(idKey(entry.studentId));
    const snapshot = application && application.profileSnapshot;
    if (scope && !snapshotVisible(scope, snapshot)) continue;
    visible.push({ entry, application });
  }

  let programmeNames = new Map();
  if (includeStaffFields) {
    const programmeIds = [
      ...new Set(
        visible
          .map(({ application }) => application && application.profileSnapshot && application.profileSnapshot.programmeId)
          .filter((id) => id != null)
          .map(String)
      ),
    ];
    programmeNames = await loadProgrammeNames(programmeIds);
  }

  return {
    panel: {
      ...toPanelDto(panel),
      round: roundSummary(round),
    },
    entries: visible.map(({ entry, application }) => {
      const programmeId =
        application && application.profileSnapshot && application.profileSnapshot.programmeId;
      return toBoardEntryItem(
        entry,
        application,
        programmeId ? programmeNames.get(String(programmeId)) : null,
        includeStaffFields
      );
    }),
  };
}

async function getDriveBoard({ user, driveId }) {
  assertBoardRole(user);

  const drive = await loadDriveOrDeny(user, driveId);
  let assignment = null;
  let volunteerOnly = false;

  if (user.role === 'volunteer') {
    assignment = await findActiveAssignment(user.id, drive._id);
    if (!assignment || !hasFunction(assignment, ['interview_rooms'])) {
      throw forbidden('This drive is outside your scope');
    }
    volunteerOnly = true;
  } else {
    await assertInterviewManager(user, drive, 'Drive');
    if (user.role === 'coordinator') {
      assignment = await findActiveAssignment(user.id, drive._id);
    }
  }

  const scope = await resolveBoardScope(user, drive, assignment);
  const includeStaffFields = user.role !== 'volunteer';

  const [rounds, panels] = await Promise.all([
    InterviewRound.find({ driveId: drive._id }).sort({ dateTime: 1, _id: 1 }).lean(),
    Panel.find({ driveId: drive._id }).sort({ room: 1, name: 1, _id: 1 }).lean(),
  ]);

  let visiblePanels = panels;
  if (volunteerOnly) {
    visiblePanels = panels.filter((panel) =>
      (panel.volunteerIds || []).some((vid) => sameId(vid, user.id))
    );
    if (visiblePanels.length === 0) throw forbidden('This drive is outside your scope');
  }

  const panelIds = visiblePanels.map((row) => row._id);
  const entries =
    panelIds.length === 0
      ? []
      : await QueueEntry.find({ panelId: { $in: panelIds } })
          .sort({ position: 1, _id: 1 })
          .lean();

  const studentIds = [...new Set(entries.map((row) => String(row.studentId)))];
  const appsByStudent = await loadSnapshotsByStudents(drive._id, studentIds);

  const entriesByPanel = new Map();
  for (const panel of visiblePanels) entriesByPanel.set(idKey(panel._id), []);

  for (const entry of entries) {
    const application = appsByStudent.get(idKey(entry.studentId));
    const snapshot = application && application.profileSnapshot;
    if (scope && !snapshotVisible(scope, snapshot)) continue;
    const key = idKey(entry.panelId);
    const list = entriesByPanel.get(key);
    if (list) list.push({ entry, application });
  }

  for (const list of entriesByPanel.values()) {
    list.sort((a, b) => compareEntries(a.entry, b.entry));
  }

  let programmeNames = new Map();
  if (includeStaffFields) {
    const programmeIds = [
      ...new Set(
        [...entriesByPanel.values()]
          .flat()
          .map(({ application }) => application && application.profileSnapshot && application.profileSnapshot.programmeId)
          .filter((id) => id != null)
          .map(String)
      ),
    ];
    programmeNames = await loadProgrammeNames(programmeIds);
  }

  const panelsByRound = new Map();
  for (const panel of visiblePanels) {
    const key = idKey(panel.roundId);
    if (!panelsByRound.has(key)) panelsByRound.set(key, []);
    panelsByRound.get(key).push(panel);
  }

  let remaining = DRIVE_BOARD_LIMIT;
  const roundItems = [];

  for (const round of rounds) {
    const roundPanels = panelsByRound.get(idKey(round._id)) || [];
    if (roundPanels.length === 0 && volunteerOnly) continue;

    const panelItems = roundPanels.map((panel) => {
      const list = entriesByPanel.get(idKey(panel._id)) || [];
      const counts = emptyCounts();
      for (const { entry } of list) {
        if (counts[entry.status] !== undefined) counts[entry.status] += 1;
      }

      let shown = [];
      if (remaining > 0) {
        if (list.length > remaining) {
          shown = list.slice(0, remaining);
          remaining = 0;
        } else {
          shown = list;
          remaining -= list.length;
        }
      }

      return {
        panel: toPanelDto(panel),
        counts,
        entries: shown.map(({ entry, application }) => {
          const programmeId =
            application && application.profileSnapshot && application.profileSnapshot.programmeId;
          return toBoardEntryItem(
            entry,
            application,
            programmeId ? programmeNames.get(String(programmeId)) : null,
            includeStaffFields
          );
        }),
      };
    });

    roundItems.push({
      round: roundSummary(round),
      panels: panelItems,
    });
  }

  const totalVisible = [...entriesByPanel.values()].reduce((sum, list) => sum + list.length, 0);
  return { rounds: roundItems, truncated: totalVisible > DRIVE_BOARD_LIMIT };
}

async function assertQueueStatusAccess(user, entry) {
  if (user.role === 'admin') return;

  if (user.role === 'volunteer') {
    const panel = await Panel.findById(entry.panelId).lean();
    if (!panel) throw forbidden(ENTRY_OUTSIDE_SCOPE);
    try {
      await assertVolunteerOnPanel(user, panel);
    } catch {
      throw forbidden(ENTRY_OUTSIDE_SCOPE);
    }
    return;
  }

  const drive = await Drive.findById(entry.driveId).lean();
  if (!drive) throw forbidden(ENTRY_OUTSIDE_SCOPE);

  const application = await Application.findOne({
    driveId: entry.driveId,
    studentId: entry.studentId,
  })
    .select('profileSnapshot')
    .lean();
  const snapshot = (application && application.profileSnapshot) || null;

  if (user.role === 'po') {
    const viewer = await loadDriveViewer(user);
    if (canViewDrive(viewer, drive) !== true) throw forbidden(ENTRY_OUTSIDE_SCOPE);
    const scope = applicationScopeFor(user);
    if (!scope || !snapshot || scope.covers(snapshot) !== true) throw forbidden(ENTRY_OUTSIDE_SCOPE);
    return;
  }

  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, entry.driveId);
    if (!assignment || !hasFunction(assignment, ['interview_rooms'])) {
      throw forbidden(ENTRY_OUTSIDE_SCOPE);
    }
    const scope = applicationScopeFor(user, assignment);
    if (!scope || !snapshot || scope.covers(snapshot) !== true) throw forbidden(ENTRY_OUTSIDE_SCOPE);
    return;
  }

  throw forbidden('You do not have permission to do this');
}

async function toBoardItemForCaller(user, entry) {
  const includeStaffFields = user.role !== 'volunteer';
  const appsByStudent = await loadSnapshotsByStudents(entry.driveId, [entry.studentId]);
  const application = appsByStudent.get(idKey(entry.studentId));
  let programmeName = null;
  if (includeStaffFields) {
    const programmeId =
      application && application.profileSnapshot && application.profileSnapshot.programmeId;
    if (programmeId != null) {
      const names = await loadProgrammeNames([programmeId]);
      programmeName = names.get(String(programmeId)) ?? null;
    }
  }
  return toBoardEntryItem(entry, application, programmeName, includeStaffFields);
}

async function notifyCalledToWaitingRoom(entry, drive) {
  await notificationService.runTrigger(async () => {
    const [panel, round, company] = await Promise.all([
      Panel.findById(entry.panelId).select('name room').lean(),
      InterviewRound.findById(entry.roundId).select('name').lean(),
      Company.findById(drive.companyId).select('name').lean(),
    ]);
    if (!panel || !round) return 0;
    const companyName = (company && company.name) || 'the company';
    const text = fitMessage(
      `Please come to the waiting room for ${round.name}. Panel ${panel.name}, room ${panel.room}. ${companyName}`
    );
    return notificationService.notify([entry.studentId], {
      type: 'queue_status',
      message: text,
      data: {
        driveId: entry.driveId,
        roundId: entry.roundId,
        panelId: entry.panelId,
        entryId: entry._id,
      },
    });
  });
}

// INT-3, INT-4, INT-9; D192, D203. Atomic status move with board-shaped response.
async function updateStatus({ user, id, body, now = new Date() }) {
  assertBoardRole(user);

  const entry = await loadEntryOrDeny(user, id);

  // D28 / T-Q5: nobody may change the status of their own queue entry.
  if (sameId(entry.studentId, user.id)) throw forbidden(OWN_RECORD);

  await assertQueueStatusAccess(user, entry);

  let drive = await Drive.findById(entry.driveId).lean();
  if (!drive) {
    if (user.role === 'admin') throw notFound('Queue entry not found');
    throw forbidden(ENTRY_OUTSIDE_SCOPE);
  }
  drive = (await closeIfExpired(drive._id, now)) || drive;
  if (!drive || drive.status !== 'InProgress') throw conflict(STATUS_DRIVE_NOT_IN_PROGRESS);

  const nextStatus = body.status;
  assertTransition(QUEUE_TRANSITIONS, entry.status, nextStatus, 'queue entry');

  const updated = await QueueEntry.findOneAndUpdate(
    { _id: entry._id, status: entry.status },
    { $set: { status: nextStatus, updatedBy: user.id } },
    UPDATE_OPTIONS
  ).lean();
  if (!updated) throw conflict(ENTRY_CHANGED);

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.QUEUE_STATUS_CHANGED,
    entityType: 'QueueEntry',
    entityId: updated._id,
    driveId: updated.driveId,
    before: { status: entry.status },
    after: { status: updated.status },
    reason: body.note,
  });

  if (updated.status === 'CalledToWaitingRoom') {
    await notifyCalledToWaitingRoom(updated, drive);
  }

  try {
    await queuePipelineService.afterQueueChange({
      entry: updated,
      previousStatus: entry.status,
      actor: user,
      now,
    });
  } catch (err) {
    logger.error((err && err.name) || 'Error');
  }

  const boardEntry = await toBoardItemForCaller(user, updated);
  emitter.safely(() => emitter.emitQueueUpdated({ entry: updated, action: 'status' }));
  return boardEntry;
}

async function listMyInterviews({ user }) {
  if (!user || user.role !== 'student') {
    throw forbidden('You do not have permission to do this');
  }

  const entries = await QueueEntry.find({ studentId: user.id }).lean();
  if (entries.length === 0) return { items: [] };

  const roundIds = [...new Set(entries.map((row) => String(row.roundId)))];
  const panelIds = [...new Set(entries.map((row) => String(row.panelId)))];
  const driveIds = [...new Set(entries.map((row) => String(row.driveId)))];

  const [rounds, panels, drives, activePeers] = await Promise.all([
    InterviewRound.find({ _id: { $in: roundIds } }).lean(),
    Panel.find({ _id: { $in: panelIds } })
      .select('name room')
      .lean(),
    Drive.find({ _id: { $in: driveIds } })
      .select('companyId roleTitle')
      .lean(),
    QueueEntry.find({
      panelId: { $in: panelIds },
      status: { $nin: [...TERMINAL_QUEUE] },
    })
      .select('_id panelId position')
      .lean(),
  ]);

  const companyIds = [...new Set(drives.map((row) => String(row.companyId)))];
  const companies =
    companyIds.length === 0
      ? []
      : await Company.find({ _id: { $in: companyIds } })
          .select('name')
          .lean();

  const roundById = new Map(rounds.map((row) => [idKey(row._id), row]));
  const panelById = new Map(panels.map((row) => [idKey(row._id), row]));
  const driveById = new Map(drives.map((row) => [idKey(row._id), row]));
  const companyById = new Map(companies.map((row) => [idKey(row._id), row]));

  const activeByPanel = new Map();
  for (const peer of activePeers) {
    const key = idKey(peer.panelId);
    if (!activeByPanel.has(key)) activeByPanel.set(key, []);
    activeByPanel.get(key).push(peer);
  }

  const items = [];
  for (const entry of entries) {
    const round = roundById.get(idKey(entry.roundId));
    const panel = panelById.get(idKey(entry.panelId));
    const drive = driveById.get(idKey(entry.driveId));
    if (!round || !panel || !drive) continue;
    const company = companyById.get(idKey(drive.companyId));
    items.push({
      entry,
      round,
      panel,
      drive,
      company,
      sortAt: round.dateTime ? new Date(round.dateTime).getTime() : 0,
    });
  }

  items.sort((a, b) => {
    if (b.sortAt !== a.sortAt) return b.sortAt - a.sortAt;
    return String(b.entry._id).localeCompare(String(a.entry._id));
  });

  return {
    items: items.slice(0, MY_INTERVIEWS_LIMIT).map(({ entry, round, panel, drive, company }) => ({
      id: entry._id,
      status: entry.status,
      queuePosition: queuePositionFor(entry, activeByPanel),
      round: {
        name: round.name,
        mode: round.mode,
        dateTime: round.dateTime,
        location: round.location == null || round.location === '' ? null : round.location,
      },
      panel: { name: panel.name, room: panel.room },
      drive: {
        id: drive._id,
        companyName: (company && company.name) || null,
        roleTitle: drive.roleTitle ?? null,
      },
    })),
  };
}

module.exports = {
  addEntries,
  removeEntry,
  updateStatus,
  getPanelBoard,
  getDriveBoard,
  listMyInterviews,
  assertVolunteerOnPanel,
};
