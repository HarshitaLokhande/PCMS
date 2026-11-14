import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listReviews } from '../api/applications.js'
import { listProgrammes } from '../api/org.js'
import { SnapshotVerifiedBadge } from '../components/applications/ApplicationBadges.jsx'
import ReviewCaseFacts, { EligibilityReasons } from '../components/applications/ReviewCaseFacts.jsx'
import ReviewDecisionDialog from '../components/applications/ReviewDecisionDialog.jsx'
import { Alert, Button, Card, EmptyState, LoadingState, Pagination, PageHeader, Table } from '../components/ui'
import { companyAndRole, orDash, percent } from '../utils/applicationText.js'
import { formatDateTime } from '../utils/dates.js'

const TITLE = 'Review cases'
const PAGE_SIZE = 20
const EMPTY_MESSAGE = 'No applications are waiting for a review.'
const DONE_MESSAGES = { approve: 'Application approved.', reject: 'Application rejected.' }

const studentName = (application) => application.snapshot?.name || application.snapshot?.enrollmentNo || 'student'

function DecisionButtons({ application, onDecide, stacked = false }) {
  const width = stacked ? 'w-full sm:w-auto' : 'w-full'
  return (
    <div className={stacked ? 'flex flex-col gap-2 sm:flex-row' : 'flex w-24 flex-col gap-2'}>
      <Button
        size="sm"
        onClick={() => onDecide(application, 'approve')}
        aria-label={`Approve the application of ${studentName(application)}`}
        className={width}
      >
        Approve
      </Button>
      <Button
        variant="danger"
        size="sm"
        onClick={() => onDecide(application, 'reject')}
        aria-label={`Reject the application of ${studentName(application)}`}
        className={width}
      >
        Reject
      </Button>
    </div>
  )
}

// D122, D124, D133: held applications in the caller's scope, newest first; a decision removes the row.
export default function ReviewsPage() {
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [programmeLoad, setProgrammeLoad] = useState({ items: [], error: '' })
  const [deciding, setDeciding] = useState(null)
  const [notice, setNotice] = useState('')

  const requestKey = `${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listReviews({ page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [page, requestKey])

  useEffect(() => {
    const controller = new AbortController()
    listProgrammes({}, { signal: controller.signal })
      .then(({ items }) => setProgrammeLoad({ items, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setProgrammeLoad({ items: [], error: `Programme names could not be loaded. ${errorMessage(error)}` })
      })
    return () => controller.abort()
  }, [])

  const programmeNames = useMemo(
    () => new Map(programmeLoad.items.map((programme) => [String(programme._id), programme.name])),
    [programmeLoad.items]
  )
  const programmeName = (programmeId) => programmeNames.get(String(programmeId)) || '-'

  const loading = result.key !== requestKey

  // When the last row of a page leaves while more cases remain, the page is loaded again.
  function removeRow(id) {
    if (!result.items.some((item) => item.id === id)) return
    const items = result.items.filter((item) => item.id !== id)
    const total = Math.max(0, (result.meta?.total ?? items.length + 1) - 1)
    if (items.length === 0 && total > 0) {
      setPage(Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE))))
      setReloadKey((key) => key + 1)
      return
    }
    setResult((current) => ({ ...current, items, meta: current.meta ? { ...current.meta, total } : current.meta }))
  }

  function openDecision(application, decision) {
    setNotice('')
    setDeciding({ application, decision })
  }

  function handleDecided() {
    const { application, decision } = deciding
    setDeciding(null)
    removeRow(application.id)
    setNotice(DONE_MESSAGES[decision])
  }

  function handleClose(gone) {
    const { application } = deciding
    setDeciding(null)
    if (gone) removeRow(application.id)
  }

  // Related facts share a cell so the table stays close to the width of a laptop screen.
  const columns = [
    {
      key: 'student',
      header: 'Student',
      render: (application) => (
        <div className="flex w-48 flex-col gap-1 whitespace-normal">
          <div>
            <p className="font-medium break-words text-gray-900">{application.snapshot?.name || '-'}</p>
            <p className="text-sm break-all text-gray-600">{application.snapshot?.email || '-'}</p>
            <p className="text-sm text-gray-700">Enrollment no. {orDash(application.snapshot?.enrollmentNo)}</p>
          </div>
          <div>
            <SnapshotVerifiedBadge verified={application.snapshot?.verified} long />
          </div>
        </div>
      ),
    },
    {
      key: 'programme',
      header: 'Programme and batch',
      render: (application) => (
        <div className="w-32 whitespace-normal">
          <p className="break-words">{programmeName(application.snapshot?.programmeId)}</p>
          <p className="text-sm text-gray-700">Batch {orDash(application.snapshot?.batch)}</p>
        </div>
      ),
    },
    {
      key: 'marks',
      header: 'Marks',
      render: (application) => (
        <dl className="grid grid-cols-[auto_auto] gap-x-2 text-sm">
          <dt className="text-gray-600">CGPA</dt>
          <dd>{orDash(application.snapshot?.cgpa)}</dd>
          <dt className="text-gray-600">10th</dt>
          <dd>{percent(application.snapshot?.tenthPercent)}</dd>
          <dt className="text-gray-600">12th</dt>
          <dd>{percent(application.snapshot?.twelfthPercent)}</dd>
          <dt className="text-gray-600">Active backlogs</dt>
          <dd>{orDash(application.snapshot?.activeBacklogs)}</dd>
        </dl>
      ),
    },
    {
      key: 'application',
      header: 'Application',
      render: (application) => (
        <div className="flex w-52 flex-col gap-2 whitespace-normal">
          <div>
            <p className="break-words">{companyAndRole(application)}</p>
            <p className="text-sm text-gray-700">Applied {formatDateTime(application.appliedAt)}</p>
          </div>
          <div>
            <p className="text-sm text-gray-600">Eligibility reasons</p>
            <EligibilityReasons application={application} />
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (application) => <DecisionButtons application={application} onDecide={openDecision} />,
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading review cases..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load review cases">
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
        <ul aria-label="Review cases" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((application) => (
            <li key={application.id} className="min-w-0">
              <Card>
                <ReviewCaseFacts application={application} programmeName={programmeName} />
                <div className="mt-4">
                  <DecisionButtons application={application} onDecide={openDecision} stacked />
                </div>
              </Card>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Review cases" columns={columns} rows={result.items} rowKey="id" />
        </div>
        {result.meta && (
          <Pagination
            label="Review cases pages"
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
        subtitle="Applications held because the profile is not verified, newest first. Approve or reject each with a reason."
      />
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {programmeLoad.error && (
        <Alert tone="warning" className="mb-4">
          {programmeLoad.error}
        </Alert>
      )}
      {body}

      {deciding && (
        <ReviewDecisionDialog
          key={`${deciding.application.id}-${deciding.decision}`}
          application={deciding.application}
          decision={deciding.decision}
          programmeName={programmeName}
          onClose={handleClose}
          onDecided={handleDecided}
        />
      )}
    </>
  )
}
