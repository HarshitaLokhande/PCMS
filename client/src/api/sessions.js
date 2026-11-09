import { api } from './client.js'

// Not paginated, so meta is undefined. Sessions come newest first (by startDate).
export async function listSessions(options) {
  const { data, meta } = await api.get('/sessions', options)
  return { items: data ?? [], meta }
}
