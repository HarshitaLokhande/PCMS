// Same rules as server/src/services/driveAccess.js (D83, D99). Screens mirror them; the server stays the authority.

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase()

// The admin owns every drive; a PO owns only department-level drives of their own department.
export function isDriveOwner(user, drive) {
  if (!user || !drive) return false
  if (user.role === 'admin') return true
  if (user.role === 'po') return drive.level === 'department' && sameId(drive.ownerDepartmentId, user.departmentId)
  return false
}
