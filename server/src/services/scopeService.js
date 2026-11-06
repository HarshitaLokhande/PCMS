const mongoose = require('mongoose');
const CoordinatorAssignment = require('../models/CoordinatorAssignment');

const sameId = (a, b) => a != null && b != null && String(a) === String(b);

// D26: the drive belongs to the PO's department, or one of its targets is in the PO's
// department and (the PO has no category or the target has the PO's category).
function isPoInDriveScope(poUser, drive) {
  if (!poUser || !drive || poUser.departmentId == null) return false;
  if (sameId(drive.ownerDepartmentId, poUser.departmentId)) return true;
  return (drive.targets || []).some(
    (target) =>
      sameId(target.departmentId, poUser.departmentId) &&
      (poUser.categoryId == null || sameId(target.categoryId, poUser.categoryId))
  );
}

async function findActiveAssignment(userId, driveId) {
  if (!mongoose.isObjectIdOrHexString(userId) || !mongoose.isObjectIdOrHexString(driveId)) {
    return null;
  }
  return CoordinatorAssignment.findOne({ userId, driveId, active: true }).lean();
}

function hasFunction(assignment, functions) {
  if (!functions || functions.length === 0) return true;
  const granted = (assignment && assignment.functions) || [];
  return functions.some((fn) => granted.includes(fn));
}

module.exports = { isPoInDriveScope, findActiveAssignment, hasFunction };
