import { api } from './client.js'
import { queryString } from './queryString.js'

// EXP-1 to EXP-4 / D250, D251, D252. Send only set fields; never moderationStatus, authorId or moderatedBy.

export async function submitExperience(body, options) {
  const payload = {}
  if (body.company !== undefined) payload.company = body.company
  if (body.role !== undefined) payload.role = body.role
  if (body.year !== undefined) payload.year = body.year
  if (body.rounds !== undefined) payload.rounds = body.rounds
  if (body.topics !== undefined) payload.topics = body.topics
  if (body.tips !== undefined && body.tips !== '') payload.tips = body.tips
  if (body.anonymous !== undefined) payload.anonymous = body.anonymous
  const { data } = await api.post('/experiences', payload, options)
  return data
}

export async function listExperiences({ company, year, page, limit } = {}, options) {
  const params = {}
  if (page != null) params.page = page
  if (limit != null) params.limit = limit
  if (company) params.company = company
  if (year != null && year !== '') params.year = year
  const { data, meta } = await api.get(`/experiences${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

export async function listMyExperiences(options) {
  const { data } = await api.get('/experiences/mine', options)
  return Array.isArray(data) ? data : []
}

export async function listModeration({ status, page, limit } = {}, options) {
  const params = {}
  if (page != null) params.page = page
  if (limit != null) params.limit = limit
  if (status) params.status = status
  const { data, meta } = await api.get(`/experiences/moderation${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

export async function moderateExperience(id, { action, reason } = {}, options) {
  const body = { action }
  if (reason !== undefined && reason !== null && reason !== '') body.reason = reason
  const { data } = await api.patch(`/experiences/${encodeURIComponent(id)}/moderation`, body, options)
  return data
}
