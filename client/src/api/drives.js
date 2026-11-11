import { api } from './client.js'
import { queryString } from './queryString.js'

const drivePath = (id) => `/drives/${encodeURIComponent(id)}`

// params: { status, level, sessionId, companyId, page, limit }. Returns { items, meta } with meta { page, limit, total }.
export async function listDrives(params, options) {
  const { data, meta } = await api.get(`/drives${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// Returns the drive.
export async function getDrive(id, options) {
  const { data } = await api.get(drivePath(id), options)
  return data.drive
}

// Returns the drive.
export async function createDrive(body, options) {
  const { data } = await api.post('/drives', body, options)
  return data.drive
}

// Send only the fields that changed; targets replaces the whole list. Returns the drive.
export async function updateDrive(id, body, options) {
  const { data } = await api.patch(drivePath(id), body, options)
  return data.drive
}

async function lifecycle(id, action, body, options) {
  const { data } = await api.post(`${drivePath(id)}/${action}`, body ?? {}, options)
  return data.drive
}

// Each lifecycle action returns the drive.
export const publishDrive = (id, options) => lifecycle(id, 'publish', undefined, options)
export const closeDrive = (id, options) => lifecycle(id, 'close', undefined, options)
export const lockCriteria = (id, options) => lifecycle(id, 'lock-criteria', undefined, options)
export const completeDrive = (id, options) => lifecycle(id, 'complete', undefined, options)

// registrationClosesAt is an ISO text with an explicit offset (istInputToIso).
export const reopenDrive = (id, { reason, registrationClosesAt }, options) =>
  lifecycle(id, 'reopen', { reason, registrationClosesAt }, options)

export const unlockCriteria = (id, { reason }, options) => lifecycle(id, 'unlock-criteria', { reason }, options)
