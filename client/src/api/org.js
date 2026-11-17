import { api } from './client.js'
import { queryString } from './queryString.js'

// These lists are not paginated, so meta is undefined. Shape kept as { items, meta } like other lists.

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
