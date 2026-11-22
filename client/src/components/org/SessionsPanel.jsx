import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { createSession, listSessions, updateSession } from '../../api/sessions.js'
import { formatDate } from '../../utils/dates.js'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Table,
} from '../ui'
import ActiveConfirmDialog from './ActiveConfirmDialog.jsx'
import ActiveStatusBadge from './ActiveStatusBadge.jsx'
import SessionFormDialog from './SessionFormDialog.jsx'

const EMPTY_MESSAGE = 'Nothing here yet'

function BatchesCell({ batches = [] }) {
  if (!Array.isArray(batches) || batches.length === 0) {
    return <span className="text-gray-600">-</span>
  }
  return (
    <ul className="flex w-40 flex-wrap gap-1 whitespace-normal">
      {batches.map((year) => (
        <li key={year}>
          <Badge tone="grey">{String(year)}</Badge>
        </li>
      ))}
    </ul>
  )
}

// Admin writes; everyone else with access sees a read-only table (D269).
export default function SessionsPanel({ canWrite, refreshKey = 0 }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], error: '' })
  const [dialog, setDialog] = useState(null)
  const [activeDialog, setActiveDialog] = useState(null)
  const [notice, setNotice] = useState('')

  const requestKey = `${reloadKey}|${refreshKey}`

  useEffect(() => {
    const controller = new AbortController()
    listSessions({ signal: controller.signal })
      .then(({ items }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [requestKey])

  const loading = result.key !== requestKey

  function reload() {
    setReloadKey((key) => key + 1)
  }

  function openAdd() {
    setNotice('')
    setDialog({ session: null })
  }

  function openEdit(session) {
    setNotice('')
    setDialog({ session })
  }

  function openActive(session) {
    setNotice('')
    setActiveDialog(session)
  }

  function handleDone(message) {
    setDialog(null)
    setActiveDialog(null)
    setNotice(message)
    reload()
  }

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <p className="w-40 font-medium break-words whitespace-normal text-gray-900 lg:w-52">{row.name}</p>
      ),
    },
    {
      key: 'start',
      header: 'Start',
      render: (row) => <span className="whitespace-nowrap text-gray-900">{formatDate(row.startDate)}</span>,
    },
    {
      key: 'end',
      header: 'End',
      render: (row) => <span className="whitespace-nowrap text-gray-900">{formatDate(row.endDate)}</span>,
    },
    {
      key: 'batches',
      header: 'Eligible batches',
      render: (row) => <BatchesCell batches={row.eligibleBatches} />,
    },
    {
      key: 'guidelines',
      header: 'Guidelines',
      render: (row) => (
        <p className="w-28 break-words whitespace-normal text-gray-900">{row.guidelinesVersion || '-'}</p>
      ),
    },
    {
      key: 'active',
      header: 'Status',
      render: (row) => <ActiveStatusBadge active={row.active} />,
    },
  ]

  if (canWrite) {
    columns.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (row) => (
        <div className="flex w-40 flex-col gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => openEdit(row)}
            aria-label={`Edit ${row.name}`}
            className="w-full"
          >
            Edit
          </Button>
          <Button
            variant={row.active ? 'danger' : 'secondary'}
            size="sm"
            onClick={() => openActive(row)}
            aria-label={row.active ? `Deactivate ${row.name}` : `Reactivate ${row.name}`}
            className="w-full"
          >
            {row.active ? 'Deactivate' : 'Reactivate'}
          </Button>
        </div>
      ),
    })
  }

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading sessions..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load sessions">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={reload}>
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
        <ul aria-label="Sessions" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((row) => (
            <li key={row._id} className="min-w-0">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 font-medium break-words text-gray-900">{row.name}</p>
                  <ActiveStatusBadge active={row.active} />
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
                  <div className="min-w-0">
                    <dt className="text-gray-600">Start</dt>
                    <dd className="text-gray-900">{formatDate(row.startDate)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-gray-600">End</dt>
                    <dd className="text-gray-900">{formatDate(row.endDate)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-gray-600">Eligible batches</dt>
                    <dd className="mt-1">
                      <BatchesCell batches={row.eligibleBatches} />
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-gray-600">Guidelines version</dt>
                    <dd className="break-words text-gray-900">{row.guidelinesVersion || '-'}</dd>
                  </div>
                </dl>
                {canWrite && (
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openEdit(row)}
                      className="w-full sm:w-auto"
                    >
                      Edit
                    </Button>
                    <Button
                      variant={row.active ? 'danger' : 'secondary'}
                      size="sm"
                      onClick={() => openActive(row)}
                      className="w-full sm:w-auto"
                    >
                      {row.active ? 'Deactivate' : 'Reactivate'}
                    </Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Sessions" columns={columns} rows={result.items} rowKey="_id" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={openAdd} className="w-full md:w-auto">
            Add session
          </Button>
        </div>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}
      {body}

      {dialog && (
        <SessionFormDialog
          key={dialog.session?._id ?? 'new'}
          session={dialog.session}
          onCreate={createSession}
          onUpdate={updateSession}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}

      {activeDialog && (
        <ActiveConfirmDialog
          key={activeDialog._id}
          title={activeDialog.active ? 'Deactivate session' : 'Reactivate session'}
          name={activeDialog.name}
          activating={!activeDialog.active}
          onConfirm={(body) => updateSession(activeDialog._id, body)}
          onClose={() => setActiveDialog(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}
    </div>
  )
}
