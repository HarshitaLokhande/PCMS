// Maps statusTones.js tone names to design-token colours. Labels stay unchanged.
const tones = {
  green: 'bg-success-tint text-success ring-success/25',
  amber: 'bg-warning-tint text-warning ring-warning/30',
  red: 'bg-danger-tint text-danger ring-danger/25',
  grey: 'bg-primary-100 text-primary-700 ring-primary-500/20',
  blue: 'bg-primary-50 text-primary-800 ring-primary-600/20',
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
