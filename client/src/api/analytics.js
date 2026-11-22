import { api } from './client.js'
import { queryString } from './queryString.js'

// ANA-1 to ANA-4 / D229 to D234. Returns the useful part of each response.

export async function getOverview({ batch, departmentId, sessionId } = {}, options) {
  const params = {}
  if (batch != null && batch !== '') params.batch = batch
  if (departmentId) params.departmentId = departmentId
  if (sessionId) params.sessionId = sessionId
  const { data } = await api.get(`/analytics/overview${queryString(params)}`, options)
  return data
}

export async function listDrives({ page, limit, status, sessionId } = {}, options) {
  const params = {}
  if (page != null) params.page = page
  if (limit != null) params.limit = limit
  if (status) params.status = status
  if (sessionId) params.sessionId = sessionId
  const { data, meta } = await api.get(`/analytics/drives${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

export async function getDriveDetail(id, options) {
  const { data } = await api.get(`/analytics/drives/${encodeURIComponent(id)}`, options)
  return data
}

export async function getWorkload(options) {
  const { data } = await api.get('/analytics/workload', options)
  return data ?? []
}
