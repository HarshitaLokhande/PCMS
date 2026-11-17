// Client mirror of Day 7 interview button rules (D189, D208). Buttons only hide actions; the server stays the authority.

export const ROUND_MODES = Object.freeze([
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
  { value: 'hybrid', label: 'Hybrid' },
])

const INTERVIEW_DRIVE_STATUSES = new Set(['Closed', 'InProgress', 'Completed'])
const MANAGE_DRIVE_STATUSES = new Set(['Closed', 'InProgress'])

function hasInterviewRooms(assignment) {
  return Boolean(
    assignment && Array.isArray(assignment.functions) && assignment.functions.includes('interview_rooms')
  )
}

// D208: admin and PO always; a coordinator only with interview_rooms on this drive; drive Closed or InProgress.
export function canManageInterviews(user, drive, myAssignmentForDrive) {
  if (!user || !drive || !MANAGE_DRIVE_STATUSES.has(drive.status)) return false
  if (user.role === 'admin' || user.role === 'po') return true
  if (user.role === 'coordinator') return hasInterviewRooms(myAssignmentForDrive)
  return false
}

// D208: section shown for admin and PO on Closed / InProgress / Completed; coordinator only with interview_rooms.
export function canSeeInterviews(user, drive, myAssignmentForDrive) {
  if (!user || !drive || !INTERVIEW_DRIVE_STATUSES.has(drive.status)) return false
  if (user.role === 'admin' || user.role === 'po') return true
  if (user.role === 'coordinator') return hasInterviewRooms(myAssignmentForDrive)
  return false
}

export function emptyRoundForm() {
  return {
    name: '',
    mode: 'offline',
    dateTime: '',
    location: '',
  }
}
