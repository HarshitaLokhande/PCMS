export default function EmptyState({ title = 'Nothing here yet', message, action }) {
  return (
    <div className="flex flex-col items-start justify-center gap-1 px-1 py-2">
      <p className="type-caption break-words text-muted">{title}</p>
      {message && <p className="type-caption max-w-prose break-words text-muted">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
