const tones = {
  error: 'border-danger bg-danger-tint text-danger',
  warning: 'border-warning bg-warning-tint text-warning',
  info: 'border-primary-600 bg-primary-50 text-primary-800',
  success: 'border-success bg-success-tint text-success',
}

export default function Alert({ tone = 'info', title, children, className = '' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`toast-in rounded-md border-l-4 p-4 text-sm break-words ${tones[tone] ?? tones.info} ${className}`}
    >
      {title && <p className="mb-1 font-semibold">{title}</p>}
      {children && <div>{children}</div>}
    </div>
  )
}
