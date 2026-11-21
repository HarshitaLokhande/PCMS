import { api } from './client.js'
import { queryString } from './queryString.js'

// AUD-1, AUD-3 / D235, D242. Returns { items, meta }. Send only set parameters.

export async function listAudit({ page, limit, action, entityType, driveId, from, to } = {}, options) {
  const params = {}
  if (page != null) params.page = page
  if (limit != null) params.limit = limit
  if (action) params.action = action
  if (entityType) params.entityType = entityType
  if (driveId) params.driveId = driveId
  if (from) params.from = from
  if (to) params.to = to
  const { data, meta } = await api.get(`/audit${queryString(params)}`, options)
  return { items: data ?? [], meta }
}
