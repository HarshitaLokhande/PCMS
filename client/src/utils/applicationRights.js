// Client mirror of the Day 6 result rules (D174). Buttons only hide actions; the server stays the authority.

const RESULT_ROLES = new Set(['admin', 'po', 'coordinator'])
const TERMINAL = new Set(['Selected', 'Rejected', 'Withdrawn', 'NoShow'])
const REJECT_DRIVES = new Set(['Open', 'Closed', 'InProgress'])
const SHORTLIST_DRIVES = new Set(['Closed', 'InProgress'])
const PROCESS_DRIVES = new Set(['Closed', 'InProgress'])

const NONE = Object.freeze({
  shortlist: false,
  inRound: false,
  select: false,
  reject: false,
  round: false,
})

export function canRecordResults(user) {
  return Boolean(user && RESULT_ROLES.has(user.role))
}

// Returns which of shortlist, inRound, select, reject, round are available for this row.
export function actionsFor(application, drive) {
  if (!application || !drive) return { ...NONE }
  if (drive.status === 'Completed') return { ...NONE }
  if (application.review?.status === 'Pending') return { ...NONE }
  if (TERMINAL.has(application.status)) return { ...NONE }

  const status = application.status
  const driveStatus = drive.status
  const actions = { ...NONE }

  if (status === 'Applied') {
    actions.shortlist = SHORTLIST_DRIVES.has(driveStatus)
    actions.reject = REJECT_DRIVES.has(driveStatus)
  } else if (status === 'Shortlisted') {
    actions.inRound = driveStatus === 'InProgress'
    actions.select = driveStatus === 'InProgress'
    actions.reject = REJECT_DRIVES.has(driveStatus)
  } else if (status === 'InRound') {
    actions.select = driveStatus === 'InProgress'
    actions.reject = REJECT_DRIVES.has(driveStatus)
  }

  if (status === 'Applied' || status === 'Shortlisted' || status === 'InRound') {
    actions.round = PROCESS_DRIVES.has(driveStatus)
  }

  return actions
}
