import { useCallback, useRef, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listMyInterviews } from '../api/interviews.js'
import LiveStatusNote from '../components/LiveStatusNote.jsx'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
} from '../components/ui'
import { useSocketEvent } from '../hooks/useSocketEvent.js'
import { useVisiblePolling } from '../hooks/useVisiblePolling.js'
import { formatDateTime } from '../utils/dates.js'
import { QUEUE_STATUS_WORDS } from '../utils/queueRights.js'
import {
  interviewModeLabel,
  interviewModeTone,
  queueStatusTone,
} from '../utils/statusTones.js'

const TITLE = 'Interview status'
const EMPTY_MESSAGE = 'Your interviews appear here when the placement cell adds you to a queue'

function companyRole(item) {
  const company = item.drive?.companyName || 'Company'
  const role = item.drive?.roleTitle
  return role ? `${company} · ${role}` : company
}

function positionText(item) {
  if (item.status === 'Completed' || item.status === 'Absent') return null
  if (item.queuePosition == null) return null
  return `Your position in the queue: ${item.queuePosition}`
}

function InterviewCard({ item }) {
  const statusWords = QUEUE_STATUS_WORDS[item.status] || item.status
  const position = positionText(item)
  const location = item.round?.location

  return (
    <Card>
      <p className="font-medium break-words text-gray-900">{companyRole(item)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone={queueStatusTone(item.status)} wrap>
          {statusWords}
        </Badge>
        {item.round?.mode && (
          <Badge tone={interviewModeTone(item.round.mode)}>{interviewModeLabel(item.round.mode)}</Badge>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-3 text-sm">
        <div className="min-w-0">
          <dt className="text-gray-600">Round</dt>
          <dd className="mt-0.5 text-base break-words text-gray-900">{item.round?.name || '-'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Date and time</dt>
          <dd className="mt-0.5 text-base text-gray-900">{formatDateTime(item.round?.dateTime)}</dd>
        </div>
        {location != null && location !== '' && (
          <div className="min-w-0">
            <dt className="text-gray-600">Location</dt>
            <dd className="mt-0.5 text-base break-words text-gray-900">{location}</dd>
          </div>
        )}
        <div className="min-w-0">
          <dt className="text-gray-600">Panel</dt>
          <dd className="mt-0.5 text-base break-words text-gray-900">
            {item.panel?.name || '-'}
            {item.panel?.room ? ` · Room ${item.panel.room}` : ''}
          </dd>
        </div>
        {position && (
          <div className="min-w-0">
            <dt className="text-gray-600">Queue</dt>
            <dd className="mt-0.5 text-base text-gray-900">{position}</dd>
          </div>
        )}
      </dl>
    </Card>
  )
}

// D214: student's own interview status with the same visible refetch as the queue board.
export default function InterviewStatusPage() {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [bgError, setBgError] = useState('')
  const itemsRef = useRef(null)

  const load = useCallback(async (signal) => {
    try {
      const next = await listMyInterviews({ signal })
      if (signal.aborted) return
      itemsRef.current = next
      setItems(next)
      setError('')
      setBgError('')
    } catch (err) {
      if (signal.aborted || err?.name === 'AbortError') return
      const message = errorMessage(err)
      if (itemsRef.current != null) {
        setBgError(message)
      } else {
        setError(message)
        setItems(null)
      }
    }
  }, [])

  // D225: always 15s even while connected; position depends on other entries.
  const { refresh, refreshSoon, lastLoadedAt } = useVisiblePolling(load, [], {
    intervalMs: 15000,
  })

  useSocketEvent('queue:updated', () => {
    refreshSoon()
  })

  useSocketEvent('panel:updated', () => {
    refreshSoon()
  })

  useSocketEvent('connect', () => {
    refreshSoon()
  })

  const loading = items === null && !error

  let body
  if (loading) {
    body = <LoadingState text="Loading interviews..." />
  } else if (error) {
    body = (
      <Alert tone="error" title="Could not load interviews">
        <p>{error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={refresh}>
          Retry
        </Button>
      </Alert>
    )
  } else if (!items || items.length === 0) {
    body = <EmptyState title="Nothing here yet" message={EMPTY_MESSAGE} />
  } else {
    body = (
      <ul aria-label="Your interviews" className="flex flex-col gap-4">
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <InterviewCard item={item} />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle={lastLoadedAt ? `Updated ${formatDateTime(lastLoadedAt)}` : undefined}
        actions={
          <Button variant="secondary" onClick={refresh} className="w-full md:w-auto">
            Refresh
          </Button>
        }
      />
      <LiveStatusNote />
      {bgError && (
        <Alert tone="warning" className="mb-4">
          Could not refresh. Showing the last loaded list. {bgError}
        </Alert>
      )}
      {body}
    </>
  )
}
