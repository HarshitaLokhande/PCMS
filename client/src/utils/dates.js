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

const IST_OFFSET_MS = 330 * 60 * 1000
// Text without Z or an offset would be read in the browser's time zone, so it is refused.
const ZONED_ISO = /(Z|[+-]\d{2}:?\d{2})$/i
const IST_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

const pad = (number) => String(number).padStart(2, '0')

// Milliseconds of a Date or of ISO text with Z or an explicit offset; NaN for anything else.
export function zonedIsoToMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'string' && ZONED_ISO.test(value.trim())) return Date.parse(value.trim())
  return Number.NaN
}

// Stored UTC time to datetime-local text in IST ('2026-11-20T17:00'), by arithmetic only (D98).
export function toIstInputValue(isoUtc) {
  const ms = zonedIsoToMs(isoUtc)
  if (Number.isNaN(ms)) return ''

  const ist = new Date(ms + IST_OFFSET_MS)
  const date = `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}`
  return `${date}T${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}`
}

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

const isLeapYear = (year) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

function daysInMonth(year, month) {
  return month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1]
}

// datetime-local text (IST wall clock) to ISO text with an explicit +05:30 offset, or '' (D98).
export function istInputToIso(text) {
  const match = typeof text === 'string' ? IST_INPUT.exec(text.trim()) : null
  if (!match) return ''
  const [, year, month, day, hour, minute, second = '00'] = match
  const valid =
    Number(month) >= 1 &&
    Number(month) <= 12 &&
    Number(day) >= 1 &&
    Number(day) <= daysInMonth(Number(year), Number(month)) &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59
  return valid ? `${year}-${month}-${day}T${hour}:${minute}:${second}+05:30` : ''
}
