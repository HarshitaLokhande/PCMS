import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listDriveApplicants } from '../../api/applications.js'
import {
  ApplicationStatusBadge,
  EligibilityBadge,
  ReviewBadge,
  SnapshotVerifiedBadge,
} from '../applications/ApplicationBadges.jsx'
import { Alert, Button, Card, Pagination, Select, Table } from '../ui'
import { orDash } from '../../utils/applicationText.js'
import { formatDateTime } from '../../utils/dates.js'
import { applicationStatusLabel } from '../../utils/statusTones.js'

const PAGE_SIZE = 20
const NO_APPLICANTS_MESSAGE = 'No applicants yet.'
const NO_MATCHES_MESSAGE = 'No applicants match these filters.'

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

// D123, D133: read-only applicants of the drive, limited by the server to the caller's scope.
// programmeLabel(programmeId) returns a display name.
export default function DriveApplicantsCard({ driveId, programmeLabel }) {
  const [status, setStatus] = useState('')
  const [review, setReview] = useState('')
  const [verified, setVerified] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })

  const filters = useMemo(() => ({ status, review, verified }), [status, review, verified])
  const filterKey = JSON.stringify(filters)
  const hasFilters = Boolean(status || review || verified)

  // Any filter change starts again at page 1.
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${driveId}|${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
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

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (application) => (
        <div className="w-48 whitespace-normal">
          <p className="font-medium break-words text-gray-900">{application.snapshot?.name || '-'}</p>
          <p className="text-sm break-all text-gray-600">{application.snapshot?.email || '-'}</p>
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

  return (
    <Card title="Applicants">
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
          <Table
            label="Applicants"
            columns={columns}
            rows={result.items}
            rowKey="id"
            loading={loading}
            emptyMessage={hasFilters ? NO_MATCHES_MESSAGE : NO_APPLICANTS_MESSAGE}
          />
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
    </Card>
  )
}
