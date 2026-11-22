// Badge tones and labels for drives (D103), eligibility, applications, offers and notifications.
// Pages never choose tones themselves.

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

// D177 / D178: offer lifecycle statuses and type badges.
const OFFER_STATUSES = {
  Selected: { label: 'Selected', tone: 'blue' },
  OfferLetterReceived: { label: 'Offer letter received', tone: 'amber' },
  Accepted: { label: 'Accepted', tone: 'green' },
  Declined: { label: 'Declined', tone: 'grey' },
  CancelledByCompany: { label: 'Cancelled by company', tone: 'red' },
}

const OFFER_TYPES = {
  fulltime: { label: 'Full-time', tone: 'grey' },
  internship: { label: 'Internship', tone: 'grey' },
  ppo: { label: 'PPO', tone: 'grey' },
}

export function offerStatusLabel(status) {
  return OFFER_STATUSES[status]?.label ?? (status ? String(status) : '-')
}

export function offerStatusTone(status) {
  return OFFER_STATUSES[status]?.tone ?? 'grey'
}

export function offerTypeLabel(type) {
  return OFFER_TYPES[type]?.label ?? (type ? String(type) : '-')
}

export function offerTypeTone(type) {
  return OFFER_TYPES[type]?.tone ?? 'grey'
}

export function offerFinalLabel() {
  return 'Final'
}

export function offerFinalTone() {
  return 'green'
}

// D182: debarment lifecycle statuses.
const DEBARMENT_STATUSES = {
  Proposed: { label: 'Proposed', tone: 'amber' },
  Confirmed: { label: 'Confirmed', tone: 'red' },
  Waived: { label: 'Waived', tone: 'grey' },
  Expired: { label: 'Expired', tone: 'grey' },
}

export function debarmentStatusLabel(status) {
  return DEBARMENT_STATUSES[status]?.label ?? (status ? String(status) : '-')
}

export function debarmentStatusTone(status) {
  return DEBARMENT_STATUSES[status]?.tone ?? 'grey'
}

// D207: assignment Active / Inactive and function badges.
export function assignmentActiveLabel(active) {
  return active === true ? 'Active' : 'Inactive'
}

export function assignmentActiveTone(active) {
  return active === true ? 'green' : 'grey'
}

export function assignmentFunctionTone() {
  return 'grey'
}

// D208: interview round mode badges.
const INTERVIEW_MODES = {
  online: { label: 'Online', tone: 'blue' },
  offline: { label: 'Offline', tone: 'grey' },
  hybrid: { label: 'Hybrid', tone: 'amber' },
}

export function interviewModeLabel(mode) {
  return INTERVIEW_MODES[mode]?.label ?? (mode ? String(mode) : '-')
}

export function interviewModeTone(mode) {
  return INTERVIEW_MODES[mode]?.tone ?? 'grey'
}

// D213: queue entry status badges. Labels live in utils/queueRights.js (QUEUE_STATUS_WORDS).
const QUEUE_STATUS_TONES = {
  NotArrived: 'grey',
  CalledToWaitingRoom: 'amber',
  Ongoing: 'blue',
  Completed: 'green',
  Absent: 'red',
}

export function queueStatusTone(status) {
  return QUEUE_STATUS_TONES[status] ?? 'grey'
}

// D130 / D131: application_received and result are green or amber from their plain text.
// D179: offer_choice_deadline and offer_fallback_applied are always amber.
// D184: debarment_set is always amber.
// D214: queue_status is always amber.
const AMBER_WORDS = {
  application_received: /held for review/i,
  result: /rejected/i,
}

const ALWAYS_AMBER = new Set([
  'offer_choice_deadline',
  'offer_fallback_applied',
  'debarment_set',
  'queue_status',
])

export function notificationTone(notification) {
  if (ALWAYS_AMBER.has(notification?.type)) return 'amber'
  const pattern = AMBER_WORDS[notification?.type]
  if (!pattern) return null
  return pattern.test(String(notification.message ?? '')) ? 'amber' : 'green'
}

// D262: interview experience moderation statuses (tones match Pending / Approved / Rejected elsewhere).
const EXPERIENCE_STATUSES = {
  Pending: { label: 'Waiting for review', tone: 'amber' },
  Approved: { label: 'Visible to students', tone: 'green' },
  Rejected: { label: 'Not approved by the moderators', tone: 'red' },
}

export function experienceStatusLabel(status) {
  return EXPERIENCE_STATUSES[status]?.label ?? (status ? String(status) : '-')
}

export function experienceStatusTone(status) {
  return EXPERIENCE_STATUSES[status]?.tone ?? 'grey'
}

// D265: student training session badges.
const TRAINING_STATUSES = {
  Attended: { label: 'Attended', tone: 'green' },
  Registered: { label: 'Registered', tone: 'blue' },
  Full: { label: 'Full', tone: 'amber' },
  Open: { label: 'Open', tone: 'green' },
}

export function trainingStatusLabel(status) {
  return TRAINING_STATUSES[status]?.label ?? (status ? String(status) : '-')
}

export function trainingStatusTone(status) {
  return TRAINING_STATUSES[status]?.tone ?? 'grey'
}

export function trainingAttendanceLabel(attended) {
  return attended === true ? 'Present' : 'Absent'
}

export function trainingAttendanceTone(attended) {
  return attended === true ? 'green' : 'grey'
}
