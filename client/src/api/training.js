import { api } from './client.js'
import { queryString } from './queryString.js'

const sessionPath = (id) => `/training/${encodeURIComponent(id)}`

// TRN-1 to TRN-3 / D258 to D260. Send only set fields.

export async function listSessions({ when, page, limit } = {}, options) {
  const params = {}
  if (when) params.when = when
  if (page != null) params.page = page
  if (limit != null) params.limit = limit
  const { data, meta } = await api.get(`/training${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

export async function getSession(id, options) {
  const { data } = await api.get(sessionPath(id), options)
  return data
}

export async function createSession(body, options) {
  const payload = {}
  if (body.title !== undefined) payload.title = body.title
  if (body.venue !== undefined) payload.venue = body.venue
  if (body.capacity !== undefined) payload.capacity = body.capacity
  if (body.schedule !== undefined) payload.schedule = body.schedule
  const { data } = await api.post('/training', payload, options)
  return data
}

export async function updateSession(id, body, options) {
  const payload = {}
  if (body.title !== undefined) payload.title = body.title
  if (body.venue !== undefined) payload.venue = body.venue
  if (body.capacity !== undefined) payload.capacity = body.capacity
  if (body.schedule !== undefined) payload.schedule = body.schedule
  const { data } = await api.patch(sessionPath(id), payload, options)
  return data
}

export async function register(id, options) {
  const { data } = await api.post(`${sessionPath(id)}/register`, {}, options)
  return data
}

export async function cancel(id, options) {
  const { data } = await api.post(`${sessionPath(id)}/cancel`, {}, options)
  return data
}

export async function markAttendance(id, { attended, userIds }, options) {
  const { data } = await api.patch(
    `${sessionPath(id)}/attendance`,
    { attended, userIds },
    options
  )
  return data
}
