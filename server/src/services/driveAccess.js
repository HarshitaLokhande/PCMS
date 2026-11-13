// Drive visibility, ownership and target filtering live here only (Drive module conventions).
const mongoose = require('mongoose');
const StudentProfile = require('../models/StudentProfile');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');
const { scopeCovers } = require('./studentScopeService');
const { toTargetDto } = require('./driveDto');
const { forbidden, notFound } = require('../utils/AppError');

const ASSIGNED_ROLES = ['coordinator', 'volunteer'];

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();
const isIdValue = (id) => id != null && id !== '' && mongoose.isObjectIdOrHexString(String(id));
const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

// D83: the admin owns every drive; a PO owns only department-level drives of their own department.
function isDriveOwner(user, drive) {
  if (!user || !drive) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'po') {
    return drive.level === 'department' && sameId(drive.ownerDepartmentId, user.departmentId);
  }
  return false;
}

// D83: the owner PO reopens a department drive; the admin reopens a university drive (and nothing else).
function mayReopenRegistration(user, drive) {
  if (!user || !drive) return false;
  if (drive.level === 'university') return user.role === 'admin';
  return user.role === 'po' && isDriveOwner(user, drive);
}

// D87: what the read rules need about the caller, loaded once per request.
async function loadDriveViewer(user) {
  const viewer = { user, profile: null, assignments: new Map() };
  if (!user || !isIdValue(user.id)) return viewer;
  if (user.role === 'student') {
    viewer.profile = await StudentProfile.findOne({ userId: user.id }).select('programmeId batch').lean();
  } else if (ASSIGNED_ROLES.includes(user.role)) {
    const assignments = await CoordinatorAssignment.find({ userId: user.id, active: true })
      .select('driveId scope')
      .lean();
    viewer.assignments = new Map(assignments.map((assignment) => [String(assignment.driveId), assignment]));
  }
  return viewer;
}

const userOf = (viewer) => (viewer && viewer.user) || null;
const profileOf = (viewer) => (viewer && viewer.profile) || null;
const assignmentFor = (viewer, drive) =>
  viewer && viewer.assignments instanceof Map && drive ? viewer.assignments.get(String(drive._id)) || null : null;

const poCoversTarget = (user, target) =>
  isIdValue(user.departmentId) &&
  sameId(target.departmentId, user.departmentId) &&
  (!user.categoryId || sameId(target.categoryId, user.categoryId));

const studentMatchesTarget = (profile, target) =>
  sameId(target.programmeId, profile.programmeId) && target.yearOfPassing === profile.batch;

const assignmentCoversTarget = (assignment, target) =>
  scopeCovers(assignment.scope, {
    departmentId: target.departmentId,
    categoryId: target.categoryId,
    programmeId: target.programmeId,
  });

// Returns a Drive filter for listings. null means the caller sees no drive.
function driveFilterFor(viewer) {
  const user = userOf(viewer);
  if (!user) return null;
  if (user.role === 'admin') return {};
  if (user.role === 'po') {
    if (!isIdValue(user.departmentId)) return null;
    const departmentId = toObjectId(user.departmentId);
    const targetMatch = { departmentId };
    if (isIdValue(user.categoryId)) targetMatch.categoryId = toObjectId(user.categoryId);
    return {
      $or: [
        { level: 'department', ownerDepartmentId: departmentId },
        { status: { $ne: 'Draft' }, targets: { $elemMatch: targetMatch } },
      ],
    };
  }
  if (ASSIGNED_ROLES.includes(user.role)) {
    const driveIds = viewer.assignments instanceof Map ? [...viewer.assignments.keys()] : [];
    if (driveIds.length === 0) return null;
    return { _id: { $in: driveIds.map(toObjectId) }, status: { $ne: 'Draft' } };
  }
  if (user.role === 'student') {
    const profile = profileOf(viewer);
    if (!profile) return null;
    return {
      status: { $ne: 'Draft' },
      targets: { $elemMatch: { programmeId: toObjectId(profile.programmeId), yearOfPassing: profile.batch } },
    };
  }
  return null;
}

// The single-drive form of driveFilterFor; both must agree.
function canViewDrive(viewer, drive) {
  const user = userOf(viewer);
  if (!user || !drive) return false;
  const published = drive.status !== 'Draft';
  const targets = drive.targets || [];
  if (user.role === 'admin') return true;
  if (user.role === 'po') {
    return isDriveOwner(user, drive) || (published && targets.some((target) => poCoversTarget(user, target)));
  }
  if (ASSIGNED_ROLES.includes(user.role)) return published && assignmentFor(viewer, drive) !== null;
  if (user.role === 'student') {
    const profile = profileOf(viewer);
    return published && profile !== null && targets.some((target) => studentMatchesTarget(profile, target));
  }
  return false;
}

// Eligibility preview and apply: the read rule, except that a student without a profile reaches any
// non-Draft drive, so the answer can be PROFILE_MISSING instead of 404.
function canEvaluateDrive(viewer, drive) {
  const user = userOf(viewer);
  if (!user || user.role !== 'student' || !drive) return false;
  if (profileOf(viewer) === null) return drive.status !== 'Draft';
  return canViewDrive(viewer, drive);
}

function targetRuleFor(viewer, drive) {
  const user = userOf(viewer);
  if (!user) return null;
  if (user.role === 'admin') return () => true;
  if (user.role === 'po') return (target) => poCoversTarget(user, target);
  if (ASSIGNED_ROLES.includes(user.role)) {
    const assignment = assignmentFor(viewer, drive);
    return assignment ? (target) => assignmentCoversTarget(assignment, target) : null;
  }
  if (user.role === 'student') {
    const profile = profileOf(viewer);
    return profile ? (target) => studentMatchesTarget(profile, target) : null;
  }
  return null;
}

// DRV-10, D87: target DTOs the caller may see, each keeping its original position as targetIndex.
function visibleTargets(viewer, drive) {
  const covers = targetRuleFor(viewer, drive);
  if (!covers || !drive) return [];
  return (drive.targets || []).flatMap((target, index) => (covers(target) ? [toTargetDto(target, index)] : []));
}

// D107: stored targets the caller cannot see; 0 for the admin, who sees every target.
function hiddenTargetCount(viewer, drive) {
  if (!drive) return 0;
  return (drive.targets || []).length - visibleTargets(viewer, drive).length;
}

// D87, D27: a student gets 404, a coordinator or volunteer 403 (also for a missing drive), others 404 or 403.
function hiddenDriveError(user, drive) {
  if (user.role === 'student') return notFound('Drive not found');
  if (ASSIGNED_ROLES.includes(user.role)) return forbidden('You are not assigned to this drive');
  if (!drive) return notFound('Drive not found');
  return forbidden('This drive is outside your scope');
}

module.exports = {
  isDriveOwner,
  mayReopenRegistration,
  loadDriveViewer,
  driveFilterFor,
  canViewDrive,
  canEvaluateDrive,
  visibleTargets,
  hiddenTargetCount,
  assignmentFor,
  hiddenDriveError,
};
