import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listDriveApplicants } from '../../api/applications.js'
import ChangeApplicationStatusDialog from '../applications/ChangeApplicationStatusDialog.jsx'
import ImportResultsDialog from '../applications/ImportResultsDialog.jsx'
import RecordRoundDialog from '../applications/RecordRoundDialog.jsx'
import SelectApplicationDialog from '../applications/SelectApplicationDialog.jsx'
import {
  ApplicationStatusBadge,
  EligibilityBadge,
  ReviewBadge,
  SnapshotVerifiedBadge,
} from '../applications/ApplicationBadges.jsx'
import { Alert, Button, Card, EmptyState, LoadingState, Pagination, Select, Table } from '../ui'
import { orDash } from '../../utils/applicationText.js'
import { actionsFor, canRecordResults } from '../../utils/applicationRights.js'
import { formatDateTime } from '../../utils/dates.js'
import { applicationStatusLabel } from '../../utils/statusTones.js'

const PAGE_SIZE = 20
const NO_APPLICANTS_MESSAGE = 'No applicants yet.'
const NO_MATCHES_MESSAGE = 'No applicants match these filters.'
const REFRESH_FAILED = 'The page could not refresh. Reload to see the latest.'
const IMPORT_STATUSES = new Set(['Closed', 'InProgress'])

const STATUS_OPTIONS = [
  { value: '', label: 'Any' },
  ...['Applied', 'Shortlisted', 'InRound', 'Selected', 'Rejected', 'Withdrawn', 'NoShow'].map((status) => ({
    value: status,
    label: applicationStatusLabel(status),
  })),
]

const REVIEW_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'notRequired', label: 'Not required' },
]

const VERIFIED_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'true', label: 'Verified' },
  { value: 'false', label: 'Not verified' },
]

const ATTENDANCE_LABEL = {
  Present: 'Present',
  Absent: 'Absent',
  NotRecorded: 'Not recorded',
}

const RESULT_LABEL = {
  Pending: 'Pending',
  Cleared: 'Cleared',
  Rejected: 'Rejected',
}

function formatRound(round) {
  const parts = []
  const attendance = ATTENDANCE_LABEL[round.attendance] || round.attendance
  const result = RESULT_LABEL[round.result] || round.result
  if (attendance && round.attendance !== 'NotRecorded') parts.push(attendance)
  if (result) parts.push(result)
  const detail = parts.length > 0 ? parts.join(', ') : 'Recorded'
  return `${round.name || 'Round'}: ${detail}`
}

function RoundsLine({ rounds }) {
  if (!Array.isArray(rounds) || rounds.length === 0) return null
  return (
    <p className="text-sm break-words text-gray-700">
      Rounds: {rounds.map(formatRound).join('; ')}
    </p>
  )
}

function ApplicantActions({ application, drive, onAction, stacked = false, disabled = false }) {
  const actions = actionsFor(application, drive)
  const available = [
    actions.shortlist && { key: 'shortlist', label: 'Shortlist', variant: 'secondary' },
    actions.inRound && { key: 'inRound', label: 'Move to round', variant: 'secondary' },
    actions.select && { key: 'select', label: 'Select', variant: 'primary' },
    actions.reject && { key: 'reject', label: 'Reject', variant: 'danger' },
    actions.round && { key: 'round', label: 'Record round', variant: 'secondary' },
  ].filter(Boolean)

  if (available.length === 0) return <span className="text-sm text-gray-500">-</span>

  const name = application.snapshot?.name || application.snapshot?.enrollmentNo || 'applicant'
  const layout = stacked
    ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
    : 'flex w-36 flex-col gap-2'

  return (
    <div className={layout}>
      {available.map((item) => (
        <Button
          key={item.key}
          size="sm"
          variant={item.variant}
          onClick={() => onAction(application, item.key)}
          disabled={disabled}
          aria-label={`${item.label} ${name}`}
          className={stacked ? 'w-full sm:w-auto' : 'w-full'}
        >
          {item.label}
        </Button>
      ))}
    </div>
  )
}

function ApplicantCard({ application, drive, programmeLabel, onAction, showActions, actionsDisabled }) {
  return (
    <Card>
      <dl className="grid grid-cols-1 gap-3">
        <div>
          <dt className="text-sm text-gray-600">Student</dt>
          <dd className="mt-0.5">
            <p className="font-medium break-words text-gray-900">{application.snapshot?.name || '-'}</p>
            <p className="text-sm break-all text-gray-600">{application.snapshot?.email || '-'}</p>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Enrollment no.</dt>
          <dd className="mt-0.5 text-base text-gray-900">{orDash(application.snapshot?.enrollmentNo)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Programme</dt>
          <dd className="mt-0.5 text-base break-words text-gray-900">
            {programmeLabel(application.snapshot?.programmeId) || 'Unknown programme'}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">CGPA</dt>
          <dd className="mt-0.5 text-base text-gray-900">{orDash(application.snapshot?.cgpa)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Active backlogs</dt>
          <dd className="mt-0.5 text-base text-gray-900">{orDash(application.snapshot?.activeBacklogs)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Verified</dt>
          <dd className="mt-0.5">
            <SnapshotVerifiedBadge verified={application.snapshot?.verified} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Eligibility</dt>
          <dd className="mt-0.5">
            <EligibilityBadge status={application.eligibilityResult?.status} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Status</dt>
          <dd className="mt-0.5">
            <ApplicationStatusBadge status={application.status} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Review</dt>
          <dd className="mt-0.5">
            <ReviewBadge status={application.review?.status} applicationStatus={application.status} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Applied</dt>
          <dd className="mt-0.5 text-base text-gray-900">{formatDateTime(application.appliedAt)}</dd>
        </div>
        <RoundsLine rounds={application.rounds} />
      </dl>
      {showActions && (
        <div className="mt-4">
          <ApplicantActions
            application={application}
            drive={drive}
            onAction={onAction}
            stacked
            disabled={actionsDisabled}
          />
        </div>
      )}
    </Card>
  )
}

// D123, D133, D174: applicants of the drive, scoped by the server; result actions for admin, PO and coordinator.
export default function DriveApplicantsCard({ drive, programmeLabel, user, onDriveReload }) {
  const driveId = drive?.id
  const mayRecord = canRecordResults(user)
  const mayImport = mayRecord && IMPORT_STATUSES.has(drive?.status)

  const [status, setStatus] = useState('')
  const [review, setReview] = useState('')
  const [verified, setVerified] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [dialog, setDialog] = useState(null)
  const [importOpen, setImportOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [refreshNote, setRefreshNote] = useState('')
  const [busyReload, setBusyReload] = useState(false)

  const filters = useMemo(() => ({ status, review, verified }), [status, review, verified])
  const filterKey = JSON.stringify(filters)
  const hasFilters = Boolean(status || review || verified)

  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${driveId}|${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    if (!driveId) return undefined
    const controller = new AbortController()
    listDriveApplicants(driveId, { ...filters, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [driveId, filters, page, requestKey])

  const loading = result.key !== requestKey

  function clearFilters() {
    setStatus('')
    setReview('')
    setVerified('')
  }

  function openAction(application, action) {
    setNotice('')
    setRefreshNote('')
    setDialog({ application, action })
  }

  // Reload applicants (same page and filters) and the drive; D109, D110, D174.
  async function reloadLists() {
    setBusyReload(true)
    setReloadKey((value) => value + 1)
    const ok = onDriveReload ? await onDriveReload() : true
    if (ok === false) setRefreshNote(REFRESH_FAILED)
    else setRefreshNote('')
    setBusyReload(false)
  }

  async function handleActionDone(message) {
    setDialog(null)
    setNotice(message)
    await reloadLists()
  }

  function handleActionReload() {
    return reloadLists()
  }

  async function handleImportDone(message) {
    setNotice(message)
    await reloadLists()
  }

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (application) => (
        <div className="w-48 whitespace-normal">
          <p className="font-medium break-words text-gray-900">{application.snapshot?.name || '-'}</p>
          <p className="text-sm break-all text-gray-600">{application.snapshot?.email || '-'}</p>
          <RoundsLine rounds={application.rounds} />
        </div>
      ),
    },
    { key: 'enrollmentNo', header: 'Enrollment no.', render: (application) => orDash(application.snapshot?.enrollmentNo) },
    {
      key: 'programme',
      header: 'Programme',
      render: (application) => (
        <p className="w-40 break-words whitespace-normal">
          {programmeLabel(application.snapshot?.programmeId) || 'Unknown programme'}
        </p>
      ),
    },
    { key: 'cgpa', header: 'CGPA', render: (application) => orDash(application.snapshot?.cgpa) },
    {
      key: 'activeBacklogs',
      header: 'Active backlogs',
      render: (application) => orDash(application.snapshot?.activeBacklogs),
    },
    {
      key: 'verified',
      header: 'Verified',
      render: (application) => <SnapshotVerifiedBadge verified={application.snapshot?.verified} />,
    },
    {
      key: 'eligibility',
      header: 'Eligibility',
      render: (application) => <EligibilityBadge status={application.eligibilityResult?.status} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (application) => <ApplicationStatusBadge status={application.status} />,
    },
    {
      key: 'review',
      header: 'Review',
      render: (application) => (
        <ReviewBadge status={application.review?.status} applicationStatus={application.status} />
      ),
    },
    { key: 'appliedAt', header: 'Applied', render: (application) => formatDateTime(application.appliedAt) },
  ]

  if (mayRecord) {
    columns.push({
      key: 'actions',
      header: 'Actions',
      render: (application) => (
        <ApplicantActions
          application={application}
          drive={drive}
          onAction={openAction}
          disabled={busyReload}
        />
      ),
    })
  }

  return (
    <Card
      title="Applicants"
      actions={
        mayImport ? (
          <Button
            variant="secondary"
            onClick={() => {
              setNotice('')
              setRefreshNote('')
              setImportOpen(true)
            }}
            disabled={busyReload}
            className="w-full md:w-auto"
          >
            Import results
          </Button>
        ) : null
      }
    >
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {refreshNote && (
        <Alert tone="warning" className="mb-4">
          {refreshNote}
        </Alert>
      )}

      <section aria-label="Applicant filters" className="mb-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            options={STATUS_OPTIONS}
          />
          <Select
            label="Review"
            value={review}
            onChange={(event) => setReview(event.target.value)}
            options={REVIEW_OPTIONS}
          />
          <Select
            label="Verified"
            value={verified}
            onChange={(event) => setVerified(event.target.value)}
            options={VERIFIED_OPTIONS}
          />
          <div className="flex items-end">
            <Button variant="secondary" onClick={clearFilters} disabled={!hasFilters} className="w-full lg:w-auto">
              Clear filters
            </Button>
          </div>
        </div>
      </section>

      {result.error && !loading ? (
        <Alert tone="error" title="Could not load the applicants">
          <p>{result.error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full md:w-auto"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Alert>
      ) : (
        <div className="flex flex-col gap-4">
          <ul aria-label="Applicants" className="grid grid-cols-1 gap-4 md:hidden">
            {loading ? (
              <li>
                <Card>
                  <LoadingState text="Loading applicants..." />
                </Card>
              </li>
            ) : result.items.length === 0 ? (
              <li>
                <Card>
                  <EmptyState title={hasFilters ? NO_MATCHES_MESSAGE : NO_APPLICANTS_MESSAGE} />
                </Card>
              </li>
            ) : (
              result.items.map((application) => (
                <li key={application.id} className="min-w-0">
                  <ApplicantCard
                    application={application}
                    drive={drive}
                    programmeLabel={programmeLabel}
                    onAction={openAction}
                    showActions={mayRecord}
                    actionsDisabled={busyReload}
                  />
                </li>
              ))
            )}
          </ul>
          <div className="hidden md:block">
            <Table
              label="Applicants"
              columns={columns}
              rows={result.items}
              rowKey="id"
              loading={loading}
              emptyMessage={hasFilters ? NO_MATCHES_MESSAGE : NO_APPLICANTS_MESSAGE}
            />
          </div>
          {!loading && result.meta && (
            <Pagination
              label="Applicants pages"
              page={result.meta.page}
              limit={result.meta.limit}
              total={result.meta.total}
              onPageChange={(next) => setPageState({ filterKey, page: next })}
            />
          )}
        </div>
      )}

      {dialog && (dialog.action === 'shortlist' || dialog.action === 'inRound' || dialog.action === 'reject') && (
        <ChangeApplicationStatusDialog
          action={dialog.action}
          application={dialog.application}
          onClose={() => setDialog(null)}
          onDone={handleActionDone}
          onReload={handleActionReload}
        />
      )}
      {dialog?.action === 'select' && (
        <SelectApplicationDialog
          application={dialog.application}
          onClose={() => setDialog(null)}
          onDone={handleActionDone}
          onReload={handleActionReload}
        />
      )}
      {dialog?.action === 'round' && (
        <RecordRoundDialog
          application={dialog.application}
          onClose={() => setDialog(null)}
          onDone={handleActionDone}
          onReload={handleActionReload}
        />
      )}
      {importOpen && (
        <ImportResultsDialog
          driveId={driveId}
          onClose={() => setImportOpen(false)}
          onDone={handleImportDone}
          onReload={handleActionReload}
        />
      )}
    </Card>
  )
}
