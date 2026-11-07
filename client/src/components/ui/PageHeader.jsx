export default function PageHeader({ title, subtitle, actions, centered = false }) {
  const layout = centered
    ? 'flex-col items-center text-center'
    : 'flex-col md:flex-row md:items-center md:justify-between'

  return (
    <header className={`mb-6 flex gap-3 ${layout}`}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold break-words text-gray-900">{title}</h1>
        {subtitle && <p className="mt-1 text-base break-words text-gray-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0">{actions}</div>}
    </header>
  )
}
