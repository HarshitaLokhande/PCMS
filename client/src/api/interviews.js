import { api } from './client.js'
import { queryString } from './queryString.js'

const roundPath = (id) => `/interviews/rounds/${encodeURIComponent(id)}`
const panelPath = (id) => `/interviews/panels/${encodeURIComponent(id)}`
const entryPath = (id) => `/interviews/entries/${encodeURIComponent(id)}`

// D187 / D189: returns the rounds array (each item has panelCount).
export async function listRounds(driveId, options) {
  const { data } = await api.get(`/interviews/rounds${queryString({ driveId })}`, options)
  return data?.items ?? []
}

// D189: omit an empty location. Returns the round.
export async function createRound(body, options) {
  const payload = {
    driveId: body.driveId,
    name: typeof body.name === 'string' ? body.name.trim() : body.name,
    mode: body.mode,
    dateTime: body.dateTime,
  }
  const location = typeof body.location === 'string' ? body.location.trim() : body.location
  if (location) payload.location = location
  const { data } = await api.post('/interviews/rounds', payload, options)
  return data
}

// D189 / D198: send only set fields; location "" clears it. Returns the round.
export async function updateRound(id, body, options) {
  const payload = {}
  if (body.name !== undefined) payload.name = typeof body.name === 'string' ? body.name.trim() : body.name
  if (body.mode !== undefined) payload.mode = body.mode
  if (body.dateTime !== undefined) payload.dateTime = body.dateTime
  if (body.location !== undefined) {
    payload.location = typeof body.location === 'string' ? body.location.trim() : body.location
  }
  const { data } = await api.patch(roundPath(id), payload, options)
  return data
}

// D187 / D199: one call for the drive (or roundId). Returns the panels array.
export async function listPanels({ driveId, roundId } = {}, options) {
  const { data } = await api.get(`/interviews/panels${queryString({ driveId, roundId })}`, options)
  return data?.items ?? []
}

// D190: never send driveId; volunteerIds only when chosen. Returns the panel.
export async function createPanel(body, options) {
  const payload = {
    roundId: body.roundId,
    name: typeof body.name === 'string' ? body.name.trim() : body.name,
    room: typeof body.room === 'string' ? body.room.trim() : body.room,
  }
  if (Array.isArray(body.volunteerIds) && body.volunteerIds.length > 0) {
    payload.volunteerIds = body.volunteerIds
  }
  const { data } = await api.post('/interviews/panels', payload, options)
  return data
}

// D190 / D199: send only set fields; volunteerIds replaces the whole list. Returns the panel.
export async function updatePanel(id, body, options) {
  const payload = {}
  if (body.name !== undefined) payload.name = typeof body.name === 'string' ? body.name.trim() : body.name
  if (body.room !== undefined) payload.room = typeof body.room === 'string' ? body.room.trim() : body.room
  if (body.volunteerIds !== undefined) payload.volunteerIds = body.volunteerIds
  const { data } = await api.patch(panelPath(id), payload, options)
  return data
}

// D191 / D201: 200 and 207 are both normal results (response.ok). Returns the report.
export async function addEntries(panelId, studentIds, options) {
  const { data } = await api.post(`${panelPath(panelId)}/entries`, { studentIds }, options)
  return data
}

// D200: reason 5 to 500 characters. Returns { removed: true }.
export async function removeEntry(id, reason, options) {
  const text = typeof reason === 'string' ? reason.trim() : ''
  const { data } = await api.post(`${entryPath(id)}/remove`, { reason: text }, options)
  return data
}

// D193: staff board for the drive. Returns { rounds, truncated }.
export async function getDriveBoard(driveId, options) {
  const { data } = await api.get(`/interviews/drives/${encodeURIComponent(driveId)}/board`, options)
  return data
}

// D193: board for one panel. Returns { panel, entries }.
export async function getPanelBoard(panelId, options) {
  const { data } = await api.get(`${panelPath(panelId)}/board`, options)
  return data
}

// D193: student's own interviews. Returns the items array.
export async function listMyInterviews(options) {
  const { data } = await api.get('/interviews/mine', options)
  return data?.items ?? []
}

// D192: send only set fields. Returns the entry board item.
export async function updateEntryStatus(id, { status, note } = {}, options) {
  const payload = { status }
  const text = typeof note === 'string' ? note.trim() : ''
  if (text) payload.note = text
  const { data } = await api.patch(`${entryPath(id)}/status`, payload, options)
  return data?.entry ?? data
}
