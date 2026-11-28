export default function Card({
  title,
  actions,
  className = '',
  children,
  icon = null,
  titleUnderline = false,
  interactive = false,
  style,
}) {
  const interactiveClasses = interactive
    ? 'card-interactive transition-colors hover:bg-primary-50'
    : ''

  return (
    <section
      style={style}
      className={`min-w-0 rounded-lg border border-sand-border bg-surface p-4 shadow-card md:p-6 ${interactiveClasses} ${className}`}
    >
      {icon && (
        <div
          className="mb-3 inline-flex size-10 items-center justify-center rounded-md bg-primary-100 text-accent-400"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && (
            <div className="min-w-0">
              <h2 className="text-lg font-semibold break-words text-ink">{title}</h2>
              {titleUnderline && (
                <span className="mt-1.5 block h-[3px] w-8 bg-accent-400" aria-hidden="true" />
              )}
            </div>
          )}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
