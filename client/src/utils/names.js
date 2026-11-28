const TITLE_WORD = /^(dr|prof|mr|mrs|ms|shri|smt)\.?$/i

function nameWords(name) {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

/** Drop leading titles; if nothing remains, keep the original words (D308). */
function wordsForDisplay(name) {
  const words = nameWords(name)
  let index = 0
  while (index < words.length && TITLE_WORD.test(words[index])) index += 1
  const withoutTitles = words.slice(index)
  return withoutTitles.length > 0 ? withoutTitles : words
}

export function firstName(name) {
  return wordsForDisplay(name)[0] ?? ''
}

/** First letter of the first and last word; one letter if only one word. */
export function userInitials(name) {
  const words = wordsForDisplay(name)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].charAt(0).toUpperCase()
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase()
}
