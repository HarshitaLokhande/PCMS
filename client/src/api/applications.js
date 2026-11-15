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

const IMPORT_TIMEOUT_MS = 120000

function optionalNote(note) {
  const text = typeof note === 'string' ? note.trim() : ''
  return text ? { note: text } : {}
}

// D135: status is Shortlisted, InRound or Rejected. An empty note is left out. Returns the application.
export async function changeApplicationStatus(id, { status, note } = {}, options) {
  const { data } = await api.patch(
    `${applicationPath(id)}/status`,
    { status, ...optionalNote(note) },
    options
  )
  return data.application
}

// D139: body.type is required (fulltime, internship, ppo). Returns { application, offer }.
export async function selectApplication(id, body, options) {
  const payload = { type: body.type }
  const role = typeof body.role === 'string' ? body.role.trim() : ''
  if (role) payload.role = role
  if (body.packageLpa !== undefined && body.packageLpa !== null && body.packageLpa !== '') {
    payload.packageLpa = body.packageLpa
  }
  if (body.type === 'internship') {
    if (body.startDate) payload.startDate = body.startDate
    if (body.endDate) payload.endDate = body.endDate
  }
  Object.assign(payload, optionalNote(body.note))
  const { data } = await api.post(`${applicationPath(id)}/select`, payload, options)
  return { application: data.application, offer: data.offer }
}

// D148, D170: send only the fields that were set. Returns the application.
export async function recordRound(id, body, options) {
  const payload = { name: typeof body.name === 'string' ? body.name.trim() : body.name }
  if (body.attendance) payload.attendance = body.attendance
  if (body.result) payload.result = body.result
  Object.assign(payload, optionalNote(body.note))
  const { data } = await api.post(`${applicationPath(id)}/rounds`, payload, options)
  return data.application
}

// D172, D176: multipart CSV. A 207 is a normal result (response.ok). Returns { total, succeeded, failed, errors }.
export async function importResults(driveId, file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post(`${drivePath(driveId)}/results/import`, form, {
    timeoutMs: IMPORT_TIMEOUT_MS,
  })
  return data
}
