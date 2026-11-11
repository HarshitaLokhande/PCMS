import { api } from './client.js'

// The server sends [{ key, value }]; this returns { key: value }. Admin and PO only (coordinators get 403).
export async function listPolicy(options) {
  const { data } = await api.get('/policy', options)
  return Object.fromEntries((data ?? []).map(({ key, value }) => [key, value]))
}
