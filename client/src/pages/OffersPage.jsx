import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/client.js'
import { listStudentOffers } from '../api/offers.js'
import AcceptOfferDialog from '../components/offers/AcceptOfferDialog.jsx'
import ChooseOfferDialog from '../components/offers/ChooseOfferDialog.jsx'
import DeclineOfferDialog from '../components/offers/DeclineOfferDialog.jsx'
import { OfferFinalBadge, OfferStatusBadge, OfferTypeBadge } from '../components/offers/OfferBadges.jsx'
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  Table,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { formatDate, formatDateTime } from '../utils/dates.js'
import { formatPackage } from '../utils/driveText.js'
import { studentOfferActions } from '../utils/offerRights.js'

const TITLE = 'Offers'

const companyName = (offer) => offer.drive?.companyName || 'Company'
const roleLabel = (offer) => offer.role || offer.drive?.roleTitle || 'the role'
const offerHeading = (offer) => {
  const role = offer.role || offer.drive?.roleTitle
  return role ? `${companyName(offer)} (${role})` : companyName(offer)
}

function DriveLink({ offer }) {
  const role = offer.role || offer.drive?.roleTitle
  return (
    <Link
      to={`/drives/${encodeURIComponent(offer.driveId)}`}
      className="inline-flex min-h-10 flex-col justify-center rounded-md break-words text-accent-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
    >
      <span className="font-medium">{companyName(offer)}</span>
      {role && <span className="text-sm text-gray-700">{role}</span>}
    </Link>
  )
}

function OfferActions({ offer, choice, onAction, stacked = false, disabled = false }) {
  const actions = studentOfferActions(offer, choice)
  const available = [
    actions.choose && { key: 'choose', label: 'Choose this offer', variant: 'primary' },
    actions.accept && { key: 'accept', label: 'Accept', variant: 'primary' },
    actions.decline && { key: 'decline', label: 'Decline', variant: 'danger' },
  ].filter(Boolean)

  if (available.length === 0) return <span className="text-sm text-gray-500">-</span>

  const layout = stacked
    ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
    : 'flex w-40 flex-col gap-2'

  return (
    <div className={layout}>
      {available.map((item) => (
        <Button
          key={item.key}
          size="sm"
          variant={item.variant}
          onClick={() => onAction(offer, item.key)}
          disabled={disabled}
          aria-label={`${item.label} for ${offerHeading(offer)}`}
          className={stacked ? 'w-full sm:w-auto' : 'w-full'}
        >
          {item.label}
        </Button>
      ))}
    </div>
  )
}

function OfferCard({ offer, choice, onAction }) {
  return (
    <Card>
      <DriveLink offer={offer} />
      <div className="mt-3 flex flex-wrap gap-2">
        <OfferTypeBadge type={offer.type} />
        <OfferStatusBadge status={offer.status} />
        <OfferFinalBadge isFinal={offer.isFinal} />
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div className="min-w-0">
          <dt className="text-gray-600">Joining date</dt>
          <dd className="text-gray-900">{formatDate(offer.joiningDate)}</dd>
        </div>
        {offer.type === 'internship' && (
          <>
            <div className="min-w-0">
              <dt className="text-gray-600">Start date</dt>
              <dd className="text-gray-900">{formatDate(offer.startDate)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-gray-600">End date</dt>
              <dd className="text-gray-900">{formatDate(offer.endDate)}</dd>
            </div>
          </>
        )}
        <div className="min-w-0">
          <dt className="text-gray-600">Package</dt>
          <dd className="text-gray-900">{formatPackage(offer.packageLpa)}</dd>
        </div>
        {offer.choiceDeadline && (
          <div className="min-w-0">
            <dt className="text-gray-600">Choice deadline</dt>
            <dd className="text-gray-900">{formatDateTime(offer.choiceDeadline)}</dd>
          </div>
        )}
      </dl>
      <div className="mt-4">
        <OfferActions offer={offer} choice={choice} onAction={onAction} stacked />
      </div>
    </Card>
  )
}

export default function OffersPage() {
  const { user } = useAuth()
  const studentId = user?.id ?? user?._id
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, offers: [], choice: null, error: '' })
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')

  const requestKey = String(reloadKey)

  useEffect(() => {
    if (!studentId) return undefined
    const controller = new AbortController()
    listStudentOffers(studentId, { signal: controller.signal })
      .then(({ offers, choice }) => setResult({ key: requestKey, offers, choice, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, offers: [], choice: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [studentId, requestKey])

  const loading = !studentId || result.key !== requestKey
  const choice = result.choice

  function openAction(offer, action) {
    setNotice('')
    setDialog({ offer, action })
  }

  function reloadFromServer() {
    setReloadKey((key) => key + 1)
  }

  function handleDone(message) {
    setDialog(null)
    setNotice(message)
    reloadFromServer()
  }

  function handleReload() {
    reloadFromServer()
  }

  const columns = [
    {
      key: 'company',
      header: 'Company and role',
      render: (offer) => (
        <div className="w-48 whitespace-normal lg:w-56">
          <DriveLink offer={offer} />
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (offer) => <OfferTypeBadge type={offer.type} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (offer) => (
        <div className="flex flex-wrap gap-2">
          <OfferStatusBadge status={offer.status} />
          <OfferFinalBadge isFinal={offer.isFinal} />
        </div>
      ),
    },
    {
      key: 'joiningDate',
      header: 'Joining date',
      render: (offer) => formatDate(offer.joiningDate),
    },
    {
      key: 'package',
      header: 'Package',
      render: (offer) => formatPackage(offer.packageLpa),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (offer) => <OfferActions offer={offer} choice={choice} onAction={openAction} />,
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading your offers..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load your offers">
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
  } else if (result.offers.length === 0) {
    body = (
      <Card>
        <EmptyState
          title="Nothing here yet"
          message="When you are selected for a drive, your offers will show up here."
          action={
            <ButtonLink to="/applications" variant="secondary">
              My applications
            </ButtonLink>
          }
        />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Offers" className="grid grid-cols-1 gap-4 md:hidden">
          {result.offers.map((offer) => (
            <li key={offer.id} className="min-w-0">
              <OfferCard offer={offer} choice={choice} onAction={openAction} />
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Offers" columns={columns} rows={result.offers} rowKey="id" />
        </div>
      </div>
    )
  }

  const activeDialog = dialog && !loading ? dialog : null

  return (
    <>
      <PageHeader title={TITLE} subtitle="Every offer recorded for you, newest first." />
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {!loading && !result.error && choice?.pending && (
        <Alert tone="warning" title="Choose one offer" className="mb-4">
          <p>
            Choose by {formatDateTime(choice.deadline)}. Without a choice, the offer with the earliest joining
            date becomes final.
          </p>
        </Alert>
      )}
      {body}

      {activeDialog?.action === 'choose' && (
        <ChooseOfferDialog
          key={`choose-${activeDialog.offer.id}`}
          offer={activeDialog.offer}
          companyName={companyName(activeDialog.offer)}
          roleLabel={roleLabel(activeDialog.offer)}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
      {activeDialog?.action === 'accept' && (
        <AcceptOfferDialog
          key={`accept-${activeDialog.offer.id}`}
          offer={activeDialog.offer}
          companyName={companyName(activeDialog.offer)}
          roleLabel={roleLabel(activeDialog.offer)}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
      {activeDialog?.action === 'decline' && (
        <DeclineOfferDialog
          key={`decline-${activeDialog.offer.id}`}
          offer={activeDialog.offer}
          companyName={companyName(activeDialog.offer)}
          roleLabel={roleLabel(activeDialog.offer)}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
    </>
  )
}
