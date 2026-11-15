import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listDrives } from '../api/drives.js'
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  Pagination,
  Table,
} from '../components/ui'
import { formatDateTime, zonedIsoToMs } from '../utils/dates.js'
import {
  driveStatusLabel,
  driveStatusTone,
  registrationStateLabel,
  registrationStateTone,
} from '../utils/statusTones.js'

const TITLE = 'Results and offers'
const SUBTITLE = "Shortlists, results and offers are recorded on each drive's page."
const PAGE_SIZE = 20
const FETCH_LIMIT = 100
const EMPTY_MESSAGE = 'Nothing here yet'

// The list route accepts only one status, so each result status is requested separately and merged here.
const RESULT_STATUSES = ['Closed', 'InProgress', 'Completed']

const companyName = (drive) => drive.company?.name || 'Company'

function driveSortKey(drive) {
  const driveDate = zonedIsoToMs(drive.dates?.driveDate)
  if (!Number.isNaN(driveDate)) return driveDate
  const closesAt = zonedIsoToMs(drive.dates?.registrationClosesAt)
  return Number.isNaN(closesAt) ? 0 : closesAt
}

function OpenResultsLink({ drive, className = '' }) {
  return (
    <ButtonLink
      to={`/drives/${encodeURIComponent(drive.id)}`}
      variant="secondary"
      className={className}
      aria-label={`Open results and offers for ${companyName(drive)}`}
    >
      Open results and offers
    </ButtonLink>
  )
}

function DriveResultCard({ drive }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words text-gray-900">{companyName(drive)}</p>
          <p className="text-base break-words text-gray-700">{drive.roleTitle || '-'}</p>
        </div>
        <Badge tone={driveStatusTone(drive.status)}>{driveStatusLabel(drive.status)}</Badge>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-gray-600">Registration</dt>
          <dd className="mt-0.5">
            <Badge tone={registrationStateTone(drive.registrationState)}>
              {registrationStateLabel(drive.registrationState)}
            </Badge>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Drive date</dt>
          <dd className="mt-0.5 break-words text-gray-900">{formatDateTime(drive.dates?.driveDate)}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <OpenResultsLink drive={drive} className="w-full sm:w-auto" />
      </div>
    </Card>
  )
}

async function loadResultDrives(signal) {
  const pages = await Promise.all(
    RESULT_STATUSES.map((status) =>
      listDrives({ status, page: 1, limit: FETCH_LIMIT }, { signal })
    )
  )
  const byId = new Map()
  for (const page of pages) {
    for (const drive of page.items ?? []) {
      byId.set(drive.id, drive)
    }
  }
  return [...byId.values()].sort((a, b) => driveSortKey(b) - driveSortKey(a))
}

// D45, D87, D103, D106, D174, D178: staff list of Closed, InProgress and Completed drives; open the drive page for results.
export default function ResultsPage() {
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, allItems: [], error: '' })

  const requestKey = String(reloadKey)

  useEffect(() => {
    const controller = new AbortController()
    loadResultDrives(controller.signal)
      .then((allItems) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, allItems, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, allItems: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [requestKey])

  const loading = result.key !== requestKey
  const total = result.allItems.length
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE) || 1)
  const safePage = Math.min(page, pageCount)
  const start = (safePage - 1) * PAGE_SIZE
  const items = result.allItems.slice(start, start + PAGE_SIZE)

  function retry() {
    setReloadKey((key) => key + 1)
  }

  function changePage(next) {
    setPage(next)
  }

  const columns = [
    {
      key: 'company',
      header: 'Company',
      render: (drive) => (
        <p className="w-36 font-medium break-words whitespace-normal text-gray-900">{companyName(drive)}</p>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (drive) => <p className="w-36 break-words whitespace-normal">{drive.roleTitle || '-'}</p>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (drive) => (
        <Badge tone={driveStatusTone(drive.status)}>{driveStatusLabel(drive.status)}</Badge>
      ),
    },
    {
      key: 'registration',
      header: 'Registration',
      render: (drive) => (
        <Badge tone={registrationStateTone(drive.registrationState)}>
          {registrationStateLabel(drive.registrationState)}
        </Badge>
      ),
    },
    {
      key: 'driveDate',
      header: 'Drive date',
      render: (drive) => formatDateTime(drive.dates?.driveDate),
    },
    {
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      render: (drive) => <OpenResultsLink drive={drive} />,
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading drives..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load drives">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={retry}>
          Retry
        </Button>
      </Alert>
    )
  } else if (total === 0) {
    body = (
      <Card>
        <EmptyState title={EMPTY_MESSAGE} />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Results and offers" className="grid grid-cols-1 gap-4 md:hidden">
          {items.map((drive) => (
            <li key={drive.id} className="min-w-0">
              <DriveResultCard drive={drive} />
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Results and offers" columns={columns} rows={items} rowKey="id" />
        </div>
        <Pagination
          label="Results pages"
          page={safePage}
          limit={PAGE_SIZE}
          total={total}
          onPageChange={changePage}
        />
      </div>
    )
  }

  return (
    <>
      <PageHeader title={TITLE} subtitle={SUBTITLE} />
      {body}
    </>
  )
}
