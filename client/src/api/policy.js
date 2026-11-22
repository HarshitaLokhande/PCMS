import { api } from './client.js'

// Server: GET /api/policy → [{ key, value }, ...] (admin and PO only).
export async function listPolicy(options) {
  const { data } = await api.get('/policy', options)
  return Array.isArray(data) ? data : []
}

// Server: PATCH /api/policy/:key with { value, reason } (admin only). Returns { key, value }.
export async function updatePolicy(key, { value, reason }, options) {
  const { data } = await api.patch(`/policy/${encodeURIComponent(key)}`, { value, reason }, options)
  return data
}
