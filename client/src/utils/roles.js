const ROLE_LABELS = {
  admin: 'Central Admin',
  po: 'Placement Officer',
  coordinator: 'Coordinator',
  volunteer: 'Volunteer',
  training: 'Training Staff',
  student: 'Student',
}

export const ROLES = Object.keys(ROLE_LABELS)

export function roleLabel(role) {
  return ROLE_LABELS[role] ?? 'Unknown role'
}
