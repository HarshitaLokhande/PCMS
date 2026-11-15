// Badge tones and labels for drives (D103), eligibility, applications and notifications. Pages never choose tones themselves.

const DRIVE_STATUS_TONES = {
  Draft: 'grey',
  Open: 'green',
  Closed: 'amber',
  InProgress: 'blue',
  Completed: 'green',
}

const REGISTRATION_STATES = {
  Draft: { label: 'Draft', tone: 'grey' },
  NotOpenYet: { label: 'Opens soon', tone: 'amber' },
  Open: { label: 'Open', tone: 'green' },
  Closed: { label: 'Closed', tone: 'amber' },
  InProgress: { label: 'In progress', tone: 'blue' },
  Completed: { label: 'Completed', tone: 'green' },
}

export function driveStatusLabel(status) {
  if (status === 'InProgress') return 'In progress'
  return status ? String(status) : '-'
}

export function driveStatusTone(status) {
  return DRIVE_STATUS_TONES[status] ?? 'grey'
}

export function registrationStateLabel(state) {
  return REGISTRATION_STATES[state]?.label ?? (state ? String(state) : '-')
}

export function registrationStateTone(state) {
  return REGISTRATION_STATES[state]?.tone ?? 'grey'
}

// D128: eligibility results.
const ELIGIBILITY_STATUSES = {
  Eligible: { label: 'Eligible', tone: 'green' },
  NotEligible: { label: 'Not eligible', tone: 'red' },
  RequiresReview: { label: 'Requires review', tone: 'amber' },
}

export function eligibilityStatusLabel(status) {
  return ELIGIBILITY_STATUSES[status]?.label ?? (status ? String(status) : '-')
}

export function eligibilityStatusTone(status) {
  return ELIGIBILITY_STATUSES[status]?.tone ?? 'grey'
}

// D129: application statuses.
const APPLICATION_STATUSES = {
  Applied: { label: 'Applied', tone: 'grey' },
  Shortlisted: { label: 'Shortlisted', tone: 'blue' },
  InRound: { label: 'In round', tone: 'blue' },
  Selected: { label: 'Selected', tone: 'green' },
  Rejected: { label: 'Rejected', tone: 'red' },
  Withdrawn: { label: 'Withdrawn', tone: 'grey' },
  NoShow: { label: 'No show', tone: 'red' },
}

export function applicationStatusLabel(status) {
  return APPLICATION_STATUSES[status]?.label ?? (status ? String(status) : '-')
}

export function applicationStatusTone(status) {
  return APPLICATION_STATUSES[status]?.tone ?? 'grey'
}

// Review of a held application. NotRequired has no badge, so its label is null.
const REVIEW_STATUSES = {
  Pending: { label: 'Held for review', tone: 'amber' },
  Approved: { label: 'Approved', tone: 'green' },
  Rejected: { label: 'Rejected', tone: 'red' },
}

export function reviewStatusLabel(status) {
  return REVIEW_STATUSES[status]?.label ?? null
}

export function reviewStatusTone(status) {
  return REVIEW_STATUSES[status]?.tone ?? 'grey'
}

// Verified flag of a profile snapshot on staff lists (D133).
export function verifiedTone(verified) {
  return verified === true ? 'green' : 'amber'
}

// D130: application_received and result notifications are green or amber, decided from their plain text.
const AMBER_WORDS = {
  application_received: /held for review/i,
  result: /rejected/i,
}

export function notificationTone(notification) {
  const pattern = AMBER_WORDS[notification?.type]
  if (!pattern) return null
  return pattern.test(String(notification.message ?? '')) ? 'amber' : 'green'
}
