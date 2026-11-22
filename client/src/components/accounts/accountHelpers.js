import { roleLabel } from '../../utils/roles.js'

export const NAME_MIN = 2
export const NAME_MAX = 100
export const EMAIL_MAX = 254
export const SEARCH_MAX = 100
export const PAGE_SIZE = 20
export const SEARCH_DEBOUNCE_MS = 300
export const RELOAD_STATUSES = [403, 409]

export const MANAGEABLE_ROLES = Object.freeze({
  admin: ['po', 'coordinator', 'volunteer', 'training'],
  po: ['coordinator', 'volunteer'],
})

export const ACTIVE_FILTER_OPTIONS = [
  { value: '', label: 'Any status' },
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
]

export const PASSWORD_ONCE_LINE =
  'Shown only once. Share it privately and ask the person to change it from Change password after the first login.'

export const PASSWORD_LEAVE_WARNING =
  'Temporary passwords are shown only once. Note them now. Leaving this page clears them.'

export const DEACTIVATE_CONFIRM =
  'A deactivated person cannot log in or use the app, and loses real-time access at once.'

export const sameId = (a, b) =>
  a != null && b != null && String(a).toLowerCase() === String(b).toLowerCase()

export function manageableRolesFor(role) {
  return MANAGEABLE_ROLES[role] || []
}

export function roleOptionsFor(callerRole) {
  return manageableRolesFor(callerRole).map((value) => ({
    value,
    label: roleLabel(value),
  }))
}

export function validateName(name) {
  const clean = typeof name === 'string' ? name.trim() : ''
  if (clean.length < NAME_MIN || clean.length > NAME_MAX) {
    return `Use ${NAME_MIN} to ${NAME_MAX} characters.`
  }
  return ''
}

export function validateEmail(email) {
  const clean = typeof email === 'string' ? email.trim() : ''
  if (!clean) return 'Enter an email address.'
  if (clean.length > EMAIL_MAX) return `Use at most ${EMAIL_MAX} characters.`
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return 'Enter a valid email address.'
  return ''
}

export function nameById(items, id) {
  if (id == null || id === '') return '-'
  return items.find((row) => sameId(row._id, id))?.name || '-'
}

export function canManageRow(user, row) {
  if (!user || !row) return false
  if (row.role === 'admin' || row.role === 'student') return false
  const selfId = user.id ?? user._id
  if (sameId(row._id, selfId)) return false
  return manageableRolesFor(user.role).includes(row.role)
}

export function idValue(value) {
  if (value == null || value === '') return ''
  return String(value)
}
