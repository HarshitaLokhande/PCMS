const tones = {
  error: 'border-red-600 bg-red-50 text-red-800',
  warning: 'border-amber-500 bg-amber-50 text-amber-900',
  info: 'border-blue-600 bg-blue-50 text-blue-800',
  success: 'border-green-600 bg-green-50 text-green-800',
}

export default function Alert({ tone = 'info', title, children, className = '' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-md border-l-4 p-4 text-sm break-words ${tones[tone] ?? tones.info} ${className}`}
    >
      {title && <p className="mb-1 font-semibold">{title}</p>}
      {children && <div>{children}</div>}
    </div>
  )
}
