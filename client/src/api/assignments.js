import { api } from './client.js'
import { queryString } from './queryString.js'

const assignmentPath = (id) => `/assignments/${encodeURIComponent(id)}`

function optionalScope(scope) {
  if (!scope || typeof scope !== 'object') return undefined
  const body = {}
  if (scope.departmentId) body.departmentId = scope.departmentId
  if (scope.categoryId) body.categoryId = scope.categoryId
  if (Array.isArray(scope.programmeIds) && scope.programmeIds.length > 0) {
    body.programmeIds = scope.programmeIds
  }
  if (!body.departmentId && !body.categoryId && !body.programmeIds) return undefined
  return body
}

// D187 / D207: params { driveId, userId, active, page, limit }. Returns { items, meta }.
export async function listAssignments(params, options) {
  const { data, meta } = await api.get(`/assignments${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// D205: returns the candidates array { id, name, email, role }.
export async function listCandidates({ driveId, q } = {}, options) {
  const params = { driveId }
  if (q !== undefined && q !== null && q !== '') params.q = q
  const { data } = await api.get(`/assignments/candidates${queryString(params)}`, options)
  return data?.items ?? []
}

// D188: never send assignedBy, role or active. Empty scope is omitted. Returns the assignment.
export async function createAssignment({ userId, driveId, functions, scope } = {}, options) {
  const body = { userId, driveId, functions }
  const cleaned = optionalScope(scope)
  if (cleaned) body.scope = cleaned
  const { data } = await api.post('/assignments', body, options)
  return data
}

// D187: send only set fields. Returns the assignment.
export async function updateAssignment(id, { functions, scope, active } = {}, options) {
  const body = {}
  if (functions !== undefined) body.functions = functions
  if (scope !== undefined) {
    const cleaned = optionalScope(scope)
    body.scope = cleaned ?? { programmeIds: [] }
  }
  if (active !== undefined) body.active = active
  const { data } = await api.patch(assignmentPath(id), body, options)
  return data
}

// D187 / D207: active assignments for the caller. Returns the array.
export async function listMyAssignments(options) {
  const { data } = await api.get('/assignments/mine', options)
  return data ?? []
}
