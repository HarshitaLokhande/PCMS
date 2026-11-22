// Venue/link cleaning for training sessions (D52, D258).
const { cleanLine, looksLikeMarkup } = require('./plainText');
const { badRequest } = require('./AppError');

const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:/i;
const HTTP_SCHEME = /^https?:\/\//i;
const PLAIN_TEXT_ONLY = 'Use plain text only';
const BAD_SCHEME = 'Venue links must start with http:// or https://';
const LENGTH_MESSAGE = 'Venue must be between 1 and 200 characters';

function validateVenue(text) {
  const cleaned = cleanLine(text);
  if (looksLikeMarkup(cleaned)) {
    throw badRequest(PLAIN_TEXT_ONLY, [{ path: 'venue', message: PLAIN_TEXT_ONLY }]);
  }
  if (cleaned.length < 1 || cleaned.length > 200) {
    throw badRequest(LENGTH_MESSAGE, [{ path: 'venue', message: LENGTH_MESSAGE }]);
  }
  if (SCHEME_PATTERN.test(cleaned) && !HTTP_SCHEME.test(cleaned)) {
    throw badRequest(BAD_SCHEME, [{ path: 'venue', message: BAD_SCHEME }]);
  }
  return cleaned;
}

module.exports = { validateVenue };
