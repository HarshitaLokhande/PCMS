const IST_OFFSET = '+05:30';

// YYYY-MM-DD, optionally followed by Thh:mm[:ss[.sss]] and an optional Z or +hh:mm / -hh:mm offset.
const ISO_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

// Deadlines are typed in IST, so a value without an offset is read as IST (DRV-12).
function parseDateToUtc(value) {
  if (typeof value !== 'string') {
    throw new TypeError('Date must be an ISO 8601 string');
  }
  const match = ISO_PATTERN.exec(value.trim());
  if (!match) {
    throw new RangeError(`Invalid ISO 8601 date: "${value}"`);
  }

  const [, y, mo, d, h = '00', mi = '00', s = '00', ms = '0', offset] = match;
  const [year, month, day, hour, minute, second] = [y, mo, d, h, mi, s].map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59 || second > 59) {
    throw new RangeError(`Invalid ISO 8601 date: "${value}"`);
  }
  if (offset && offset !== 'Z') {
    const [offsetHours, offsetMinutes] = offset.slice(1).split(':').map(Number);
    if (offsetHours > 14 || offsetMinutes > 59) {
      throw new RangeError(`Invalid timezone offset in "${value}"`);
    }
  }

  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}.${ms.padEnd(3, '0')}${offset || IST_OFFSET}`);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid ISO 8601 date: "${value}"`);
  }
  return date;
}

// Deadlines need a time of day, so a date-only value is rejected (D80).
function parseDateTimeToUtc(value) {
  if (typeof value === 'string') {
    const match = ISO_PATTERN.exec(value.trim());
    if (match && match[4] === undefined) {
      throw new RangeError(`A date and time is required, got "${value}"`);
    }
  }
  return parseDateToUtc(value);
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// Range boundary for filters (D235). A date-only value means the start of that IST day for
// "start" and the last millisecond of that IST day for "end"; any other value is read as in
// parseDateToUtc (no offset means IST, an offset is respected). IST has no daylight saving, so a day is 24 hours.
function parseRangeBoundaryToUtc(value, edge) {
  const date = parseDateToUtc(value);
  if (edge === 'end' && DATE_ONLY_PATTERN.test(String(value).trim())) {
    return new Date(date.getTime() + DAY_MS - 1);
  }
  return date;
}

module.exports = { parseDateToUtc, parseDateTimeToUtc, parseRangeBoundaryToUtc };
