const mongoose = require('mongoose');
const Drive = require('../models/Drive');
const Company = require('../models/Company');
const Session = require('../models/Session');
const Programme = require('../models/Programme');
const Department = require('../models/Department');
const Application = require('../models/Application');
const { audit } = require('./auditService');
const { getPolicy } = require('./policyService');
const {
  isDriveOwner,
  loadDriveViewer,
  driveFilterFor,
  canViewDrive,
  visibleTargets,
  hiddenTargetCount,
} = require('./driveAccess');
const { toDriveDto, registrationStatus } = require('./driveDto');
const { closeExpiredDrives, closeIfExpired } = require('./driveLifecycleService');
const { AUDIT_ACTIONS } = require('../utils/auditActions');
const { badRequest, conflict, forbidden, notFound } = require('../utils/AppError');

const DAY_MS = 24 * 60 * 60 * 1000;

const CRITERIA_FIELDS = ['minCgpa', 'minTenth', 'minTwelfth', 'maxActiveBacklogs'];
const DATE_FIELDS = ['registrationOpensAt', 'registrationClosesAt', 'driveDate'];
const INSTRUCTION_FIELDS = ['dressCode', 'venue', 'notes'];
const ID_FIELDS = ['companyId', 'sessionId', 'ownerDepartmentId'];
const VALUE_FIELDS = ['level', 'isDream', 'packageLpa'];
const TEXT_FIELDS = ['roleTitle', 'location'];

// D82: these cannot change while criteriaLocked is true.
const LOCKED_FIELDS = [
  'companyId',
  'sessionId',
  'level',
  'ownerDepartmentId',
  'isDream',
  'targets',
  'registrationOpensAt',
  'registrationClosesAt',
];
const CRITERIA_LOCKED_MESSAGE = 'Criteria are locked. The owner must unlock them with a reason.';

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

const fieldError = (path, message) => badRequest(message, [{ path, message }]);

const pickDefined = (source, fields) =>
  Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));

async function loadCompany(companyId) {
  const company = await Company.findById(companyId).select('name').lean();
  if (!company) throw fieldError('body.companyId', 'Company does not exist');
  return company;
}

async function loadActiveSession(sessionId) {
  const session = await Session.findOne({ _id: sessionId, active: true }).lean();
  if (!session) throw fieldError('body.sessionId', 'Session does not exist or is inactive');
  return session;
}

// D81: without a sessionId the active session with the latest start date is used.
async function loadDefaultSession() {
  const session = await Session.findOne({ active: true }).sort({ startDate: -1, _id: -1 }).lean();
  if (!session) throw conflict('There is no active placement session');
  return session;
}

async function assertActiveDepartment(departmentId) {
  if (!(await Department.exists({ _id: departmentId, active: true }))) {
    throw fieldError('body.ownerDepartmentId', 'Department does not exist or is inactive');
  }
}

async function defaultCloseTime(registrationOpensAt) {
  const { registrationWindowDays } = await getPolicy();
  if (typeof registrationWindowDays !== 'number' || !Number.isFinite(registrationWindowDays)) {
    throw new Error('The registrationWindowDays policy setting is missing');
  }
  return new Date(registrationOpensAt.getTime() + registrationWindowDays * DAY_MS);
}

// Derives departmentId and categoryId from the programme (D81); one query for all programmes.
async function resolveTargets(inputTargets, actor) {
  if (inputTargets.length === 0) return [];
  const programmeIds = [...new Set(inputTargets.map((target) => String(target.programmeId).toLowerCase()))];
  const programmes = await Programme.find({ _id: { $in: programmeIds } }).lean();
  const programmesById = new Map(programmes.map((programme) => [String(programme._id), programme]));

  const details = [];
  const seenPairs = new Set();
  const resolved = inputTargets.map((input, index) => {
    const path = `body.targets.${index}`;
    const programme = programmesById.get(String(input.programmeId).toLowerCase());
    if (!programme || !programme.active) {
      details.push({ path: `${path}.programmeId`, message: 'Programme does not exist or is inactive' });
      return null;
    }
    const pair = `${programme._id}:${input.yearOfPassing}`;
    if (seenPairs.has(pair)) {
      details.push({ path, message: 'This programme and year of passing is already a target' });
    }
    seenPairs.add(pair);
    if (actor.role === 'po' && actor.categoryId && !sameId(programme.categoryId, actor.categoryId)) {
      details.push({ path: `${path}.programmeId`, message: 'You can only target programmes of your category' });
    }
    return {
      departmentId: programme.departmentId,
      programmeId: programme._id,
      categoryId: programme.categoryId,
      yearOfPassing: input.yearOfPassing,
      ...pickDefined(input, CRITERIA_FIELDS),
    };
  });

  if (details.length > 0) throw badRequest('Some targets are invalid', details);
  return resolved;
}

function assertTargetsFit(targets, { session, level, ownerDepartmentId }) {
  const batches = session ? session.eligibleBatches : [];
  const details = [];
  targets.forEach((target, index) => {
    const path = `body.targets.${index}`;
    if (!batches.includes(target.yearOfPassing)) {
      details.push({
        path: `${path}.yearOfPassing`,
        message: `Year of passing must be one of the session's batches (${batches.join(', ')})`,
      });
    }
    if (level === 'department' && !sameId(target.departmentId, ownerDepartmentId)) {
      details.push({ path: `${path}.programmeId`, message: 'Programme is not in the owner department' });
    }
  });
  if (details.length > 0) throw badRequest('Some targets are invalid', details);
}

function assertDatesInOrder({ registrationOpensAt, registrationClosesAt, driveDate }) {
  if (registrationClosesAt.getTime() <= registrationOpensAt.getTime()) {
    throw fieldError('body.dates.registrationClosesAt', 'registrationClosesAt must be after registrationOpensAt');
  }
  if (driveDate.getTime() < registrationClosesAt.getTime()) {
    throw fieldError('body.dates.driveDate', 'driveDate must not be before registrationClosesAt');
  }
}

// D81: a PO creates only department drives in their own department and cannot set isDream.
function resolveOwnership(input, actor) {
  if (actor.role === 'po') {
    if (input.level !== 'department') {
      throw forbidden('A placement officer can create only department-level drives');
    }
    if (!actor.departmentId) throw forbidden('Your account has no department');
    if (input.ownerDepartmentId !== undefined && !sameId(input.ownerDepartmentId, actor.departmentId)) {
      throw forbidden('You can create drives only for your own department');
    }
    if (input.isDream === true) throw forbidden('Only an admin can mark a drive as a dream drive');
    return { level: 'department', ownerDepartmentId: actor.departmentId };
  }

  if (input.level === 'department') {
    if (!input.ownerDepartmentId) {
      throw fieldError('body.ownerDepartmentId', 'Required for a department-level drive');
    }
    return { level: 'department', ownerDepartmentId: input.ownerDepartmentId };
  }
  if (input.ownerDepartmentId !== undefined) {
    throw fieldError('body.ownerDepartmentId', 'Only a department-level drive has an owner department');
  }
  return { level: 'university', ownerDepartmentId: undefined };
}

async function createDrive(input, actor) {
  const { level, ownerDepartmentId } = resolveOwnership(input, actor);

  const company = await loadCompany(input.companyId);
  const session = input.sessionId ? await loadActiveSession(input.sessionId) : await loadDefaultSession();
  if (ownerDepartmentId) await assertActiveDepartment(ownerDepartmentId);

  const targets = await resolveTargets(input.targets, actor);
  assertTargetsFit(targets, { session, level, ownerDepartmentId });

  const dates = { ...input.dates };
  if (!dates.registrationClosesAt) {
    dates.registrationClosesAt = await defaultCloseTime(dates.registrationOpensAt);
  }
  assertDatesInOrder(dates);

  const drive = new Drive({
    companyId: company._id,
    sessionId: session._id,
    level,
    ownerDepartmentId,
    createdBy: actor.id,
    roleTitle: input.roleTitle,
    location: input.location,
    packageLpa: input.packageLpa,
    requiredSkills: input.requiredSkills || [],
    isDream: actor.role === 'admin' && input.isDream === true,
    dates,
    instructions: input.instructions,
    targets,
  });
  await drive.save();

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.DRIVE_CREATED,
    entityType: 'Drive',
    entityId: drive._id,
    driveId: drive._id,
    after: drive.toObject(),
  });
  return toDriveDto(drive, { company });
}

const targetsKey = (targets = []) =>
  JSON.stringify(
    targets.map((target) => [
      String(target.programmeId).toLowerCase(),
      target.yearOfPassing,
      ...CRITERIA_FIELDS.map((field) => target[field] ?? null),
    ])
  );

const listKey = (values) => JSON.stringify(values || []);

// Keeps only the values that differ from the stored ones; date keys are flattened.
function pickChanges(current, input) {
  const changes = {};
  for (const field of ID_FIELDS) {
    if (input[field] !== undefined && !sameId(input[field], current[field])) changes[field] = input[field];
  }
  for (const field of VALUE_FIELDS) {
    if (input[field] !== undefined && input[field] !== current[field]) changes[field] = input[field];
  }
  for (const field of TEXT_FIELDS) {
    if (input[field] !== undefined && input[field] !== (current[field] ?? '')) changes[field] = input[field];
  }
  if (input.requiredSkills !== undefined && listKey(input.requiredSkills) !== listKey(current.requiredSkills)) {
    changes.requiredSkills = input.requiredSkills;
  }
  if (input.dates) {
    for (const field of DATE_FIELDS) {
      const value = input.dates[field];
      if (value !== undefined && value.getTime() !== current.dates[field]?.getTime()) changes[field] = value;
    }
  }
  if (input.instructions) {
    const stored = current.instructions || {};
    const merged = { ...pickDefined(stored, INSTRUCTION_FIELDS), ...input.instructions };
    if (INSTRUCTION_FIELDS.some((field) => (merged[field] ?? '') !== (stored[field] ?? ''))) {
      changes.instructions = merged;
    }
  }
  if (input.targets !== undefined && targetsKey(input.targets) !== targetsKey(current.targets)) {
    changes.targets = input.targets;
  }
  return changes;
}

// D18, D82: with applications, existing targets keep their position, programme and year; new ones are appended.
function assertTargetsOnlyAppended(storedTargets, newTargets) {
  const kept =
    newTargets.length >= storedTargets.length &&
    storedTargets.every(
      (stored, index) =>
        sameId(stored.programmeId, newTargets[index].programmeId) &&
        stored.yearOfPassing === newTargets[index].yearOfPassing
    );
  if (!kept) {
    throw conflict(
      'This drive has applications. Keep every existing target in place with the same programme and year; you may change criteria or add targets at the end.'
    );
  }
}

function assertPoMayChange(changes, actor) {
  if (actor.role !== 'po') return;
  if (changes.isDream !== undefined) throw forbidden('Only an admin can change the dream flag');
  if (changes.level !== undefined) throw forbidden('A placement officer can manage only department-level drives');
  if (changes.ownerDepartmentId !== undefined) throw forbidden('You can manage drives only for your own department');
}

// D107: replacing the list would drop the targets a PO cannot see.
async function assertPoSeesAllTargets(changes, actor, drive) {
  if (actor.role !== 'po' || changes.targets === undefined) return;
  if (hiddenTargetCount(await loadDriveViewer(actor), drive) > 0) {
    throw conflict('Some targets of this drive are outside your scope, so only an admin can change the target list.');
  }
}

// Builds before and after of the changed fields; date fields are grouped under dates.
function auditSnapshot(plain, fields) {
  const snapshot = {};
  for (const field of fields) {
    if (DATE_FIELDS.includes(field)) {
      snapshot.dates = { ...snapshot.dates, [field]: plain.dates[field] };
    } else {
      snapshot[field] = plain[field] ?? null;
    }
  }
  return snapshot;
}

async function loadDrive(id) {
  const drive = await Drive.findById(id);
  if (!drive) throw notFound('Drive not found');
  return drive;
}

async function updateDrive(id, input, actor) {
  const drive = await loadDrive(id);
  if (!isDriveOwner(actor, drive)) throw forbidden('You can edit only drives you own');
  if (drive.status === 'Completed') throw conflict('A completed drive can only be read');

  const current = drive.toObject();
  const changes = pickChanges(current, input);
  const changedFields = Object.keys(changes);
  if (changedFields.length === 0) {
    return toDriveDto(drive, { company: await Company.findById(current.companyId).select('name').lean() });
  }

  assertPoMayChange(changes, actor);
  await assertPoSeesAllTargets(changes, actor, current);

  if (current.criteriaLocked) {
    const locked = changedFields.filter((field) => LOCKED_FIELDS.includes(field));
    if (locked.length > 0) {
      throw conflict(
        CRITERIA_LOCKED_MESSAGE,
        locked.map((field) => ({ path: field, message: 'Locked' }))
      );
    }
  }

  if (changes.targets && (await Application.exists({ driveId: drive._id }))) {
    assertTargetsOnlyAppended(current.targets, changes.targets);
  }

  const level = changes.level ?? current.level;
  let ownerDepartmentId = changes.ownerDepartmentId ?? current.ownerDepartmentId;
  if (level === 'university') {
    if (input.ownerDepartmentId !== undefined) {
      throw fieldError('body.ownerDepartmentId', 'Only a department-level drive has an owner department');
    }
    ownerDepartmentId = undefined;
  } else if (!ownerDepartmentId) {
    throw fieldError('body.ownerDepartmentId', 'Required for a department-level drive');
  }
  const ownerCleared = current.ownerDepartmentId != null && ownerDepartmentId === undefined;
  if (ownerCleared && !changedFields.includes('ownerDepartmentId')) changedFields.push('ownerDepartmentId');

  const company = changes.companyId
    ? await loadCompany(changes.companyId)
    : await Company.findById(current.companyId).select('name').lean();
  let session = changes.sessionId ? await loadActiveSession(changes.sessionId) : null;
  if (changes.ownerDepartmentId) await assertActiveDepartment(changes.ownerDepartmentId);

  const targets = changes.targets ? await resolveTargets(changes.targets, actor) : current.targets;
  if (changes.targets || changes.sessionId || changes.level || changes.ownerDepartmentId) {
    session = session || (await Session.findById(current.sessionId).lean());
    assertTargetsFit(targets, { session, level, ownerDepartmentId });
  }

  if (DATE_FIELDS.some((field) => changes[field] !== undefined)) {
    assertDatesInOrder({
      registrationOpensAt: changes.registrationOpensAt ?? current.dates.registrationOpensAt,
      registrationClosesAt: changes.registrationClosesAt ?? current.dates.registrationClosesAt,
      driveDate: changes.driveDate ?? current.dates.driveDate,
    });
  }

  for (const field of [...ID_FIELDS, ...VALUE_FIELDS, ...TEXT_FIELDS, 'requiredSkills', 'instructions']) {
    if (field !== 'ownerDepartmentId' && changes[field] !== undefined) drive.set(field, changes[field]);
  }
  if (changedFields.includes('ownerDepartmentId')) drive.set('ownerDepartmentId', ownerDepartmentId);
  for (const field of DATE_FIELDS) {
    if (changes[field] !== undefined) drive.set(`dates.${field}`, changes[field]);
  }
  if (changes.targets) drive.set('targets', targets);

  // Fails if the drive was published, locked or completed after it was loaded.
  drive.$where = { status: current.status, criteriaLocked: current.criteriaLocked };
  try {
    await drive.save();
  } catch (err) {
    // Array edits raise VersionError instead of DocumentNotFoundError when the filter misses.
    if (err instanceof mongoose.Error.DocumentNotFoundError || err instanceof mongoose.Error.VersionError) {
      throw conflict('The drive changed while you were editing it. Reload it and try again.');
    }
    throw err;
  }

  await audit({
    actorId: actor.id,
    action: AUDIT_ACTIONS.DRIVE_UPDATED,
    entityType: 'Drive',
    entityId: drive._id,
    driveId: drive._id,
    before: auditSnapshot(current, changedFields),
    after: auditSnapshot(drive.toObject(), changedFields),
  });
  return toDriveDto(drive, { company });
}

const STUDENT_HIDDEN_FIELDS = ['createdBy', 'criteriaLocked', 'publishedAt'];
const ASSIGNED_ROLES = ['coordinator', 'volunteer'];

// Only the caller's visible targets are shown; staff also get how many are hidden (D107).
function toReadDto(drive, { company, viewer, user, now }) {
  const dto = {
    ...toDriveDto(drive, { company, targets: visibleTargets(viewer, drive) }),
    ...registrationStatus(drive, now),
  };
  if (user.role === 'student') {
    for (const field of STUDENT_HIDDEN_FIELDS) delete dto[field];
  } else {
    dto.hiddenTargetCount = hiddenTargetCount(viewer, drive);
  }
  return dto;
}

// D87, D27: a student gets 404, a coordinator or volunteer 403 (also for a missing drive), others 404 or 403.
function hiddenDriveError(user, drive) {
  if (user.role === 'student') return notFound('Drive not found');
  if (ASSIGNED_ROLES.includes(user.role)) return forbidden('You are not assigned to this drive');
  if (!drive) return notFound('Drive not found');
  return forbidden('This drive is outside your scope');
}

async function getDrive(id, user, now = new Date()) {
  const drive = await closeIfExpired(id, now);
  const viewer = await loadDriveViewer(user);
  if (canViewDrive(viewer, drive) !== true) throw hiddenDriveError(user, drive);

  const company = await Company.findById(drive.companyId).select('name').lean();
  return toReadDto(drive, { company, viewer, user, now });
}

const emptyPage = (page, limit) => ({ items: [], meta: { page, limit, total: 0 } });

// One query for the companies of the whole page.
async function loadCompaniesById(drives) {
  if (drives.length === 0) return new Map();
  const companyIds = [...new Set(drives.map((drive) => String(drive.companyId)))];
  const companies = await Company.find({ _id: { $in: companyIds } })
    .select('name')
    .lean();
  return new Map(companies.map((company) => [String(company._id), company]));
}

async function listDrives(query, user, now = new Date()) {
  const { page, limit, status, level, sessionId, companyId } = query;
  await closeExpiredDrives(now);

  const viewer = await loadDriveViewer(user);
  const scopeFilter = driveFilterFor(viewer);
  if (!scopeFilter) return emptyPage(page, limit);

  const conditions = [scopeFilter];
  if (status) conditions.push({ status });
  if (level) conditions.push({ level });
  if (sessionId) conditions.push({ sessionId });
  if (companyId) conditions.push({ companyId });
  const filter = { $and: conditions };

  const [drives, total] = await Promise.all([
    Drive.find(filter)
      .sort({ 'dates.registrationClosesAt': -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Drive.countDocuments(filter),
  ]);
  const companiesById = await loadCompaniesById(drives);
  const items = drives.map((drive) =>
    toReadDto(drive, {
      company: companiesById.get(String(drive.companyId)),
      viewer,
      user,
      now,
    })
  );
  return { items, meta: { page, limit, total } };
}

module.exports = { createDrive, updateDrive, getDrive, listDrives };
