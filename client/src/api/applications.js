import { api } from './client.js'
import { queryString } from './queryString.js'

const drivePath = (id) => `/drives/${encodeURIComponent(id)}`
const applicationPath = (id) => `/applications/${encodeURIComponent(id)}`

// Returns { driveId, status, reasons: [{ code, message }], targetIndex, registrationOpen, registrationState,
// application: { id, status, review } | null }.
export async function getEligibility(driveId, options) {
  const { data } = await api.get(`${drivePath(driveId)}/eligibility`, options)
  return data
}

// D128: apply sends no body. Returns the application.
export async function applyToDrive(driveId, options) {
  const { data } = await api.post(`${drivePath(driveId)}/apply`, undefined, options)
  return data.application
}

// params: { page, limit }. Returns { items, meta } with meta { page, limit, total }.
export async function listMyApplications(params, options) {
  const { data, meta } = await api.get(`/applications/mine${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// An empty note is left out. Returns the application.
export async function withdrawApplication(id, { note } = {}, options) {
  const text = typeof note === 'string' ? note.trim() : ''
  const { data } = await api.post(`${applicationPath(id)}/withdraw`, text ? { note: text } : {}, options)
  return data.application
}

// D122, D124: held applications (Applied with review Pending), newest first. params: { page, limit }.
// Returns { items, meta }; each item has { id, studentId, driveId, targetIndex, status, review, eligibilityResult,
// appliedAt, snapshot, drive: { companyName, roleTitle, ... } }.
export async function listReviews(params, options) {
  const { data, meta } = await api.get(`/applications/reviews${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// D122: decision is 'approve' or 'reject'; the reason (5 to 500 characters) is trimmed. Returns the application.
export async function resolveReview(id, { decision, reason }, options) {
  const text = typeof reason === 'string' ? reason.trim() : ''
  const { data } = await api.post(`${applicationPath(id)}/review`, { decision, reason: text }, options)
  return data.application
}

// D123: params: { page, limit, status, review, verified } with review one of pending, approved, rejected,
// notRequired and verified 'true' or 'false'. Returns { items, meta } like listReviews, without drive.
export async function listDriveApplicants(driveId, params, options) {
  const { data, meta } = await api.get(`${drivePath(driveId)}/applicants${queryString(params)}`, options)
  return { items: data ?? [], meta }
}
