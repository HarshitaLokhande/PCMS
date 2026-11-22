// Plain-text cleaning for interview experiences (D250, Day 10 input sanitization).

// Tab is kept so runs of spaces and tabs can collapse to one space afterwards.
const CONTROL_EXCEPT_TAB = /[\u0000-\u0008\u000A-\u001F\u007F]/g;
const CONTROL_EXCEPT_BREAKS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
// "<" followed by a letter, "/" or "!". A space after "<" (as in "a < b") is not markup, so
// that text stays allowed while tags like "<vector>", "</x>" and "<!doctype" are refused.
const MARKUP_PATTERN = /<[A-Za-z\/!]/;

function cleanLine(text) {
  return String(text ?? '')
    .replace(CONTROL_EXCEPT_TAB, '')
    .trim()
    .replace(/[ \t]+/g, ' ');
}

function cleanText(text) {
  return String(text ?? '')
    .replace(CONTROL_EXCEPT_BREAKS, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n');
}

function looksLikeMarkup(text) {
  return MARKUP_PATTERN.test(String(text ?? ''));
}

module.exports = { cleanLine, cleanText, looksLikeMarkup };
