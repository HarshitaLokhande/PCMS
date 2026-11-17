// Client mirror of QUEUE_TRANSITIONS actions (D213). Buttons only hide actions; the server stays the authority.

export const QUEUE_STATUS_WORDS = Object.freeze({
  NotArrived: 'Not arrived yet',
  CalledToWaitingRoom: 'Called to the waiting room',
  Ongoing: 'Interview in progress',
  Completed: 'Completed',
  Absent: 'Marked absent',
})

const QUEUE_ACTIONS = Object.freeze({
  NotArrived: [
    { status: 'CalledToWaitingRoom', label: 'Call to waiting room', tone: 'primary' },
    { status: 'Absent', label: 'Mark absent', tone: 'danger' },
  ],
  CalledToWaitingRoom: [
    { status: 'Ongoing', label: 'Start interview', tone: 'primary' },
    { status: 'Absent', label: 'Mark absent', tone: 'danger' },
  ],
  Ongoing: [{ status: 'Completed', label: 'Complete', tone: 'primary' }],
  Absent: [{ status: 'CalledToWaitingRoom', label: 'Call again', tone: 'primary' }],
  Completed: [],
})

const STAFF_REMOVE_ROLES = new Set(['admin', 'po', 'coordinator'])

// Allowed status moves for the entry's current status (D213 / QUEUE_TRANSITIONS).
export function queueActionsFor(status) {
  return QUEUE_ACTIONS[status] ?? []
}

// D200 / D213: remove only while NotArrived, and never for a volunteer.
export function canRemoveEntry(user, entry) {
  if (!user || !entry || entry.status !== 'NotArrived') return false
  return STAFF_REMOVE_ROLES.has(user.role)
}
