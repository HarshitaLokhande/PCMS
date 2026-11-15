import { api } from './client.js'
import { queryString } from './queryString.js'

const debarmentPath = (id) => `/debarments/${encodeURIComponent(id)}`

// D182: params { status, page, limit }. Returns { items, meta } with meta { page, limit, total }.
export async function listDebarments(params, options) {
  const { data, meta } = await api.get(`/debarments${queryString(params)}`, options)
  return { items: data ?? [], meta }
}

// D164 / D182: send only set fields; never drivesRemaining with waive. Returns the debarment.
export async function decideDebarment(id, { decision, drivesRemaining, reason } = {}, options) {
  const body = {
    decision,
    reason: typeof reason === 'string' ? reason.trim() : reason,
  }
  if (decision === 'confirm' && drivesRemaining !== undefined && drivesRemaining !== null) {
    body.drivesRemaining = drivesRemaining
  }
  const { data } = await api.post(`${debarmentPath(id)}/decision`, body, options)
  return data?.debarment
}

// D183: student's own Confirmed, Waived and Expired debarments. Returns the items array.
export async function listMyDebarments(options) {
  const { data } = await api.get('/debarments/mine', options)
  return data?.items ?? []
}
