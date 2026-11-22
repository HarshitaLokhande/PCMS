import { api } from './client.js'
import { queryString } from './queryString.js'

// These lists are not paginated, so meta is undefined. Shape kept as { items, meta } like other lists.

const departmentPath = (id) => `/org/departments/${encodeURIComponent(id)}`
const categoryPath = (id) => `/org/categories/${encodeURIComponent(id)}`
const programmePath = (id) => `/org/programmes/${encodeURIComponent(id)}`

// params: { departmentId, categoryId, active } with active as 'true' or 'false'.
export async function listProgrammes(params, options) {
  const { data, meta } = await api.get(`/org/programmes${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

export async function listDepartments(options) {
  const { data, meta } = await api.get('/org/departments', options)
  return { items: data ?? [], meta }
}

export async function listCategories(options) {
  const { data, meta } = await api.get('/org/categories', options)
  return { items: data ?? [], meta }
}

// Returns the department.
export async function createDepartment(body, options) {
  const { data } = await api.post('/org/departments', body, options)
  return data.department
}

// Send only the fields that changed. Returns the department.
export async function updateDepartment(id, body, options) {
  const { data } = await api.patch(departmentPath(id), body, options)
  return data.department
}

// Returns the category.
export async function createCategory(body, options) {
  const { data } = await api.post('/org/categories', body, options)
  return data.category
}

// Send only the fields that changed. Returns the category.
export async function updateCategory(id, body, options) {
  const { data } = await api.patch(categoryPath(id), body, options)
  return data.category
}

// Returns the programme.
export async function createProgramme(body, options) {
  const { data } = await api.post('/org/programmes', body, options)
  return data.programme
}

// Send only the fields that changed. Returns the programme.
export async function updateProgramme(id, body, options) {
  const { data } = await api.patch(programmePath(id), body, options)
  return data.programme
}
