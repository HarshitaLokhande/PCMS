export default function PageHeader({
  title,
  subtitle,
  actions,
  centered = false,
  strip = false,
  underline = true,
}) {
  const layout = centered
    ? 'flex-col items-center text-center'
    : 'flex-col md:flex-row md:items-center md:justify-between'

  const header = (
    <header
      className={`mb-6 flex gap-3 ${layout} ${strip ? 'rounded-lg bg-primary-300 px-4 py-4 md:px-6 md:py-5' : ''}`}
    >
      <div className={`min-w-0 ${centered ? 'flex flex-col items-center' : ''}`}>
        <h1 className="text-2xl font-semibold break-words text-ink">{title}</h1>
        {underline && <span className="mt-2 block h-[3px] w-12 bg-accent-400" aria-hidden="true" />}
        {subtitle && (
          <p className={`mt-1 text-base break-words ${strip ? 'text-ink' : 'text-muted'}`}>{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0">{actions}</div>}
    </header>
  )

  return header
}
