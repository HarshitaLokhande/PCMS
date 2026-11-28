import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/client.js'
import { listMyApplications } from '../api/applications.js'
import { listMyDebarments } from '../api/debarments.js'
import ApplicationHistoryDialog from '../components/applications/ApplicationHistoryDialog.jsx'
import {
  ApplicationStatusBadge,
  EligibilityBadge,
  ReviewBadge,
} from '../components/applications/ApplicationBadges.jsx'
import DebarmentStatusBadge from '../components/debarments/DebarmentStatusBadge.jsx'
import WithdrawApplicationDialog from '../components/applications/WithdrawApplicationDialog.jsx'
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LoadingState,
  Pagination,
  PageHeader,
  Table,
} from '../components/ui'
import { formatDateTime } from '../utils/dates.js'
import { debarmentReasonWords } from '../utils/debarmentRights.js'

const TITLE = 'My applications'
const PAGE_SIZE = 20
const WITHDRAWABLE = ['Applied', 'Shortlisted', 'InRound']

const companyName = (application) => application.drive?.companyName || 'Company'
const driveName = (application) => {
  const role = application.drive?.roleTitle
  return role ? `${companyName(application)} (${role})` : companyName(application)
}

const STATUS_NOTES = {
  Confirmed: 'You cannot apply to the drives this debarment covers',
  Waived: 'This debarment was waived',
  Expired: 'This debarment has ended',
}

function drivesRemainingLabel(count) {
  if (count === 1) return '1 drive remaining'
  return `${count} drives remaining`
}

function debarmentDriveText(debarment) {
  const company = debarment.drive?.companyName
  const role = debarment.drive?.roleTitle
  if (company && role) return `${company} (${role})`
  return company || role || null
}

function StudentDebarments({ items }) {
  return (
    <Card title="Debarments" className="mb-4">
      <ul aria-label="Debarments" className="flex flex-col gap-4">
        {items.map((debarment) => {
          const driveText = debarmentDriveText(debarment)
          return (
            <li
              key={debarment.id}
              className="min-w-0 border-t border-gray-200 pt-4 first:border-t-0 first:pt-0"
            >
              <div className="flex flex-wrap items-center gap-2">
                <DebarmentStatusBadge status={debarment.status} />
                {driveText && <p className="break-words font-medium text-gray-900">{driveText}</p>}
              </div>
              <p className="mt-2 text-sm text-gray-800">{STATUS_NOTES[debarment.status]}</p>
              <dl className="mt-2 grid grid-cols-1 gap-2 text-sm">
                <div className="min-w-0">
                  <dt className="text-gray-600">Reason</dt>
                  <dd className="break-words text-gray-900">{debarmentReasonWords(debarment.reason)}</dd>
                </div>
                {debarment.status === 'Confirmed' && debarment.drivesRemaining != null && (
                  <div className="min-w-0">
                    <dt className="text-gray-600">Drives remaining</dt>
                    <dd className="text-gray-900">{drivesRemainingLabel(debarment.drivesRemaining)}</dd>
                  </div>
                )}
                <div className="min-w-0">
                  <dt className="text-gray-600">Decision reason</dt>
                  <dd className="break-words text-gray-900">{debarment.decisionReason || '-'}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-gray-600">Decided</dt>
                  <dd className="text-gray-900">{formatDateTime(debarment.decidedAt)}</dd>
                </div>
              </dl>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function DriveLink({ application }) {
  const role = application.drive?.roleTitle
  return (
    <Link
      to={`/drives/${encodeURIComponent(application.driveId)}`}
      className="inline-flex min-h-10 flex-col justify-center rounded-md break-words text-accent-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
    >
      <span className="font-medium">{companyName(application)}</span>
      {role && <span className="text-sm text-gray-700">{role}</span>}
    </Link>
  )
}

function RowActions({ application, onHistory, onWithdraw, stacked = false }) {
  const width = stacked ? 'w-full sm:w-auto' : ''
  return (
    <div className={stacked ? 'flex flex-col gap-2 sm:flex-row' : 'flex gap-2'}>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => onHistory(application)}
        aria-label={`History of the ${driveName(application)} application`}
        className={width}
      >
        History
      </Button>
      {WITHDRAWABLE.includes(application.status) && (
        <Button
          variant="danger"
          size="sm"
          onClick={() => onWithdraw(application)}
          aria-label={`Withdraw the ${driveName(application)} application`}
          className={width}
        >
          Withdraw
        </Button>
      )}
    </div>
  )
}

function ApplicationCard({ application, onHistory, onWithdraw }) {
  return (
    <Card>
      <DriveLink application={application} />
      <div className="mt-3 flex flex-wrap gap-2">
        <ApplicationStatusBadge status={application.status} />
        <ReviewBadge status={application.review?.status} applicationStatus={application.status} />
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div className="min-w-0">
          <dt className="text-gray-600">Eligibility</dt>
          <dd className="mt-0.5">
            <EligibilityBadge status={application.eligibilityResult?.status} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Applied</dt>
          <dd className="text-gray-900">{formatDateTime(application.appliedAt)}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <RowActions application={application} onHistory={onHistory} onWithdraw={onWithdraw} stacked />
      </div>
    </Card>
  )
}

export default function ApplicationsPage() {
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [debarments, setDebarments] = useState({ items: [], error: '', loaded: false })
  const [historyFor, setHistoryFor] = useState(null)
  const [withdrawFor, setWithdrawFor] = useState(null)
  const [notice, setNotice] = useState('')

  const requestKey = `${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listMyApplications({ page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [page, requestKey])

  // D183: own debarments load separately; a failure never blocks the applications list.
  useEffect(() => {
    const controller = new AbortController()
    listMyDebarments({ signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return
        setDebarments({ items, error: '', loaded: true })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setDebarments({ items: [], error: errorMessage(error), loaded: true })
      })
    return () => controller.abort()
  }, [])

  const loading = result.key !== requestKey

  function openWithdraw(application) {
    setNotice('')
    setWithdrawFor(application)
  }

  // The row keeps its drive summary; everything else comes from the saved application.
  function handleWithdrawn(saved) {
    const name = driveName(withdrawFor)
    setResult((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === saved.id ? { ...item, ...saved, drive: item.drive } : item)),
    }))
    setWithdrawFor(null)
    setNotice(`Your application to ${name} was withdrawn.`)
  }

  const columns = [
    {
      key: 'drive',
      header: 'Company and role',
      render: (application) => (
        <div className="w-48 whitespace-normal lg:w-56">
          <DriveLink application={application} />
        </div>
      ),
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
    {
      key: 'eligibility',
      header: 'Eligibility',
      render: (application) => <EligibilityBadge status={application.eligibilityResult?.status} />,
    },
    { key: 'appliedAt', header: 'Applied', render: (application) => formatDateTime(application.appliedAt) },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (application) => (
        <RowActions application={application} onHistory={setHistoryFor} onWithdraw={openWithdraw} />
      ),
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading your applications..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load your applications">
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
        <EmptyState
          title="You have not applied to any drive yet."
          message="Open a drive to check your eligibility and apply."
          action={
            <ButtonLink to="/drives" variant="secondary">
              Browse drives
            </ButtonLink>
          }
        />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Applications" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((application) => (
            <li key={application.id} className="min-w-0">
              <ApplicationCard application={application} onHistory={setHistoryFor} onWithdraw={openWithdraw} />
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Applications" columns={columns} rows={result.items} rowKey="id" />
        </div>
        {result.meta && (
          <Pagination
            label="Applications pages"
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
      <PageHeader title={TITLE} subtitle="Every drive you applied to, newest first." />
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {debarments.error && (
        <Alert tone="warning" className="mb-4">
          Debarments could not be loaded. {debarments.error}
        </Alert>
      )}
      {debarments.loaded && !debarments.error && debarments.items.length > 0 && (
        <StudentDebarments items={debarments.items} />
      )}
      {body}

      {historyFor && (
        <ApplicationHistoryDialog
          application={historyFor}
          title={`History: ${driveName(historyFor)}`}
          onClose={() => setHistoryFor(null)}
        />
      )}
      {withdrawFor && (
        <WithdrawApplicationDialog
          key={withdrawFor.id}
          application={withdrawFor}
          driveName={driveName(withdrawFor)}
          onClose={() => setWithdrawFor(null)}
          onWithdrawn={handleWithdrawn}
        />
      )}
    </>
  )
}
