function nameWords(name) {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

export function firstName(name) {
  return nameWords(name)[0] ?? ''
}

/** First letter of the first and last word; one letter if only one word. */
export function userInitials(name) {
  const words = nameWords(name)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].charAt(0).toUpperCase()
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase()
}
