// Client mirror of Day 7 assignment button rules (D188, D207, D209). Buttons only hide actions; the server stays the authority.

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

function assignerIdOf(assignment) {
  const assignedBy = assignment?.assignedBy
  if (assignedBy == null || assignedBy === '') return null
  if (typeof assignedBy === 'object') return assignedBy.id ?? null
  return assignedBy
}

function byPersonName(a, b) {
  return String(a.user?.name || '').localeCompare(String(b.user?.name || ''), undefined, {
    sensitivity: 'base',
  })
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

// D209: "you" when the assigner is the viewer; otherwise the name or "Unknown".
export function assignedByLabel(assignedBy, viewerId) {
  if (sameId(assignedBy?.id ?? assignedBy, viewerId)) return 'you'
  if (assignedBy && typeof assignedBy === 'object' && assignedBy.name) return assignedBy.name
  return 'Unknown'
}

// D209: Coordinators first, then volunteer blocks by assigner (caller's block first, then by name).
export function groupAssignmentPage(items, viewerId) {
  const list = Array.isArray(items) ? items : []
  const coordinators = list.filter((row) => row.user?.role === 'coordinator').sort(byPersonName)
  const volunteers = list.filter((row) => row.user?.role === 'volunteer')

  const buckets = new Map()
  for (const row of volunteers) {
    const assignerId = assignerIdOf(row)
    const key = assignerId != null && assignerId !== '' ? String(assignerId).toLowerCase() : '__none__'
    if (!buckets.has(key)) {
      buckets.set(key, {
        assignerId: assignerId ?? null,
        assignerName: row.assignedBy && typeof row.assignedBy === 'object' ? row.assignedBy.name : null,
        rows: [],
      })
    }
    buckets.get(key).rows.push(row)
  }

  for (const bucket of buckets.values()) {
    bucket.rows.sort(byPersonName)
  }

  const viewerKey = viewerId != null && viewerId !== '' ? String(viewerId).toLowerCase() : null
  const sortedBuckets = [...buckets.values()].sort((a, b) => {
    const aYou = viewerKey != null && a.assignerId != null && String(a.assignerId).toLowerCase() === viewerKey
    const bYou = viewerKey != null && b.assignerId != null && String(b.assignerId).toLowerCase() === viewerKey
    if (aYou !== bYou) return aYou ? -1 : 1
    return String(a.assignerName || 'Unknown').localeCompare(String(b.assignerName || 'Unknown'), undefined, {
      sensitivity: 'base',
    })
  })

  const groups = []
  if (coordinators.length > 0) {
    groups.push({ key: 'coordinators', title: 'Coordinators', rows: coordinators })
  }
  for (const bucket of sortedBuckets) {
    const who = assignedByLabel(
      { id: bucket.assignerId, name: bucket.assignerName },
      viewerId
    )
    groups.push({
      key: `volunteers:${bucket.assignerId != null ? String(bucket.assignerId).toLowerCase() : 'none'}`,
      title: `Volunteers assigned by ${who}`,
      rows: bucket.rows,
    })
  }
  return groups
}

// D188 / D209: admin and PO keep current rules; a coordinator only their own volunteer rows.
export function canChangeAssignment(user, drive, assignment, myAssignmentForDrive) {
  if (!canAssign(user, drive, myAssignmentForDrive) || !assignment) return false
  const selfId = user.id ?? user._id
  if (sameId(assignment.userId, selfId)) return false
  if (user.role === 'coordinator') {
    if (assignment.user?.role !== 'volunteer') return false
    if (!sameId(assignerIdOf(assignment), selfId)) return false
  }
  return true
}

// D209: muted ownership note for a coordinator who can act on the drive but not this row.
export function showsManagedBy(user, drive, assignment, myAssignmentForDrive) {
  if (!user || user.role !== 'coordinator' || !assignment) return false
  if (!canAssign(user, drive, myAssignmentForDrive)) return false
  const selfId = user.id ?? user._id
  if (sameId(assignment.userId, selfId)) return false
  return !canChangeAssignment(user, drive, assignment, myAssignmentForDrive)
}

export function managedByLabel(assignment) {
  if (assignment?.assignedBy && typeof assignment.assignedBy === 'object' && assignment.assignedBy.name) {
    return assignment.assignedBy.name
  }
  return 'Unknown'
}
