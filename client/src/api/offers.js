import { api } from './client.js'

const offerPath = (id) => `/offers/${encodeURIComponent(id)}`
const studentOffersPath = (userId) => `/students/${encodeURIComponent(userId)}/offers`
const driveOffersPath = (driveId) => `/drives/${encodeURIComponent(driveId)}/offers`

function optionalText(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text || undefined
}

// D177: returns { offers, choice } where choice is { pending, deadline }.
export async function listStudentOffers(userId, options) {
  const { data } = await api.get(studentOffersPath(userId), options)
  return {
    offers: data?.offers ?? [],
    choice: data?.choice ?? { pending: false, deadline: null },
  }
}

// D178: returns the items array (each offer plus student name and enrollmentNo).
export async function listDriveOffers(driveId, options) {
  const { data } = await api.get(driveOffersPath(driveId), options)
  return data?.items ?? []
}

// D142: body is { offerId }. Returns the student's offers list.
export async function chooseOffer(offerId, options) {
  const { data } = await api.post('/offers/choose', { offerId }, options)
  return data?.offers ?? []
}

// D140: no body. Returns the offer.
export async function acceptOffer(offerId, options) {
  const { data } = await api.post(`${offerPath(offerId)}/accept`, undefined, options)
  return data?.offer
}

// D140: reason required. Returns the offer.
export async function declineOffer(offerId, reason, options) {
  const { data } = await api.post(
    `${offerPath(offerId)}/decline`,
    { reason: typeof reason === 'string' ? reason.trim() : reason },
    options
  )
  return data?.offer
}

// D140: staff PUT. Empty optional fields are left out. Returns the offer.
export async function changeOfferStatus(offerId, { status, joiningDate, reason, note } = {}, options) {
  const body = { status }
  const date = optionalText(joiningDate)
  if (date) body.joiningDate = date
  const reasonText = optionalText(reason)
  if (reasonText) body.reason = reasonText
  const noteText = optionalText(note)
  if (noteText) body.note = noteText
  const { data } = await api.put(`${offerPath(offerId)}/status`, body, options)
  return data?.offer
}

// D161: reason required. Returns the student's offers list.
export async function overrideOffer(offerId, reason, options) {
  const { data } = await api.post(
    `${offerPath(offerId)}/override`,
    { reason: typeof reason === 'string' ? reason.trim() : reason },
    options
  )
  return data?.offers ?? []
}
