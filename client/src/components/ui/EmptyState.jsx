export default function EmptyState({ title = 'Nothing here yet', message, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <p className="text-base font-medium break-words text-gray-900">{title}</p>
      {message && <p className="max-w-prose text-sm break-words text-gray-600">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
