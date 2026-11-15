import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listDriveOffers } from '../../api/offers.js'
import { OfferFinalBadge, OfferStatusBadge, OfferTypeBadge } from '../offers/OfferBadges.jsx'
import RecordLetterDialog from '../offers/RecordLetterDialog.jsx'
import StaffAcceptOfferDialog from '../offers/StaffAcceptOfferDialog.jsx'
import StaffReasonOfferDialog from '../offers/StaffReasonOfferDialog.jsx'
import { Alert, Button, Card, EmptyState, LoadingState, Table } from '../ui'
import { formatDate, formatDateTime } from '../../utils/dates.js'
import { formatPackage } from '../../utils/driveText.js'
import { staffOfferActions } from '../../utils/offerRights.js'

const REFRESH_FAILED = 'The page could not refresh. Reload to see the latest.'
const OFFER_DRIVE_STATUSES = new Set(['Closed', 'InProgress', 'Completed'])

function studentLabel(offer) {
  return offer.student?.name || offer.student?.enrollmentNo || 'this student'
}

function OfferActions({ offer, onAction, stacked = false, disabled = false }) {
  const actions = staffOfferActions(offer)
  const available = [
    actions.letter && { key: 'letter', label: 'Record letter', variant: 'secondary' },
    actions.accept && { key: 'accept', label: 'Accept on behalf', variant: 'primary' },
    actions.decline && { key: 'decline', label: 'Decline', variant: 'danger' },
    actions.cancel && { key: 'cancel', label: 'Cancel by company', variant: 'danger' },
    actions.override && { key: 'override', label: 'Override', variant: 'danger' },
  ].filter(Boolean)

  if (available.length === 0) return <span className="text-sm text-gray-500">-</span>

  const name = studentLabel(offer)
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
          aria-label={`${item.label} for ${name}`}
          className={stacked ? 'w-full sm:w-auto' : 'w-full'}
        >
          {item.label}
        </Button>
      ))}
    </div>
  )
}

function OfferCard({ offer, onAction, actionsDisabled }) {
  return (
    <Card>
      <dl className="grid grid-cols-1 gap-3">
        <div>
          <dt className="text-sm text-gray-600">Student</dt>
          <dd className="mt-0.5">
            <p className="font-medium break-words text-gray-900">{offer.student?.name || '-'}</p>
            <p className="text-sm break-all text-gray-600">{offer.student?.enrollmentNo || '-'}</p>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Type</dt>
          <dd className="mt-0.5">
            <OfferTypeBadge type={offer.type} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Status</dt>
          <dd className="mt-0.5 flex flex-wrap gap-2">
            <OfferStatusBadge status={offer.status} />
            <OfferFinalBadge isFinal={offer.isFinal} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Joining date</dt>
          <dd className="mt-0.5 text-base text-gray-900">{formatDate(offer.joiningDate)}</dd>
        </div>
        {offer.type === 'internship' && (
          <>
            <div>
              <dt className="text-sm text-gray-600">Start date</dt>
              <dd className="mt-0.5 text-base text-gray-900">{formatDate(offer.startDate)}</dd>
            </div>
            <div>
              <dt className="text-sm text-gray-600">End date</dt>
              <dd className="mt-0.5 text-base text-gray-900">{formatDate(offer.endDate)}</dd>
            </div>
          </>
        )}
        <div>
          <dt className="text-sm text-gray-600">Package</dt>
          <dd className="mt-0.5 text-base text-gray-900">{formatPackage(offer.packageLpa)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Choice deadline</dt>
          <dd className="mt-0.5 text-base text-gray-900">{formatDateTime(offer.choiceDeadline)}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <OfferActions offer={offer} onAction={onAction} stacked disabled={actionsDisabled} />
      </div>
    </Card>
  )
}

// D178: offers for this drive. Admin, PO and coordinator; Closed, InProgress or Completed.
export default function DriveOffersCard({ drive, onDriveReload }) {
  const driveId = drive?.id
  const visible = OFFER_DRIVE_STATUSES.has(drive?.status)

  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], error: '' })
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')
  const [refreshNote, setRefreshNote] = useState('')
  const [busyReload, setBusyReload] = useState(false)

  const requestKey = `${driveId}|${reloadKey}`

  useEffect(() => {
    if (!driveId || !visible) return undefined
    const controller = new AbortController()
    listDriveOffers(driveId, { signal: controller.signal })
      .then((items) => setResult({ key: requestKey, items, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [driveId, visible, requestKey])

  if (!visible) return null

  const loading = result.key !== requestKey

  function openAction(offer, action) {
    setNotice('')
    setRefreshNote('')
    setDialog({ offer, action })
  }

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

  const columns = [
    {
      key: 'student',
      header: 'Student',
      render: (offer) => (
        <div className="w-44 whitespace-normal">
          <p className="font-medium break-words text-gray-900">{offer.student?.name || '-'}</p>
          <p className="text-sm break-all text-gray-600">{offer.student?.enrollmentNo || '-'}</p>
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
      key: 'choiceDeadline',
      header: 'Choice deadline',
      render: (offer) => formatDateTime(offer.choiceDeadline),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (offer) => (
        <OfferActions offer={offer} onAction={openAction} disabled={busyReload} />
      ),
    },
  ]

  let body
  if (loading) {
    body = <LoadingState text="Loading offers..." />
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load offers">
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
    body = <EmptyState title="Nothing here yet" message="Offers for selected applicants will show up here." />
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Offers" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((offer) => (
            <li key={offer.id} className="min-w-0">
              <OfferCard offer={offer} onAction={openAction} actionsDisabled={busyReload} />
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Offers" columns={columns} rows={result.items} rowKey="id" />
        </div>
      </div>
    )
  }

  const activeDialog = dialog

  return (
    <Card title="Offers">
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
      {body}

      {activeDialog?.action === 'letter' && (
        <RecordLetterDialog
          key={`letter-${activeDialog.offer.id}`}
          offer={activeDialog.offer}
          studentLabel={studentLabel(activeDialog.offer)}
          onClose={() => setDialog(null)}
          onDone={handleActionDone}
          onReload={handleActionReload}
        />
      )}
      {activeDialog?.action === 'accept' && (
        <StaffAcceptOfferDialog
          key={`accept-${activeDialog.offer.id}`}
          offer={activeDialog.offer}
          studentLabel={studentLabel(activeDialog.offer)}
          onClose={() => setDialog(null)}
          onDone={handleActionDone}
          onReload={handleActionReload}
        />
      )}
      {(activeDialog?.action === 'decline' ||
        activeDialog?.action === 'cancel' ||
        activeDialog?.action === 'override') && (
        <StaffReasonOfferDialog
          key={`${activeDialog.action}-${activeDialog.offer.id}`}
          action={activeDialog.action}
          offer={activeDialog.offer}
          studentLabel={studentLabel(activeDialog.offer)}
          onClose={() => setDialog(null)}
          onDone={handleActionDone}
          onReload={handleActionReload}
        />
      )}
    </Card>
  )
}
