import { useEffect, useMemo, useState } from 'react'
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
  Pagination,
  PageHeader,
  Select,
  Table,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { formatDateTime } from '../utils/dates.js'
import { criteriaParts, driveLevelLabel, formatPackage } from '../utils/driveText.js'
import {
  driveStatusLabel,
  driveStatusTone,
  registrationStateLabel,
  registrationStateTone,
} from '../utils/statusTones.js'

const TITLE = 'Drives'
const PAGE_SIZE = 20
const CREATOR_ROLES = ['admin', 'po']
const NO_FILTERS = {}

const NO_DRIVES_MESSAGE = 'Nothing here yet.'
const NO_MATCHES_MESSAGE = 'No drives match these filters.'
const NO_STUDENT_DRIVES_MESSAGE = 'No drives for your programme yet. Check back soon.'

const STATUS_OPTIONS = [
  { value: '', label: 'Any' },
  ...['Draft', 'Open', 'Closed', 'InProgress', 'Completed'].map((status) => ({
    value: status,
    label: driveStatusLabel(status),
  })),
]

const LEVEL_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'university', label: driveLevelLabel('university') },
  { value: 'department', label: driveLevelLabel('department') },
]

const companyName = (drive) => drive.company?.name || 'Company'

// One page of drives; any filter change goes back to page 1 and every new request cancels the previous one.
function useDriveList(filters) {
  const filterKey = JSON.stringify(filters)
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })

  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listDrives({ ...filters, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [filters, page, requestKey])

  return {
    items: result.items,
    meta: result.meta,
    error: result.error,
    loading: result.key !== requestKey,
    changePage: (next) => setPageState({ filterKey, page: next }),
    retry: () => setReloadKey((key) => key + 1),
  }
}

function LoadError({ message, onRetry }) {
  return (
    <Alert tone="error" title="Could not load drives">
      <p>{message}</p>
      <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={onRetry}>
        Retry
      </Button>
    </Alert>
  )
}

function StaffDrives({ role }) {
  const [status, setStatus] = useState('')
  const [level, setLevel] = useState('')
  const filters = useMemo(() => ({ status, level }), [status, level])
  const list = useDriveList(filters)
  const hasFilters = Boolean(status || level)

  function clearFilters() {
    setStatus('')
    setLevel('')
  }

  const columns = [
    {
      key: 'company',
      header: 'Company',
      render: (drive) => (
        <p className="w-36 font-medium break-words whitespace-normal text-ink">{companyName(drive)}</p>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (drive) => <p className="w-36 break-words whitespace-normal">{drive.roleTitle || '-'}</p>,
    },
    { key: 'level', header: 'Level', render: (drive) => <Badge>{driveLevelLabel(drive.level)}</Badge> },
    {
      key: 'status',
      header: 'Status',
      render: (drive) => (
        <div className="flex flex-wrap gap-1">
          <Badge tone={driveStatusTone(drive.status)}>{driveStatusLabel(drive.status)}</Badge>
          {drive.isDream && <Badge tone="blue">Dream</Badge>}
        </div>
      ),
    },
    {
      key: 'closes',
      header: 'Registration closes',
      render: (drive) => formatDateTime(drive.dates?.registrationClosesAt),
    },
    {
      key: 'targets',
      header: 'Targets',
      align: 'right',
      render: (drive) => drive.targets?.length ?? 0,
    },
    {
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      render: (drive) => (
        <ButtonLink
          to={`/drives/${encodeURIComponent(drive.id)}`}
          variant="secondary"
          size="sm"
          aria-label={`Open ${companyName(drive)} drive`}
        >
          Open
        </ButtonLink>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle="Drives you can see, with only the targets in your scope."
        actions={
          CREATOR_ROLES.includes(role) && (
            <ButtonLink to="/drives/new" className="w-full md:w-auto">
              New drive
            </ButtonLink>
          )
        }
      />

      <section aria-label="Filters" className="mb-4 rounded-lg border border-sand-border bg-surface p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Select
            label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={STATUS_OPTIONS}
          />
          <Select
            label="Level"
            value={level}
            onChange={(event) => setLevel(event.target.value)}
            options={LEVEL_OPTIONS}
          />
          <div className="flex items-end">
            <Button variant="secondary" onClick={clearFilters} disabled={!hasFilters} className="w-full lg:w-auto">
              Clear filters
            </Button>
          </div>
        </div>
      </section>

      {list.error && !list.loading ? (
        <LoadError message={list.error} onRetry={list.retry} />
      ) : (
        <div className="flex flex-col gap-4">
          <Table
            label="Drives"
            columns={columns}
            rows={list.items}
            rowKey="id"
            loading={list.loading}
            emptyMessage={hasFilters ? NO_MATCHES_MESSAGE : NO_DRIVES_MESSAGE}
          />
          {!list.loading && list.meta && (
            <Pagination
              label="Drives pages"
              page={list.meta.page}
              limit={list.meta.limit}
              total={list.meta.total}
              onPageChange={list.changePage}
            />
          )}
        </div>
      )}
    </>
  )
}

function StudentDriveCard({ drive }) {
  const targets = drive.targets ?? []
  return (
    <Card
      title={companyName(drive)}
      actions={
        <Badge tone={registrationStateTone(drive.registrationState)}>
          {registrationStateLabel(drive.registrationState)}
        </Badge>
      }
      className="flex h-full flex-col"
    >
      <p className="type-body -mt-2 mb-3 font-medium break-words text-ink">{drive.roleTitle || '-'}</p>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 type-caption sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-muted">Location</dt>
          <dd className="break-words text-ink">{drive.location || '-'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted">Package</dt>
          <dd className="text-ink">{formatPackage(drive.packageLpa)}</dd>
        </div>
      </dl>
      <div className="type-caption mt-3 flex flex-col gap-1 font-medium text-ink">
        {drive.registrationState === 'NotOpenYet' && (
          <p>Registration opens {formatDateTime(drive.dates?.registrationOpensAt)}</p>
        )}
        <p>Register by {formatDateTime(drive.dates?.registrationClosesAt)}</p>
      </div>
      {targets.length > 0 && (
        <ul aria-label="Criteria" className="mt-3 flex flex-col gap-1">
          {targets.map((target) => (
            <li key={target.targetIndex} className="type-caption break-words text-muted">
              {criteriaParts(target).join(' · ')}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 md:mt-auto md:pt-4">
        <ButtonLink
          to={`/drives/${encodeURIComponent(drive.id)}`}
          variant="secondary"
          className="w-full md:w-auto"
          aria-label={`View details of the ${companyName(drive)} drive`}
        >
          View details
        </ButtonLink>
      </div>
    </Card>
  )
}

function StudentDrives() {
  const list = useDriveList(NO_FILTERS)

  let body
  if (list.loading) {
    body = (
      <Card>
        <LoadingState />
      </Card>
    )
  } else if (list.error) {
    body = <LoadError message={list.error} onRetry={list.retry} />
  } else if (list.items.length === 0) {
    body = (
      <Card>
        <EmptyState
          title={NO_STUDENT_DRIVES_MESSAGE}
          message="Drives appear here once your profile is filled in and a drive targets your programme and year."
          action={
            <ButtonLink to="/profile" variant="secondary">
              Go to my profile
            </ButtonLink>
          }
        />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {list.items.map((drive) => (
            <li key={drive.id} className="min-w-0">
              <StudentDriveCard drive={drive} />
            </li>
          ))}
        </ul>
        {list.meta && (
          <Pagination
            label="Drives pages"
            page={list.meta.page}
            limit={list.meta.limit}
            total={list.meta.total}
            onPageChange={list.changePage}
          />
        )}
      </div>
    )
  }

  return (
    <>
      <PageHeader title={TITLE} subtitle="Drives open to your programme and year of passing." />
      {body}
    </>
  )
}

export default function DrivesPage() {
  const { user } = useAuth()
  return user.role === 'student' ? <StudentDrives /> : <StaffDrives role={user.role} />
}
