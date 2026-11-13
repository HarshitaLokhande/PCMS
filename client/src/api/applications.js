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
