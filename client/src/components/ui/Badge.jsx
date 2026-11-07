const tones = {
  green: 'bg-green-50 text-green-800 ring-green-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/30',
  red: 'bg-red-50 text-red-800 ring-red-600/20',
  grey: 'bg-gray-100 text-gray-700 ring-gray-500/20',
  blue: 'bg-blue-50 text-blue-800 ring-blue-600/20',
}

export default function Badge({ tone = 'grey', children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium whitespace-nowrap ring-1 ring-inset ${tones[tone] ?? tones.grey}`}
    >
      {children}
    </span>
  )
}
