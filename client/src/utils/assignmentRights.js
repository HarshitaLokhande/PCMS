// Client mirror of Day 7 assignment button rules (D188, D207). Buttons only hide actions; the server stays the authority.

export const ASSIGNMENT_FUNCTIONS = Object.freeze([
  'registration_verification',
  'assessment',
  'interview_rooms',
  'movement_attendance',
  'results_status',
  'company_communication',
])

// Copies the server's FUNCTION_WORDS (assignmentService.FUNCTION_WORDS).
export const FUNCTION_WORDS = Object.freeze({
  registration_verification: 'registration and verification',
  assessment: 'assessment',
  interview_rooms: 'interview and rooms',
  movement_attendance: 'movement and attendance',
  results_status: 'results and status',
  company_communication: 'company communication',
})

const sameId = (a, b) => a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase()

function hasInterviewRooms(assignment) {
  return Boolean(assignment && Array.isArray(assignment.functions) && assignment.functions.includes('interview_rooms'))
}

function isUsableScope(scope) {
  if (!scope) return false
  const programmeIds = scope.programmeIds || []
  return Boolean(scope.departmentId || scope.categoryId || programmeIds.length > 0)
}

function nameOf(map, id) {
  if (id == null || id === '' || !map) return null
  return map.get(String(id)) || null
}

// D207: Assign for admin and PO on any non-Completed drive; for a coordinator only with interview_rooms on this drive.
export function canAssign(user, drive, myAssignmentForDrive) {
  if (!user || !drive || drive.status === 'Completed') return false
  if (user.role === 'admin' || user.role === 'po') return true
  if (user.role === 'coordinator') return hasInterviewRooms(myAssignmentForDrive)
  return false
}

// D207: admin and PO may hand out all six; a coordinator only the functions on their own assignment.
export function allowedFunctions(user, myAssignmentForDrive) {
  if (!user) return []
  if (user.role === 'admin' || user.role === 'po') return [...ASSIGNMENT_FUNCTIONS]
  if (user.role === 'coordinator') {
    const granted = new Set(myAssignmentForDrive?.functions || [])
    return ASSIGNMENT_FUNCTIONS.filter((fn) => granted.has(fn))
  }
  return []
}

export function functionLabel(fn) {
  return FUNCTION_WORDS[fn] || String(fn).replaceAll('_', ' ')
}

// When lookups (Maps keyed by id) were loaded, show names; otherwise "Scope set" or "No scope".
export function scopeSummary(scope, lookups) {
  if (!isUsableScope(scope)) return 'No scope'
  if (!lookups) return 'Scope set'

  const parts = []
  const departmentName = nameOf(lookups.departments, scope.departmentId)
  const categoryName = nameOf(lookups.categories, scope.categoryId)
  if (departmentName) parts.push(departmentName)
  if (categoryName) parts.push(categoryName)

  const programmeIds = scope.programmeIds || []
  const programmeNames = programmeIds
    .map((id) => nameOf(lookups.programmes, id))
    .filter(Boolean)
  if (programmeNames.length > 0) parts.push(programmeNames.join(', '))

  return parts.length > 0 ? parts.join(' · ') : 'Scope set'
}

// Hide Edit / Deactivate on the caller's own row and, for a coordinator, on non-volunteer rows.
export function canChangeAssignment(user, drive, assignment, myAssignmentForDrive) {
  if (!canAssign(user, drive, myAssignmentForDrive) || !assignment) return false
  const selfId = user.id ?? user._id
  if (sameId(assignment.userId, selfId)) return false
  if (user.role === 'coordinator' && assignment.user?.role && assignment.user.role !== 'volunteer') {
    return false
  }
  return true
}
