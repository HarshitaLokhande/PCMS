// Every date is shown in IST, never in the browser's own time zone (D65).
const TIME_ZONE = 'Asia/Kolkata'
const EMPTY = '-'

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: TIME_ZONE,
})

const dateTimeFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: TIME_ZONE,
})

function toDate(value) {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

// '12 Nov 2026'
export function formatDate(value) {
  const date = toDate(value)
  return date ? dateFormat.format(date) : EMPTY
}

// '12 Nov 2026, 4:30 pm IST'
export function formatDateTime(value) {
  const date = toDate(value)
  return date ? `${dateTimeFormat.format(date)} IST` : EMPTY
}
