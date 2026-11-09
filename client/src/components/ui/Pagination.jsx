import Button from './Button.jsx'

// onPageChange receives the new page number. Pages start at 1, like the server's page query.
export default function Pagination({ page = 1, limit = 20, total = 0, onPageChange, label = 'Pagination' }) {
  if (!total || total <= 0) return null

  const safeLimit = Math.max(1, limit)
  const totalPages = Math.max(1, Math.ceil(total / safeLimit))
  const current = Math.min(Math.max(1, page), totalPages)
  const first = (current - 1) * safeLimit + 1
  const last = Math.min(current * safeLimit, total)

  return (
    <nav
      aria-label={label}
      className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
    >
      <p className="text-sm text-gray-700" aria-live="polite">
        Showing {first} to {last} of {total}
      </p>
      <div className="flex items-center justify-between gap-3 md:justify-end">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPageChange?.(current - 1)}
          disabled={current <= 1}
        >
          Previous
        </Button>
        <span className="text-sm whitespace-nowrap text-gray-700">
          Page {current} of {totalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => onPageChange?.(current + 1)}
          disabled={current >= totalPages}
        >
          Next
        </Button>
      </div>
    </nav>
  )
}
