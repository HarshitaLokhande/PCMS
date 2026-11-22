import { useEffect, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { listModeration, moderateExperience } from '../../api/experiences.js'
import { formatDate } from '../../utils/dates.js'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Pagination,
  Select,
  Table,
} from '../ui'
import AnonymizeExperienceDialog from './AnonymizeExperienceDialog.jsx'
import { RoundsList, TipsText, TopicsBadges, YearBadge } from './ExperienceContent.jsx'
import ExperienceStatusBadge from './ExperienceStatusBadge.jsx'
import RejectExperienceDialog from './RejectExperienceDialog.jsx'

const PAGE_SIZE = 20
const EMPTY_MESSAGE = 'Nothing here yet'
const RELOAD_STATUSES = [403, 409]

const STATUS_OPTIONS = [
  { value: 'Pending', label: 'Pending' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
]

function canApprove(status) {
  return status === 'Pending' || status === 'Rejected'
}

function canReject(status) {
  return status === 'Pending' || status === 'Approved'
}

function ActionButtons({ entry, onApprove, onReject, onAnonymize, stacked = false, busyId }) {
  const busy = busyId === entry.id
  const layout = stacked
    ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
    : 'flex w-32 flex-col gap-2'
  const width = stacked ? 'w-full sm:w-auto' : 'w-full'

  return (
    <div className={layout}>
      {canApprove(entry.moderationStatus) && (
        <Button
          size="sm"
          variant="primary"
          onClick={() => onApprove(entry)}
          disabled={busy}
          loading={busy}
          className={width}
        >
          Approve
        </Button>
      )}
      {canReject(entry.moderationStatus) && (
        <Button
          size="sm"
          variant="danger"
          onClick={() => onReject(entry)}
          disabled={busy}
          className={width}
        >
          Reject
        </Button>
      )}
      {entry.anonymous === false && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onAnonymize(entry)}
          disabled={busy}
          className={width}
        >
          Make anonymous
        </Button>
      )}
    </div>
  )
}

function ModerationCard({ entry, onApprove, onReject, onAnonymize, busyId }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words text-gray-900">{entry.company}</p>
          <p className="text-sm break-words text-gray-700">{entry.role}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <YearBadge year={entry.year} />
          <ExperienceStatusBadge status={entry.moderationStatus} />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div className="min-w-0">
          <dt className="text-gray-600">Rounds</dt>
          <dd>
            <RoundsList rounds={entry.rounds} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Topics</dt>
          <dd>
            <TopicsBadges topics={entry.topics} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Tips</dt>
          <dd>
            <TipsText tips={entry.tips} clipped />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Author</dt>
          <dd className="break-words text-gray-900">{entry.authorName || '-'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Anonymous</dt>
          <dd className="text-gray-900">{entry.anonymous ? 'yes' : 'no'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Submitted</dt>
          <dd className="text-gray-900">{formatDate(entry.createdAt)}</dd>
        </div>
        {entry.moderatedByName && (
          <div className="min-w-0">
            <dt className="text-gray-600">Reviewed by</dt>
            <dd className="break-words text-gray-900">{entry.moderatedByName}</dd>
          </div>
        )}
      </dl>
      <div className="mt-4">
        <ActionButtons
          entry={entry}
          onApprove={onApprove}
          onReject={onReject}
          onAnonymize={onAnonymize}
          stacked
          busyId={busyId}
        />
      </div>
    </Card>
  )
}

// Moderation list for admin, po and training (EXP-2 / D251, D109, D262).
export default function ExperiencesModeration() {
  const [status, setStatus] = useState('Pending')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [rejecting, setRejecting] = useState(null)
  const [anonymizing, setAnonymizing] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const filterKey = status
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listModeration({ status, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, meta, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [status, page, requestKey])

  const loading = result.key !== requestKey

  function setPage(next) {
    setPageState({ filterKey, page: next })
  }

  function reloadList() {
    setReloadKey((key) => key + 1)
  }

  function handleDone(message) {
    setRejecting(null)
    setAnonymizing(null)
    setActionError('')
    setNotice(message)
    reloadList()
  }

  function handleErrorReload(message) {
    setRejecting(null)
    setAnonymizing(null)
    setNotice('')
    setActionError(message)
    reloadList()
  }

  async function handleApprove(entry) {
    if (busyId) return
    setBusyId(entry.id)
    setNotice('')
    setActionError('')
    try {
      await moderateExperience(entry.id, { action: 'approve' })
      setNotice('Experience approved.')
      reloadList()
    } catch (error) {
      setActionError(errorMessage(error))
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        reloadList()
      }
    } finally {
      setBusyId(null)
    }
  }

  const columns = [
    {
      key: 'entry',
      header: 'Experience',
      render: (entry) => (
        <div className="w-52 whitespace-normal lg:w-64">
          <p className="font-medium break-words text-gray-900">{entry.company}</p>
          <p className="text-sm break-words text-gray-700">{entry.role}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <YearBadge year={entry.year} />
            <ExperienceStatusBadge status={entry.moderationStatus} />
          </div>
        </div>
      ),
    },
    {
      key: 'content',
      header: 'Details',
      render: (entry) => (
        <div className="w-64 whitespace-normal lg:w-80">
          <p className="text-sm font-medium text-gray-800">Rounds</p>
          <RoundsList rounds={entry.rounds} />
          <p className="mt-2 text-sm font-medium text-gray-800">Topics</p>
          <TopicsBadges topics={entry.topics} />
          <p className="mt-2 text-sm font-medium text-gray-800">Tips</p>
          <TipsText tips={entry.tips} clipped />
        </div>
      ),
    },
    {
      key: 'author',
      header: 'Author',
      render: (entry) => (
        <div className="w-40 whitespace-normal lg:w-48">
          <p className="break-words text-gray-900">{entry.authorName || '-'}</p>
          <p className="mt-1 text-sm text-gray-700">Anonymous: {entry.anonymous ? 'yes' : 'no'}</p>
          <p className="mt-1 text-sm text-gray-700">Submitted {formatDate(entry.createdAt)}</p>
          {entry.moderatedByName && (
            <p className="mt-1 text-sm break-words text-gray-700">
              Reviewed by {entry.moderatedByName}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (entry) => (
        <ActionButtons
          entry={entry}
          onApprove={handleApprove}
          onReject={setRejecting}
          onAnonymize={setAnonymizing}
          busyId={busyId}
        />
      ),
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading moderation queue..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load experiences">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={reloadList}>
          Retry
        </Button>
      </Alert>
    )
  } else if (result.items.length === 0) {
    body = (
      <Card>
        <EmptyState title={EMPTY_MESSAGE} />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Experiences for moderation" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((entry) => (
            <li key={entry.id} className="min-w-0">
              <ModerationCard
                entry={entry}
                onApprove={handleApprove}
                onReject={setRejecting}
                onAnonymize={setAnonymizing}
                busyId={busyId}
              />
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Experiences for moderation" columns={columns} rows={result.items} rowKey="id" />
        </div>
        {result.meta && (
          <Pagination
            label="Moderation pages"
            page={result.meta.page}
            limit={result.meta.limit}
            total={result.meta.total}
            onPageChange={setPage}
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="w-full sm:w-56">
        <Select
          label="Status"
          options={STATUS_OPTIONS}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        />
      </div>
      {notice && (
        <Alert tone="success">
          {notice}
        </Alert>
      )}
      {actionError && (
        <Alert tone="error" title="Action failed">
          <p>{actionError}</p>
        </Alert>
      )}
      {body}
      {rejecting && (
        <RejectExperienceDialog
          key={`reject-${rejecting.id}`}
          entry={rejecting}
          onClose={() => setRejecting(null)}
          onDone={handleDone}
          onErrorReload={handleErrorReload}
        />
      )}
      {anonymizing && (
        <AnonymizeExperienceDialog
          key={`anon-${anonymizing.id}`}
          entry={anonymizing}
          onClose={() => setAnonymizing(null)}
          onDone={handleDone}
          onErrorReload={handleErrorReload}
        />
      )}
    </div>
  )
}
