// Client mirror of server/src/utils/plainText.js for form checks (D250, D252). Server stays the authority.

/* eslint-disable no-control-regex -- intentional strip of control characters, same as server plainText.js */
const CONTROL_EXCEPT_TAB = /[\u0000-\u0008\u000A-\u001F\u007F]/g
const CONTROL_EXCEPT_BREAKS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g
/* eslint-enable no-control-regex */
const MARKUP_PATTERN = /<[A-Za-z/!]/

export const PLAIN_TEXT_ONLY = 'Use plain text only'

export function cleanLine(text) {
  return String(text ?? '')
    .replace(CONTROL_EXCEPT_TAB, '')
    .trim()
    .replace(/[ \t]+/g, ' ')
}

export function cleanText(text) {
  return String(text ?? '')
    .replace(CONTROL_EXCEPT_BREAKS, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .replace(/\n{3,}/g, '\n\n')
}

export function looksLikeMarkup(text) {
  return MARKUP_PATTERN.test(String(text ?? ''))
}
