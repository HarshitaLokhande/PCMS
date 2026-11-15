import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listDebarments } from '../api/debarments.js'
import DebarmentDecisionDialog from '../components/debarments/DebarmentDecisionDialog.jsx'
import DebarmentStatusBadge from '../components/debarments/DebarmentStatusBadge.jsx'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  Table,
} from '../components/ui'
import { formatDateTime } from '../utils/dates.js'
import { debarmentActions, debarmentReasonWords } from '../utils/debarmentRights.js'

const TITLE = 'Debarments'
const PAGE_SIZE = 20
const EMPTY_MESSAGE = 'Nothing here yet'

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Proposed', label: 'Proposed' },
  { value: 'Confirmed', label: 'Confirmed' },
  { value: 'Waived', label: 'Waived' },
  { value: 'Expired', label: 'Expired' },
]

const orDash = (value) => (value === null || value === undefined || value === '' ? '-' : value)

function studentLabel(debarment) {
  return debarment.student?.name || debarment.student?.enrollmentNo || 'student'
}

function driveCompany(debarment) {
  return debarment.drive?.companyName || '-'
}

function driveRole(debarment) {
  return debarment.drive?.roleTitle || '-'
}

function drivesRemainingText(value) {
  if (value === null || value === undefined) return '-'
  return String(value)
}

function DecisionButtons({ debarment, onDecide, stacked = false }) {
  const actions = debarmentActions(debarment)
  const available = [
    actions.confirm && { key: 'confirm', label: 'Confirm', variant: 'primary' },
    actions.waive && { key: 'waive', label: 'Waive', variant: 'warning' },
  ].filter(Boolean)

  if (available.length === 0) return <span className="text-sm text-gray-500">-</span>

  const layout = stacked
    ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
    : 'flex w-28 flex-col gap-2'

  return (
    <div className={layout}>
      {available.map((item) => (
        <Button
          key={item.key}
          size="sm"
          variant={item.variant}
          onClick={() => onDecide(debarment, item.key)}
          aria-label={`${item.label} debarment for ${studentLabel(debarment)}`}
          className={stacked ? 'w-full sm:w-auto' : 'w-full'}
        >
          {item.label}
        </Button>
      ))}
    </div>
  )
}

function DebarmentCard({ debarment, onDecide }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words text-gray-900">{orDash(debarment.student?.name)}</p>
          <p className="text-sm text-gray-700">
            Enrollment no. {orDash(debarment.student?.enrollmentNo)}
          </p>
        </div>
        <DebarmentStatusBadge status={debarment.status} />
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div className="min-w-0">
          <dt className="text-gray-600">Company</dt>
          <dd className="break-words text-gray-900">{driveCompany(debarment)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Role</dt>
          <dd className="break-words text-gray-900">{driveRole(debarment)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Reason</dt>
          <dd className="break-words text-gray-900">{debarmentReasonWords(debarment.reason)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Drives remaining</dt>
          <dd className="text-gray-900">{drivesRemainingText(debarment.drivesRemaining)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Proposed</dt>
          <dd className="text-gray-900">{formatDateTime(debarment.proposedAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Decided</dt>
          <dd className="text-gray-900">{formatDateTime(debarment.decidedAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Decision reason</dt>
          <dd className="break-words text-gray-900">{orDash(debarment.decisionReason)}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <DecisionButtons debarment={debarment} onDecide={onDecide} stacked />
      </div>
    </Card>
  )
}

// D145, D163, D164, D182: admin and PO list and decide debarments; the server stays the authority.
export default function DebarmentsPage() {
  const [status, setStatus] = useState('Proposed')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [deciding, setDeciding] = useState(null)
  const [notice, setNotice] = useState('')

  const filterKey = status
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    const params = { page, limit: PAGE_SIZE }
    if (status) params.status = status
    listDebarments(params, { signal: controller.signal })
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

  function openDecision(debarment, decision) {
    setNotice('')
    setDeciding({ debarment, decision })
  }

  function handleDone(message) {
    setDeciding(null)
    setNotice(message)
    reloadList()
  }

  const columns = [
    {
      key: 'student',
      header: 'Student',
      render: (debarment) => (
        <div className="w-44 whitespace-normal lg:w-52">
          <p className="font-medium break-words text-gray-900">{orDash(debarment.student?.name)}</p>
          <p className="text-sm text-gray-700">
            Enrollment no. {orDash(debarment.student?.enrollmentNo)}
          </p>
        </div>
      ),
    },
    {
      key: 'drive',
      header: 'Drive',
      render: (debarment) => (
        <div className="w-40 whitespace-normal lg:w-48">
          <p className="break-words font-medium text-gray-900">{driveCompany(debarment)}</p>
          <p className="text-sm break-words text-gray-700">{driveRole(debarment)}</p>
        </div>
      ),
    },
    {
      key: 'debarment',
      header: 'Debarment',
      render: (debarment) => (
        <div className="flex w-52 flex-col gap-2 whitespace-normal lg:w-60">
          <p className="break-words text-gray-900">{debarmentReasonWords(debarment.reason)}</p>
          <DebarmentStatusBadge status={debarment.status} />
          <p className="text-sm text-gray-700">
            Drives remaining: {drivesRemainingText(debarment.drivesRemaining)}
          </p>
          <p className="text-sm text-gray-700">Proposed {formatDateTime(debarment.proposedAt)}</p>
        </div>
      ),
    },
    {
      key: 'decision',
      header: 'Decision',
      render: (debarment) => (
        <div className="w-48 whitespace-normal lg:w-56">
          <p className="text-sm text-gray-700">Decided {formatDateTime(debarment.decidedAt)}</p>
          <p className="mt-1 break-words text-gray-900">{orDash(debarment.decisionReason)}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (debarment) => <DecisionButtons debarment={debarment} onDecide={openDecision} />,
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading debarments..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load debarments">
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
        <ul aria-label="Debarments" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((debarment) => (
            <li key={debarment.id} className="min-w-0">
              <DebarmentCard debarment={debarment} onDecide={openDecision} />
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Debarments" columns={columns} rows={result.items} rowKey="id" />
        </div>
        {result.meta && (
          <Pagination
            label="Debarments pages"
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
    <>
      <PageHeader
        title={TITLE}
        subtitle="Proposed and decided debarments in your scope. Confirm or waive with a reason."
        actions={
          <div className="w-full sm:w-56">
            <Select
              label="Status"
              options={STATUS_OPTIONS}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            />
          </div>
        }
      />
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {body}

      {deciding && (
        <DebarmentDecisionDialog
          key={`${deciding.debarment.id}-${deciding.decision}`}
          debarment={deciding.debarment}
          decision={deciding.decision}
          onClose={() => setDeciding(null)}
          onDone={handleDone}
          onReload={reloadList}
        />
      )}
    </>
  )
}
