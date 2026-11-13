import { formatDateTime } from '../../utils/dates.js'
import { notificationTone } from '../../utils/statusTones.js'

const ACCENTS = {
  green: 'border-l-green-600',
  amber: 'border-l-amber-500',
}

// The message is plain text from the server and is rendered through JSX only.
export default function NotificationItem({ notification, onSelect, disabled = false }) {
  const unread = notification.read !== true
  const accent = ACCENTS[notificationTone(notification)] ?? 'border-l-transparent'

  return (
    <button
      type="button"
      onClick={() => onSelect?.(notification)}
      disabled={disabled}
      className={`flex min-h-11 w-full items-start gap-3 border-l-4 px-3 py-3 text-left hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-wait disabled:opacity-70 ${accent} ${unread ? 'bg-blue-50/40' : 'bg-white'}`}
    >
      <span
        aria-hidden="true"
        className={`mt-1.5 size-2.5 shrink-0 rounded-full ${unread ? 'bg-blue-600' : 'bg-transparent'}`}
      />
      <span className="min-w-0 flex-1">
        {unread && <span className="sr-only">Unread: </span>}
        <span
          className={`block text-base break-words whitespace-pre-line ${unread ? 'font-medium text-gray-900' : 'text-gray-700'}`}
        >
          {notification.message}
        </span>
        <span className="mt-0.5 block text-sm text-gray-600">{formatDateTime(notification.createdAt)}</span>
      </span>
    </button>
  )
}
