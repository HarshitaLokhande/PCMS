const tones = {
  green: 'bg-green-50 text-green-800 ring-green-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/30',
  red: 'bg-red-50 text-red-800 ring-red-600/20',
  grey: 'bg-gray-100 text-gray-700 ring-gray-500/20',
  blue: 'bg-blue-50 text-blue-800 ring-blue-600/20',
}

// wrap lets long user text (such as a skill) break onto several lines instead of overflowing.
export default function Badge({ tone = 'grey', wrap = false, children }) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${wrap ? 'wrap-anywhere' : 'whitespace-nowrap'} ${tones[tone] ?? tones.grey}`}
    >
      {children}
    </span>
  )
}
