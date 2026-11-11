// Badge tones for drive statuses and registration states (D103). Pages never choose tones themselves.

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
