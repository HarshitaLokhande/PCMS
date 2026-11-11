import { api } from './client.js'
import { queryString } from './queryString.js'

const companyPath = (id) => `/companies/${encodeURIComponent(id)}`

// params: { q, page, limit } where q is a name prefix. Returns { items, meta } with meta { page, limit, total }.
export async function listCompanies(params, options) {
  const { data, meta } = await api.get(`/companies${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// Returns the company.
export async function getCompany(id, options) {
  const { data } = await api.get(companyPath(id), options)
  return data.company
}

// Returns the company.
export async function createCompany(body, options) {
  const { data } = await api.post('/companies', body, options)
  return data.company
}

// Send only the fields that changed. Returns the company.
export async function updateCompany(id, body, options) {
  const { data } = await api.patch(companyPath(id), body, options)
  return data.company
}
