// Same rules as server/src/services/driveAccess.js (D83, D99). Screens mirror them; the server stays the authority.

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase()

// The admin owns every drive; a PO owns only department-level drives of their own department.
export function isDriveOwner(user, drive) {
  if (!user || !drive) return false
  if (user.role === 'admin') return true
  if (user.role === 'po') return drive.level === 'department' && sameId(drive.ownerDepartmentId, user.departmentId)
  return false
}

// Owners edit, publish, close, complete, unlock and lock criteria.
export const canManageDrive = isDriveOwner

// mayReopenRegistration on the server: the admin for a university drive, the owner PO for a department drive.
export function canReopenDrive(user, drive) {
  if (!user || !drive) return false
  if (drive.level === 'university') return user.role === 'admin'
  return user.role === 'po' && canManageDrive(user, drive)
}
