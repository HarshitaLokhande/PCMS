// Client mirror of the Day 6 debarment button rules (D182). Buttons only hide actions; the server stays the authority.

const NONE = Object.freeze({ confirm: false, waive: false })

const REASON_WORDS = Object.freeze({
  withdrawal: 'Withdrew after the process started',
  no_show: 'Did not attend a round',
  misrepresentation: 'Misrepresentation',
  other: 'Other',
})

// D182: which of confirm and waive the staff may see for this debarment.
export function debarmentActions(debarment) {
  if (!debarment) return { ...NONE }

  const status = debarment.status
  if (status === 'Proposed') return { confirm: true, waive: true }
  if (status === 'Confirmed') return { confirm: false, waive: true }
  return { ...NONE }
}

// Turns the server reason code into words for the staff and student screens.
export function debarmentReasonWords(reason) {
  return REASON_WORDS[reason] ?? (reason ? String(reason) : '-')
}
