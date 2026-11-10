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

// D83: the owner PO reopens a department drive; the admin reopens a university drive (and nothing else).
function mayReopenRegistration(user, drive) {
  if (!user || !drive) return false;
  if (drive.level === 'university') return user.role === 'admin';
  return user.role === 'po' && isDriveOwner(user, drive);
}

module.exports = { isDriveOwner, mayReopenRegistration };
