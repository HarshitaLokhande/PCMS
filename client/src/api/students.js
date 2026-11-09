import { api } from './client.js'
import { queryString } from './queryString.js'

const IMPORT_TIMEOUT_MS = 120000

const studentPath = (userId) => `/students/${encodeURIComponent(userId)}`

// Returns the profile.
export async function getMyProfile(options) {
  const { data } = await api.get('/students/me', options)
  return data.profile
}

// Returns the profile.
export async function createProfile(body) {
  const { data } = await api.post('/students', body)
  return data.profile
}

// Returns the profile.
export async function updateProfile(userId, body) {
  const { data } = await api.patch(studentPath(userId), body)
  return data.profile
}

// Returns the profile.
export async function getProfile(userId, options) {
  const { data } = await api.get(studentPath(userId), options)
  return data.profile
}

// Returns the declaration.
export async function saveDeclaration(userId, choice) {
  const { data } = await api.put(`${studentPath(userId)}/declaration`, { choice })
  return data.declaration
}

// Returns the profile.
export async function verifyProfile(userId) {
  const { data } = await api.post(`${studentPath(userId)}/verify`)
  return data.profile
}

// Returns { items, meta } where meta is { page, limit, total }.
export async function listStudents(params, options) {
  const { data, meta } = await api.get(`/students${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// Returns the import report. It can hold temporary passwords: keep it in component state only.
export async function importStudents(file) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post('/students/import', form, { timeoutMs: IMPORT_TIMEOUT_MS })
  return data
}
