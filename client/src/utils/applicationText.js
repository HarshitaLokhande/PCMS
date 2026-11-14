// Plain text for staff lists of applications (D133).

const hasValue = (value) => value !== null && value !== undefined && String(value).trim() !== ''

export const orDash = (value) => (hasValue(value) ? value : '-')

export const percent = (value) => (hasValue(value) ? `${value}%` : '-')

export function companyAndRole(application) {
  const company = application?.drive?.companyName || 'Company'
  const role = application?.drive?.roleTitle
  return role ? `${company}, ${role}` : company
}

// The server stores reasons as plain messages; an object with a message is accepted too.
export function reasonTexts(application) {
  const reasons = application?.eligibilityResult?.reasons
  if (!Array.isArray(reasons)) return []
  return reasons.map((reason) => (typeof reason === 'string' ? reason : reason?.message)).filter(Boolean)
}
