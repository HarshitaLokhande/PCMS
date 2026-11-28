export default function Card({ title, actions, className = '', children }) {
  return (
    <section
      className={`min-w-0 rounded-lg border border-sand-border bg-surface p-4 shadow-card md:p-6 ${className}`}
    >
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="min-w-0 text-lg font-semibold break-words text-ink">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
