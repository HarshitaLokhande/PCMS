const mongoose = require('mongoose');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');

const isEmptyId = (id) => id == null || id === '';
const sameId = (a, b) => !isEmptyId(a) && !isEmptyId(b) && String(a).toLowerCase() === String(b).toLowerCase();
const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));
const userIdOf = (user) => (user ? user.id ?? user._id : null);

// D49: an empty scope must never mean "everyone", so a scope needs at least one non-empty part.
function isUsableScope(scope) {
  if (!scope) return false;
  const programmeIds = scope.programmeIds || [];
  return !isEmptyId(scope.departmentId) || !isEmptyId(scope.categoryId) || programmeIds.length > 0;
}

function scopeCovers(scope, profile) {
  if (!isUsableScope(scope) || !profile) return false;
  const programmeIds = scope.programmeIds || [];
  return (
    (isEmptyId(scope.departmentId) || sameId(scope.departmentId, profile.departmentId)) &&
    (isEmptyId(scope.categoryId) || sameId(scope.categoryId, profile.categoryId)) &&
    (programmeIds.length === 0 || programmeIds.some((id) => sameId(id, profile.programmeId)))
  );
}

async function loadScopedAssignments(user) {
  if (!user || user.role !== 'coordinator') return [];
  const userId = userIdOf(user);
  if (!mongoose.isObjectIdOrHexString(userId)) return [];
  return CoordinatorAssignment.find({ userId, active: true, scope: { $ne: null } }).lean();
}

// D26 / D49: own department and, when the PO has a category, the same category.
function poCovers(user, profile) {
  if (isEmptyId(user.departmentId) || !profile) return false;
  return (
    sameId(profile.departmentId, user.departmentId) &&
    (isEmptyId(user.categoryId) || sameId(profile.categoryId, user.categoryId))
  );
}

async function canViewStudent(user, profile) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'po') return poCovers(user, profile);
  if (user.role === 'coordinator') {
    const assignments = await loadScopedAssignments(user);
    return assignments.some((assignment) => scopeCovers(assignment.scope, profile));
  }
  return false;
}

async function canVerifyStudent(user, profile) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'po') return poCovers(user, profile);
  if (user.role === 'coordinator') {
    const assignments = await loadScopedAssignments(user);
    return assignments.some(
      (assignment) =>
        (assignment.functions || []).includes('registration_verification') &&
        scopeCovers(assignment.scope, profile)
    );
  }
  return false;
}

function scopeToFilter(scope) {
  const filter = {};
  if (!isEmptyId(scope.departmentId)) filter.departmentId = toObjectId(scope.departmentId);
  if (!isEmptyId(scope.categoryId)) filter.categoryId = toObjectId(scope.categoryId);
  const programmeIds = scope.programmeIds || [];
  if (programmeIds.length > 0) filter.programmeId = { $in: programmeIds.map(toObjectId) };
  return filter;
}

function poFilter(user) {
  const filter = { departmentId: toObjectId(user.departmentId) };
  if (!isEmptyId(user.categoryId)) filter.categoryId = toObjectId(user.categoryId);
  return filter;
}

// Returns a StudentProfile filter for listings. null means the user sees nobody.
async function studentFilterFor(user) {
  if (!user) return null;
  if (user.role === 'admin') return {};
  if (user.role === 'po') {
    if (isEmptyId(user.departmentId)) return null;
    return poFilter(user);
  }
  if (user.role === 'coordinator') {
    const assignments = await loadScopedAssignments(user);
    const filters = assignments
      .filter((assignment) => isUsableScope(assignment.scope))
      .map((assignment) => scopeToFilter(assignment.scope));
    return filters.length > 0 ? { $or: filters } : null;
  }
  return null;
}

const SNAPSHOT = 'profileSnapshot';
const onSnapshot = (filter) =>
  Object.fromEntries(Object.entries(filter).map(([key, value]) => [`${SNAPSHOT}.${key}`, value]));

// D122, D123: applications are scoped by the department, category and programme in their snapshot.
// Returns { filter, covers } (an Application filter and the same rule as a predicate on a snapshot),
// or null when the user sees no application. A coordinator is scoped by the given assignment only.
function applicationScopeFor(user, assignment = null) {
  if (!user) return null;
  if (user.role === 'admin') return { filter: {}, covers: () => true };
  if (user.role === 'po') {
    if (isEmptyId(user.departmentId)) return null;
    return { filter: onSnapshot(poFilter(user)), covers: (snapshot) => poCovers(user, snapshot) };
  }
  if (user.role === 'coordinator') {
    const scope = assignment ? assignment.scope : null;
    if (!isUsableScope(scope)) return null;
    return { filter: onSnapshot(scopeToFilter(scope)), covers: (snapshot) => scopeCovers(scope, snapshot) };
  }
  return null;
}

module.exports = {
  loadScopedAssignments,
  scopeCovers,
  canViewStudent,
  canVerifyStudent,
  studentFilterFor,
  applicationScopeFor,
};
