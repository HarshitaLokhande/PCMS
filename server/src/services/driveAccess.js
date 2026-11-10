// Drive visibility, ownership and target filtering live here only (Drive module conventions).

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase();

// D83: the admin owns every drive; a PO owns only department-level drives of their own department.
function isDriveOwner(user, drive) {
  if (!user || !drive) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'po') {
    return drive.level === 'department' && sameId(drive.ownerDepartmentId, user.departmentId);
  }
  return false;
}

module.exports = { isDriveOwner };
