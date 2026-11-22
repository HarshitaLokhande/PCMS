import { api } from './client.js'

const sessionPath = (id) => `/sessions/${encodeURIComponent(id)}`

// Not paginated, so meta is undefined. Sessions come newest first (by startDate).
export async function listSessions(options) {
  const { data, meta } = await api.get('/sessions', options)
  return { items: data ?? [], meta }
}

// Returns the session.
export async function createSession(body, options) {
  const { data } = await api.post('/sessions', body, options)
  return data.session
}

// Send only the fields that changed. Returns the session.
export async function updateSession(id, body, options) {
  const { data } = await api.patch(sessionPath(id), body, options)
  return data.session
}
