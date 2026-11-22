import { api } from './client.js'
import { queryString } from './queryString.js'

const userPath = (id) => `/users/${encodeURIComponent(id)}`

// Returns { items, meta } where meta is { page, limit, total }.
export async function listUsers(params, options) {
  const { data, meta } = await api.get(`/users${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// Returns { user, temporaryPassword }. The password is not kept by this module.
export async function createUser(body, options) {
  const { data } = await api.post('/users', body, options)
  return data
}

// Send only the fields that changed. Returns the user.
export async function updateUser(id, body, options) {
  const { data } = await api.patch(userPath(id), body, options)
  return data.user
}
