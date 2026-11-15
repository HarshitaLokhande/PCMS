// Pure IST formatting by arithmetic (UTC + 5h30m). No Intl, so tests stay deterministic.
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

const pad2 = (n) => String(n).padStart(2, '0');

function formatIst(date) {
  const ms = date instanceof Date ? date.getTime() : new Date(date).getTime();
  if (Number.isNaN(ms)) throw new TypeError('formatIst expects a Date or date value');
  const ist = new Date(ms + IST_OFFSET_MS);
  const day = pad2(ist.getUTCDate());
  const month = pad2(ist.getUTCMonth() + 1);
  const year = ist.getUTCFullYear();
  const hour = pad2(ist.getUTCHours());
  const minute = pad2(ist.getUTCMinutes());
  return `${day}/${month}/${year}, ${hour}:${minute} IST`;
}

module.exports = { IST_OFFSET_MS, formatIst };
