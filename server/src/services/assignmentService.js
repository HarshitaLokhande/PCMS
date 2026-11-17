// D188: who may assign coordinators and volunteers per drive (AUTH-9, AUTH-10).
const mongoose = require('mongoose');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');
const User = require('../models/User');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const Programme = require('../models/Programme');
const { audit } = require('./auditService');
const { findActiveAssignment, hasFunction } = require('./scopeService');
const { loadDriveViewer, canViewDrive, driveFilterFor } = require('./driveAccess');
const notificationService = require('./notificationService');
const { toAssignmentDto, toScopeDto } = require('./assignmentDto');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { escapeRegex } = require('../utils/escapeRegex');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');
const Panel = require('../models/Panel');
const emitter = require('../sockets/emitter');

const DUPLICATE_KEY = 11000;
const ASSIGNEE_ROLES = new Set(['coordinator', 'volunteer']);
const MANAGER_ROLES = new Set(['admin', 'po', 'coordinator']);
const UPDATE_OPTIONS = { returnDocument: 'after', runValidators: true };
const ALREADY_ASSIGNED =
  'This user is already assigned to this drive. Edit the existing assignment.';
const RELOAD_MESSAGE = 'The assignment changed while you were editing it. Reload it and try again.';
const COMPLETED_DRIVE = 'This drive is completed, so assignments cannot be changed';
const SELF_ASSIGN = 'You cannot assign yourself';
const SELF_EDIT = 'You cannot change your own assignment';
const OWNERSHIP_ONLY = 'You can change only assignments you made';
const BAD_ASSIGNEE = 'Assignee must be an active coordinator or volunteer';
const SCOPE_REQUIRED = 'A coordinator assignment needs a scope with a department, category or programme';

const FUNCTION_WORDS = Object.freeze({
  registration_verification: 'registration and verification',
  assessment: 'assessment',
  interview_rooms: 'interview and rooms',
  movement_attendance: 'movement and attendance',
  results_status: 'results and status',
  company_communication: 'company communication',
});

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
const isEmptyId = (id) => id == null || id === '';
const idKey = (id) => String(id).toLowerCase();
const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));
const emptyPage = (page, limit) => ({ items: [], meta: { page, limit, total: 0 } });

function isUsableScope(scope) {
  if (!scope) return false;
  const programmeIds = scope.programmeIds || [];
  return !isEmptyId(scope.departmentId) || !isEmptyId(scope.categoryId) || programmeIds.length > 0;
}

function normalizeScope(scope) {
  if (!scope) return null;
  const departmentId = isEmptyId(scope.departmentId) ? null : scope.departmentId;
  const categoryId = isEmptyId(scope.categoryId) ? null : scope.categoryId;
  const programmeIds = Array.isArray(scope.programmeIds) ? [...scope.programmeIds] : [];
  if (departmentId == null && categoryId == null && programmeIds.length === 0) return null;
  return { departmentId, categoryId, programmeIds };
}

function auditSlice(assignment) {
  return {
    functions: [...(assignment.functions || [])],
    scope: toScopeDto(assignment.scope),
    active: assignment.active === true,
  };
}

function functionsEqual(a, b) {
  const left = [...(a || [])].sort();
  const right = [...(b || [])].sort();
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function scopeEqual(a, b) {
  const left = toScopeDto(a);
  const right = toScopeDto(b);
  const sameNullable = (x, y) => (x == null && y == null) || sameId(x, y);
  if (!sameNullable(left.departmentId, right.departmentId)) return false;
  if (!sameNullable(left.categoryId, right.categoryId)) return false;
  const leftIds = left.programmeIds.map(idKey).sort();
  const rightIds = right.programmeIds.map(idKey).sort();
  return leftIds.length === rightIds.length && leftIds.every((value, index) => value === rightIds[index]);
}

function assertManager(user) {
  if (!user || !MANAGER_ROLES.has(user.role)) {
    throw forbidden('You do not have permission to do this');
  }
}

function denyMissing(user, resource) {
  if (user.role === 'admin') throw notFound(`${resource} not found`);
  throw forbidden(`This ${resource.toLowerCase()} is outside your scope`);
}

// Empty parts in the caller's scope mean any; set parts must equal or contain the sent parts (D188).
function scopeWithinCaller(callerScope, sentScope) {
  if (!sentScope) return true;
  if (!callerScope) return !isUsableScope(sentScope);

  if (!isEmptyId(callerScope.departmentId)) {
    if (isEmptyId(sentScope.departmentId) || !sameId(callerScope.departmentId, sentScope.departmentId)) {
      return false;
    }
  }
  if (!isEmptyId(callerScope.categoryId)) {
    if (isEmptyId(sentScope.categoryId) || !sameId(callerScope.categoryId, sentScope.categoryId)) {
      return false;
    }
  }

  const callerProgrammes = callerScope.programmeIds || [];
  if (callerProgrammes.length > 0) {
    const sentProgrammes = sentScope.programmeIds || [];
    if (sentProgrammes.length === 0) return false;
    const allowed = new Set(callerProgrammes.map(idKey));
    if (!sentProgrammes.every((id) => allowed.has(idKey(id)))) return false;
  }
  return true;
}

async function mayManageDrive(user, drive) {
  if (!user || !drive) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'po') {
    const viewer = await loadDriveViewer(user);
    return canViewDrive(viewer, drive) === true;
  }
  if (user.role === 'coordinator') {
    const assignment = await findActiveAssignment(user.id, drive._id || drive.id);
    return Boolean(assignment && hasFunction(assignment, ['interview_rooms']));
  }
  return false;
}

// Assignee role/active are checked separately; this covers department, category, volunteer-only and function subset.
function mayAssignUser(user, assignee, { functions, scope } = {}, ownAssignment = null) {
  if (!user || !assignee || !ASSIGNEE_ROLES.has(assignee.role) || assignee.active !== true) return false;

  if (user.role === 'admin') return true;

  if (user.role === 'po') {
    if (isEmptyId(user.departmentId) || !sameId(assignee.departmentId, user.departmentId)) return false;
    if (!isEmptyId(user.categoryId) && !sameId(assignee.categoryId, user.categoryId)) return false;
    if (scope) {
      if (!isEmptyId(scope.departmentId) && !sameId(scope.departmentId, user.departmentId)) return false;
      if (!isEmptyId(user.categoryId) && !isEmptyId(scope.categoryId) && !sameId(scope.categoryId, user.categoryId)) {
        return false;
      }
    }
    return true;
  }

  if (user.role === 'coordinator') {
    if (assignee.role !== 'volunteer') return false;
    if (!isEmptyId(user.departmentId) && !sameId(assignee.departmentId, user.departmentId)) return false;
    if (!ownAssignment || !hasFunction(ownAssignment, ['interview_rooms'])) return false;
    const granted = ownAssignment.functions || [];
    if (!(functions || []).every((fn) => granted.includes(fn))) return false;
    if (scope && !scopeWithinCaller(ownAssignment.scope, scope)) return false;
    return true;
  }

  return false;
}

async function assertPoProgrammes(user, programmeIds) {
  if (!programmeIds || programmeIds.length === 0) return;
  if (isEmptyId(user.departmentId)) throw forbidden('This scope is outside your department');
  const filter = {
    _id: { $in: programmeIds.map(toObjectId) },
    departmentId: toObjectId(user.departmentId),
  };
  if (!isEmptyId(user.categoryId)) {
    filter.categoryId = toObjectId(user.categoryId);
  }
  const count = await Programme.countDocuments(filter);
  if (count !== programmeIds.length) {
    throw forbidden('This scope is outside your department');
  }
}

// D197: force PO scope inside the PO's department and category; reject differing sent values.
async function resolvePoScope(user, bodyScope) {
  if (isEmptyId(user.departmentId)) {
    throw forbidden('This scope is outside your department');
  }

  const sent = bodyScope && typeof bodyScope === 'object' ? bodyScope : {};
  const sentDepartmentId = isEmptyId(sent.departmentId) ? null : sent.departmentId;
  const sentCategoryId = isEmptyId(sent.categoryId) ? null : sent.categoryId;
  const programmeIds = Array.isArray(sent.programmeIds) ? [...sent.programmeIds] : [];

  if (sentDepartmentId != null && !sameId(sentDepartmentId, user.departmentId)) {
    throw forbidden('This scope is outside your department');
  }
  if (!isEmptyId(user.categoryId) && sentCategoryId != null && !sameId(sentCategoryId, user.categoryId)) {
    throw forbidden('This scope is outside your department');
  }

  await assertPoProgrammes(user, programmeIds);

  return normalizeScope({
    departmentId: user.departmentId,
    categoryId: !isEmptyId(user.categoryId) ? user.categoryId : sentCategoryId,
    programmeIds,
  });
}

function poMayManageStoredScope(user, storedScope) {
  if (!storedScope || isEmptyId(storedScope.departmentId) || !sameId(storedScope.departmentId, user.departmentId)) {
    return false;
  }
  if (!isEmptyId(user.categoryId)) {
    if (isEmptyId(storedScope.categoryId) || !sameId(storedScope.categoryId, user.categoryId)) {
      return false;
    }
  }
  return true;
}

function requireCoordinatorScope(scope) {
  if (!isUsableScope(scope)) {
    throw badRequest(SCOPE_REQUIRED, [
      { path: 'body.scope', message: 'Provide at least one of departmentId, categoryId or programmeIds' },
    ]);
  }
}

async function resolveCreateScope(user, bodyScope, assigneeRole) {
  const scope = user.role === 'po' ? await resolvePoScope(user, bodyScope) : normalizeScope(bodyScope);

  if (assigneeRole === 'coordinator') requireCoordinatorScope(scope);
  return scope;
}

async function loadAssignee(user, userId) {
  if (!mongoose.isObjectIdOrHexString(userId)) denyMissing(user, 'User');
  const assignee = await User.findById(userId).lean();
  if (!assignee) denyMissing(user, 'User');
  return assignee;
}

async function loadDriveOrDeny(user, driveId) {
  if (!mongoose.isObjectIdOrHexString(driveId)) denyMissing(user, 'Drive');
  const drive = await Drive.findById(driveId).lean();
  if (!drive) denyMissing(user, 'Drive');
  return drive;
}

async function assertCanManageAssignment(user, { assignee, drive, functions, scope, ownAssignment }) {
  if (!(await mayManageDrive(user, drive))) {
    throw forbidden('This drive is outside your scope');
  }
  if (!mayAssignUser(user, assignee, { functions, scope }, ownAssignment)) {
    throw forbidden('You cannot assign this user for this drive');
  }
  if (user.role === 'po' && scope) await assertPoProgrammes(user, scope.programmeIds);
}

async function companyNameOf(drive) {
  const company = await Company.findById(drive.companyId).select('name').lean();
  return company ? company.name : 'a company';
}

function functionsInWords(functions) {
  return (functions || []).map((fn) => FUNCTION_WORDS[fn] || fn.replace(/_/g, ' ')).join(', ');
}

async function notifyAssignee(assigneeId, drive, functions) {
  await notificationService.runTrigger(async () => {
    const companyName = await companyNameOf(drive);
    const roleTitle = drive.roleTitle || 'a role';
    const message = `You were assigned to ${companyName}, ${roleTitle}: ${functionsInWords(functions)}`;
    return notificationService.notify([String(assigneeId)], {
      type: 'assignment',
      message: message.length <= notificationService.MESSAGE_MAX ? message : `${message.slice(0, notificationService.MESSAGE_MAX - 1)}…`,
      data: { driveId: drive._id },
    });
  });
}

async function createAssignment({ user, body, now: _now = new Date() }) {
  assertManager(user);
  if (sameId(body.userId, user.id)) throw forbidden(SELF_ASSIGN);

  const assignee = await loadAssignee(user, body.userId);
  if (assignee.active !== true || !ASSIGNEE_ROLES.has(assignee.role)) {
    throw badRequest(BAD_ASSIGNEE, [{ path: 'body.userId', message: BAD_ASSIGNEE }]);
  }

  const drive = await loadDriveOrDeny(user, body.driveId);
  // D206: manage right before Completed, so a forbidden caller never learns the status.
  if (!(await mayManageDrive(user, drive))) {
    throw forbidden('This drive is outside your scope');
  }
  if (drive.status === 'Completed') throw conflict(COMPLETED_DRIVE);

  const scope = await resolveCreateScope(user, body.scope, assignee.role);
  const ownAssignment =
    user.role === 'coordinator' ? await findActiveAssignment(user.id, drive._id) : null;

  await assertCanManageAssignment(user, {
    assignee,
    drive,
    functions: body.functions,
    scope,
    ownAssignment,
  });

  if (await CoordinatorAssignment.exists({ userId: body.userId, driveId: body.driveId })) {
    throw conflict(ALREADY_ASSIGNED);
  }

  let saved;
  try {
    saved = await CoordinatorAssignment.create({
      userId: body.userId,
      driveId: body.driveId,
      functions: body.functions,
      ...(scope ? { scope } : {}),
      assignedBy: user.id,
      active: true,
    });
  } catch (err) {
    if (err && err.code === DUPLICATE_KEY) throw conflict(ALREADY_ASSIGNED);
    throw err;
  }

  const plain = saved.toObject();
  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.ASSIGNMENT_CHANGED,
    entityType: 'CoordinatorAssignment',
    entityId: plain._id,
    driveId: plain.driveId,
    before: null,
    after: auditSlice(plain),
  });

  await notifyAssignee(plain.userId, drive, plain.functions);

  emitter.safely(() =>
    emitter.emitPanelUpdated({
      driveId: plain.driveId,
      roundId: null,
      panelId: null,
      kind: 'assignment',
      panelIds: [],
      userIds: [String(plain.userId)],
    })
  );

  return toAssignmentDto(plain);
}

async function loadAssignmentOrDeny(user, id) {
  if (!mongoose.isObjectIdOrHexString(id)) denyMissing(user, 'Assignment');
  const assignment = await CoordinatorAssignment.findById(id).lean();
  if (!assignment) denyMissing(user, 'Assignment');
  return assignment;
}

async function updateAssignment({ user, id, body, now: _now = new Date() }) {
  assertManager(user);

  const assignment = await loadAssignmentOrDeny(user, id);
  if (sameId(assignment.userId, user.id)) throw forbidden(SELF_EDIT);

  // D210: load assignee without failing on active/role; missing user still 404/403 via loadAssignee.
  const assignee = await loadAssignee(user, assignment.userId);

  const drive = await loadDriveOrDeny(user, assignment.driveId);
  // D206: manage right before Completed, so a forbidden caller never learns the status.
  if (!(await mayManageDrive(user, drive))) {
    throw forbidden('This drive is outside your scope');
  }
  // D209: a coordinator may change only assignments they made (after drive access, before other checks).
  if (user.role === 'coordinator' && !sameId(assignment.assignedBy, user.id)) {
    throw forbidden(OWNERSHIP_ONLY);
  }
  if (drive.status === 'Completed') throw conflict(COMPLETED_DRIVE);

  if (user.role === 'po' && !poMayManageStoredScope(user, assignment.scope)) {
    throw forbidden('This assignment is outside your scope');
  }

  // D210: assignee state after PO stored-scope; { active: false } alone may switch off a stale row.
  const deactivateOnly =
    body.active === false && body.functions === undefined && body.scope === undefined;
  const assigneeUsable = assignee.active === true && ASSIGNEE_ROLES.has(assignee.role);
  if (!deactivateOnly && !assigneeUsable) {
    throw badRequest(BAD_ASSIGNEE);
  }

  const nextFunctions = body.functions !== undefined ? body.functions : assignment.functions;
  const nextScope =
    body.scope !== undefined
      ? user.role === 'po'
        ? await resolvePoScope(user, body.scope)
        : normalizeScope(body.scope)
      : normalizeScope(assignment.scope);
  const nextActive = body.active !== undefined ? body.active : assignment.active;

  if (body.scope !== undefined && assignee.role === 'coordinator') requireCoordinatorScope(nextScope);

  // Stale-assignee deactivate already passed drive/ownership/PO-scope; mayAssignUser would 403 on state.
  if (assigneeUsable) {
    const ownAssignment =
      user.role === 'coordinator' ? await findActiveAssignment(user.id, drive._id) : null;

    await assertCanManageAssignment(user, {
      assignee,
      drive,
      functions: nextFunctions,
      scope: nextScope,
      ownAssignment,
    });
  }

  const $set = {};
  const changedFields = [];
  if (body.functions !== undefined) {
    $set.functions = nextFunctions;
    changedFields.push('functions');
  }
  if (body.scope !== undefined) {
    $set.scope = nextScope;
    changedFields.push('scope');
  }
  if (body.active !== undefined) {
    $set.active = nextActive;
    changedFields.push('active');
  }

  const updated = await CoordinatorAssignment.findOneAndUpdate(
    { _id: assignment._id, updatedAt: assignment.updatedAt },
    { $set },
    UPDATE_OPTIONS
  ).lean();
  if (!updated) throw conflict(RELOAD_MESSAGE);

  const beforeSlice = auditSlice(assignment);
  const afterSlice = auditSlice(updated);
  const before = {};
  const after = {};
  for (const field of changedFields) {
    before[field] = beforeSlice[field];
    after[field] = afterSlice[field];
  }

  await audit({
    actorId: user.id,
    action: AUDIT_ACTIONS.ASSIGNMENT_CHANGED,
    entityType: 'CoordinatorAssignment',
    entityId: updated._id,
    driveId: updated.driveId,
    before,
    after,
  });

  const shouldNotify =
    (body.functions !== undefined && !functionsEqual(assignment.functions, updated.functions)) ||
    (body.scope !== undefined && !scopeEqual(assignment.scope, updated.scope)) ||
    (body.active !== undefined && assignment.active !== updated.active);
  if (shouldNotify) {
    await notifyAssignee(updated.userId, drive, updated.functions);
  }

  const lostInterviewRooms =
    (assignment.active === true && updated.active === false) ||
    (hasFunction(assignment, ['interview_rooms']) && !hasFunction(updated, ['interview_rooms']));
  if (lostInterviewRooms) {
    const drivePanels = await Panel.find({ driveId: updated.driveId }).select('_id').lean();
    emitter.safely(() =>
      emitter.revokeRooms({
        userId: String(updated.userId),
        driveId: updated.driveId,
        panelIds: drivePanels.map((row) => row._id),
      })
    );
  }

  emitter.safely(() =>
    emitter.emitPanelUpdated({
      driveId: updated.driveId,
      roundId: null,
      panelId: null,
      kind: 'assignment',
      panelIds: [],
      userIds: [String(updated.userId)],
    })
  );

  return toAssignmentDto(updated);
}

async function loadDriveSummaries(driveIds, { includeStatus = false } = {}) {
  if (driveIds.length === 0) return new Map();
  const drives = await Drive.find({ _id: { $in: driveIds } })
    .select('companyId roleTitle status')
    .lean();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies =
    companyIds.length > 0
      ? await Company.find({ _id: { $in: companyIds } })
          .select('name')
          .lean()
      : [];
  const companyById = new Map(companies.map((row) => [String(row._id), row.name]));
  return new Map(
    drives.map((drive) => [
      String(drive._id),
      {
        id: drive._id,
        companyName: companyById.get(String(drive.companyId)) || null,
        roleTitle: drive.roleTitle || null,
        ...(includeStatus ? { status: drive.status } : {}),
      },
    ])
  );
}

async function enrichListItems(assignments) {
  if (assignments.length === 0) return [];
  // Assignees and assigners in one User query (D209); never one find per row.
  const userIds = [
    ...new Set(
      assignments.flatMap((row) => {
        const ids = [String(row.userId)];
        if (row.assignedBy != null && row.assignedBy !== '') ids.push(String(row.assignedBy));
        return ids;
      })
    ),
  ];
  const driveIds = [...new Set(assignments.map((row) => String(row.driveId)))];
  const [users, driveById] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select('name role')
      .lean(),
    loadDriveSummaries(driveIds),
  ]);
  const userById = new Map(users.map((row) => [String(row._id), row]));
  return assignments.map((row) => {
    const person = userById.get(String(row.userId));
    const assigner = row.assignedBy != null ? userById.get(String(row.assignedBy)) : null;
    return {
      ...toAssignmentDto(row),
      // List-only shape: assignedBy { id, name }; create/update/mine keep the raw id from toAssignmentDto.
      assignedBy: {
        id: row.assignedBy,
        name: assigner ? assigner.name : null,
      },
      user: person ? { name: person.name, role: person.role } : { name: null, role: null },
      drive: driveById.get(String(row.driveId)) || {
        id: row.driveId,
        companyName: null,
        roleTitle: null,
      },
    };
  });
}

async function listAssignments({ user, query }) {
  assertManager(user);
  const { driveId, userId, active, page, limit } = query;
  const filter = {};
  if (driveId) filter.driveId = toObjectId(driveId);
  if (userId) filter.userId = toObjectId(userId);
  if (active !== undefined) filter.active = active;

  if (user.role === 'admin') {
    const [rows, total] = await Promise.all([
      CoordinatorAssignment.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      CoordinatorAssignment.countDocuments(filter),
    ]);
    return { items: await enrichListItems(rows), meta: { page, limit, total } };
  }

  if (user.role === 'po') {
    if (isEmptyId(user.departmentId)) return emptyPage(page, limit);

    const viewer = await loadDriveViewer(user);
    const driveFilter = driveFilterFor(viewer);
    if (!driveFilter) return emptyPage(page, limit);

    const assigneeFilter = {
      role: { $in: ['coordinator', 'volunteer'] },
      departmentId: toObjectId(user.departmentId),
    };
    if (!isEmptyId(user.categoryId)) assigneeFilter.categoryId = toObjectId(user.categoryId);

    const [visibleDrives, assignees] = await Promise.all([
      Drive.find(driveFilter).select('_id').lean(),
      User.find(assigneeFilter).select('_id').lean(),
    ]);
    const visibleDriveIds = visibleDrives.map((row) => row._id);
    const assigneeIds = assignees.map((row) => row._id);
    if (visibleDriveIds.length === 0 || assigneeIds.length === 0) return emptyPage(page, limit);

    if (driveId) {
      if (!visibleDriveIds.some((id) => sameId(id, driveId))) return emptyPage(page, limit);
      filter.driveId = toObjectId(driveId);
    } else {
      filter.driveId = { $in: visibleDriveIds };
    }

    if (userId) {
      if (!assigneeIds.some((id) => sameId(id, userId))) return emptyPage(page, limit);
      filter.userId = toObjectId(userId);
    } else {
      filter.userId = { $in: assigneeIds };
    }

    const [rows, total] = await Promise.all([
      CoordinatorAssignment.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      CoordinatorAssignment.countDocuments(filter),
    ]);
    return { items: await enrichListItems(rows), meta: { page, limit, total } };
  }

  // Coordinator: drives where they hold an active assignment; volunteer rows plus their own.
  const own = await CoordinatorAssignment.find({ userId: user.id, active: true }).select('driveId').lean();
  const ownDriveIds = own.map((row) => row.driveId);
  if (ownDriveIds.length === 0) return emptyPage(page, limit);
  if (driveId && !ownDriveIds.some((id) => sameId(id, driveId))) return emptyPage(page, limit);

  const volunteers = await User.find({ role: 'volunteer' }).select('_id').lean();
  const volunteerIds = volunteers.map((row) => row._id);

  const scopedFilter = {
    ...filter,
    driveId: driveId ? toObjectId(driveId) : { $in: ownDriveIds },
  };
  if (userId) {
    if (!sameId(userId, user.id) && !volunteerIds.some((id) => sameId(id, userId))) {
      return emptyPage(page, limit);
    }
    scopedFilter.userId = toObjectId(userId);
  } else {
    scopedFilter.$or = [{ userId: toObjectId(user.id) }, { userId: { $in: volunteerIds } }];
  }

  const [rows, total] = await Promise.all([
    CoordinatorAssignment.find(scopedFilter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CoordinatorAssignment.countDocuments(scopedFilter),
  ]);
  return { items: await enrichListItems(rows), meta: { page, limit, total } };
}

async function listMyAssignments({ user }) {
  if (!user || (user.role !== 'coordinator' && user.role !== 'volunteer')) {
    throw forbidden('You do not have permission to do this');
  }

  const rows = await CoordinatorAssignment.find({ userId: user.id, active: true })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  if (rows.length === 0) return [];

  const driveById = await loadDriveSummaries(
    rows.map((row) => row.driveId),
    { includeStatus: true }
  );
  return rows
    .filter((row) => {
      const drive = driveById.get(String(row.driveId));
      return drive && drive.status !== 'Completed';
    })
    .map((row) => ({
      ...toAssignmentDto(row),
      drive: driveById.get(String(row.driveId)),
    }));
}

// D205: people the caller may still assign on a drive (AUTH-9).
async function listCandidates({ user, query }) {
  assertManager(user);

  const drive = await loadDriveOrDeny(user, query.driveId);
  // D206: manage right before Completed; a PO with no department gets this 403, not an empty list.
  if (!(await mayManageDrive(user, drive))) {
    throw forbidden('This drive is outside your scope');
  }
  if (drive.status === 'Completed') throw conflict(COMPLETED_DRIVE);

  const roles = user.role === 'coordinator' ? ['volunteer'] : ['coordinator', 'volunteer'];
  const assignedIds = await CoordinatorAssignment.distinct('userId', {
    driveId: toObjectId(drive._id),
  });
  const excluded = new Set([idKey(user.id), ...assignedIds.map(idKey)]);

  const filter = {
    active: true,
    role: { $in: roles },
    _id: { $nin: [...excluded].map(toObjectId) },
  };

  if (user.role === 'po') {
    filter.departmentId = toObjectId(user.departmentId);
    if (!isEmptyId(user.categoryId)) {
      filter.categoryId = toObjectId(user.categoryId);
    }
  } else if (user.role === 'coordinator' && !isEmptyId(user.departmentId)) {
    filter.departmentId = toObjectId(user.departmentId);
  }

  if (query.q) {
    filter.name = { $regex: escapeRegex(query.q), $options: 'i' };
  }

  const ownAssignment =
    user.role === 'coordinator' ? await findActiveAssignment(user.id, drive._id) : null;

  const rows = await User.find(filter)
    .select('name email role active departmentId categoryId')
    .sort({ name: 1, _id: 1 })
    .lean();

  const items = [];
  for (const row of rows) {
    if (!mayAssignUser(user, row, { functions: [] }, ownAssignment)) continue;
    items.push({
      id: String(row._id),
      name: row.name,
      email: row.email,
      role: row.role,
    });
    if (items.length >= 50) break;
  }

  return { items };
}

module.exports = {
  createAssignment,
  updateAssignment,
  listAssignments,
  listMyAssignments,
  listCandidates,
  mayManageDrive,
  mayAssignUser,
  scopeWithinCaller,
};
