// Removes, at every depth, each key whose name contains pass, token, secret or hash (D235).
// Pure: the input is never changed; a new structure is returned. Dates, ObjectIds and other
// class instances are kept as they are; only plain objects and arrays are walked.
const SENSITIVE_KEY = /pass|token|secret|hash/i;

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

function scrubAudit(value) {
  if (Array.isArray(value)) return value.map(scrubAudit);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !SENSITIVE_KEY.test(key))
      .map(([key, nested]) => [key, scrubAudit(nested)])
  );
}

module.exports = { scrubAudit, SENSITIVE_KEY };
