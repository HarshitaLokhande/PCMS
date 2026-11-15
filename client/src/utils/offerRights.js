// Client mirror of the Day 6 offer button rules (D177, D178). Buttons only hide actions; the server stays the authority.

// Copies the server's FALLBACK_NOTE (offerChoiceService.FALLBACK_NOTE).
export const FALLBACK_NOTE = 'Not chosen: fallback to the earliest joining date'

const CHOICE_TYPES = new Set(['fulltime', 'ppo'])
const CHOICE_STATUSES = new Set(['Selected', 'OfferLetterReceived', 'Accepted'])
const STUDENT_DECLINE = new Set(['Selected', 'OfferLetterReceived', 'Accepted'])

const STUDENT_NONE = Object.freeze({ choose: false, accept: false, decline: false })
const STAFF_NONE = Object.freeze({
  letter: false,
  accept: false,
  decline: false,
  cancel: false,
  override: false,
})

// D177: which of choose, accept, decline the student may see for this offer.
export function studentOfferActions(offer, choice) {
  if (!offer || offer.status === 'CancelledByCompany') return { ...STUDENT_NONE }

  const status = offer.status
  return {
    choose:
      choice?.pending === true && CHOICE_TYPES.has(offer.type) && CHOICE_STATUSES.has(status),
    accept: status === 'OfferLetterReceived',
    decline: STUDENT_DECLINE.has(status),
  }
}

// D178: which of letter, accept, decline, cancel, override staff may see for this offer.
export function staffOfferActions(offer) {
  if (!offer || offer.status === 'CancelledByCompany') return { ...STAFF_NONE }

  const actions = { ...STAFF_NONE }
  const status = offer.status

  if (status === 'Selected') {
    actions.letter = true
    actions.decline = true
    actions.cancel = true
  } else if (status === 'OfferLetterReceived') {
    actions.accept = true
    actions.decline = true
    actions.cancel = true
  } else if (status === 'Accepted') {
    actions.decline = true
    actions.cancel = true
  } else if (status === 'Declined') {
    const history = Array.isArray(offer.history) ? offer.history : []
    const last = history[history.length - 1]
    actions.override = last?.note === FALLBACK_NOTE
  }

  return actions
}
