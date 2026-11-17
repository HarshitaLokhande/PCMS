import { canAccess, findRoute } from '../config/routes.js'

const REVIEW_ROLES = ['admin', 'po']
const MAX_SHOWN_COUNT = 99

const idText = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

// D130 / D179 / D184 / D214: where a notification leads, or null. Only pages the role may open are returned.
export function notificationTarget(notification, role) {
  const data = notification?.data ?? {}
  const offerId = idText(data.offerId)
  const applicationId = idText(data.applicationId)
  const driveId = idText(data.driveId)
  const type = notification?.type

  let path = null
  // D184: checked before driveId; debarment_set payloads also carry a driveId.
  if (type === 'debarment_set') {
    if (REVIEW_ROLES.includes(role)) path = '/debarments'
    else if (role === 'student') path = '/applications'
  } else if (role === 'student' && (type === 'interview_scheduled' || type === 'queue_status')) {
    // D214: checked before driveId; these payloads also carry a driveId.
    path = '/interview-status'
  } else if (role === 'volunteer' && type === 'assignment') {
    // D214: checked before driveId; assignment payloads also carry a driveId.
    path = '/queue'
  } else if (offerId && role === 'student') path = '/offers'
  else if (applicationId && role === 'student') path = '/applications'
  else if (driveId) path = `/drives/${encodeURIComponent(driveId)}`
  else if (applicationId && REVIEW_ROLES.includes(role)) path = '/reviews'

  return path && canAccess(findRoute(path), role) ? path : null
}

// '' at 0, '99+' above 99.
export function unreadCountText(count) {
  if (!count || count <= 0) return ''
  return count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : String(count)
}

// The bell and the notifications page are separate; a change in one tells the other to refresh.
// source names the sender, so a listener can skip the changes it made itself.
const changes = new EventTarget()
const CHANGED = 'changed'

export function announceNotificationsChanged(source) {
  changes.dispatchEvent(new CustomEvent(CHANGED, { detail: { source } }))
}

// listener receives the source. Returns a function that stops listening.
export function onNotificationsChanged(listener) {
  const handle = (event) => listener(event.detail?.source)
  changes.addEventListener(CHANGED, handle)
  return () => changes.removeEventListener(CHANGED, handle)
}
