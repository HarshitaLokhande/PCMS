import { api } from './client.js'
import { queryString } from './queryString.js'

// params: { page, limit, unread: 'true' | 'false' }. Returns { items, meta } with meta { page, limit, total }.
export async function listNotifications(params, options) {
  const { data, meta } = await api.get(`/notifications${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// Returns the number of unread notifications.
export async function getUnreadCount(options) {
  const { data } = await api.get('/notifications/unread-count', options)
  return Number(data?.count) || 0
}

// Returns the notification.
export async function markNotificationRead(id, options) {
  const { data } = await api.post(`/notifications/${encodeURIComponent(id)}/read`, {}, options)
  return data.notification
}

// Returns the number of notifications that were marked read.
export async function markAllNotificationsRead(options) {
  const { data } = await api.post('/notifications/read-all', {}, options)
  return Number(data?.updated) || 0
}
