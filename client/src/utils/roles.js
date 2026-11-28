const ROLE_LABELS = {
  admin: 'Administrator',
  po: 'Placement Officer',
  coordinator: 'Coordinator',
  volunteer: 'Volunteer',
  training: 'Training staff',
  student: 'Student',
}

export const ROLES = Object.keys(ROLE_LABELS)

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? 'Unknown role'
}
