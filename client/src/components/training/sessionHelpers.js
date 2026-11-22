import { isHttpUrl } from '../../utils/urls.js'

const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i
const HTTP_SCHEME = /^https?:\/\//i

export const CAPACITY_MIN = 1
export const CAPACITY_MAX = 1000
export const TITLE_MAX = 120
export const VENUE_MAX = 200
export const ATTENDANCE_BATCH_MAX = 100

export const BAD_SCHEME = 'Venue links must start with http:// or https://'
export const CAPACITY_ERROR = `Enter a whole number from ${CAPACITY_MIN} to ${CAPACITY_MAX}.`
export const END_AFTER_START = 'End must be after start.'

export function studentSessionStatus(session) {
  if (session.registered && session.attended) return 'Attended'
  if (session.registered) return 'Registered'
  if ((session.seatsLeft ?? 0) <= 0) return 'Full'
  return 'Open'
}

export function sessionStarted(session, now = Date.now()) {
  const start = session?.schedule?.start
  if (!start) return true
  const ms = Date.parse(start)
  return Number.isNaN(ms) ? true : ms <= now
}

export function sessionEnded(session, now = Date.now()) {
  const end = session?.schedule?.end
  if (!end) return true
  const ms = Date.parse(end)
  return Number.isNaN(ms) ? true : ms < now
}

export function canRegister(session, now = Date.now()) {
  return !session.registered && (session.seatsLeft ?? 0) > 0 && !sessionStarted(session, now)
}

export function canCancel(session) {
  return Boolean(session.registered) && session.attended !== true
}

export function venueError(venue) {
  const text = typeof venue === 'string' ? venue.trim() : ''
  if (!text) return 'Enter a venue or link.'
  if (text.length > VENUE_MAX) return `Use at most ${VENUE_MAX} characters.`
  if (SCHEME_PATTERN.test(text) && !HTTP_SCHEME.test(text)) return BAD_SCHEME
  return ''
}

export function parseCapacity(text) {
  const trimmed = typeof text === 'string' ? text.trim() : ''
  if (!/^\d+$/.test(trimmed)) return { error: CAPACITY_ERROR }
  const value = Number(trimmed)
  if (value < CAPACITY_MIN || value > CAPACITY_MAX) return { error: CAPACITY_ERROR }
  return { value }
}

export { isHttpUrl }
