import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Table,
} from '../ui'
import ActiveConfirmDialog from './ActiveConfirmDialog.jsx'
import ActiveStatusBadge from './ActiveStatusBadge.jsx'
import NamedFormDialog from './NamedFormDialog.jsx'

const EMPTY_MESSAGE = 'Nothing here yet'

// Shared list for departments and categories (admin writes; PO read-only).
export default function NamedEntityPanel({
  label,
  pluralLabel,
  canWrite,
  listFn,
  createFn,
  updateFn,
  refreshKey = 0,
}) {
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], error: '' })
  const [dialog, setDialog] = useState(null)
  const [activeDialog, setActiveDialog] = useState(null)
  const [notice, setNotice] = useState('')

  const requestKey = `${reloadKey}|${refreshKey}`

  useEffect(() => {
    const controller = new AbortController()
    listFn({ signal: controller.signal })
      .then(({ items }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [listFn, requestKey])

  const loading = result.key !== requestKey

  function reload() {
    setReloadKey((key) => key + 1)
  }

  function openAdd() {
    setNotice('')
    setDialog({ record: null })
  }

  function openEdit(record) {
    setNotice('')
    setDialog({ record })
  }

  function openActive(record) {
    setNotice('')
    setActiveDialog(record)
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
        <p className="w-48 font-medium break-words whitespace-normal text-gray-900 md:w-64">{row.name}</p>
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
        <LoadingState text={`Loading ${pluralLabel}...`} />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title={`Could not load ${pluralLabel}`}>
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
        <ul aria-label={pluralLabel} className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((row) => (
            <li key={row._id} className="min-w-0">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 font-medium break-words text-gray-900">{row.name}</p>
                  <ActiveStatusBadge active={row.active} />
                </div>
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
          <Table label={pluralLabel} columns={columns} rows={result.items} rowKey="_id" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={openAdd} className="w-full md:w-auto">
            {`Add ${label}`}
          </Button>
        </div>
      )}
      {notice && (
        <Alert tone="success">
          {notice}
        </Alert>
      )}
      {body}

      {dialog && (
        <NamedFormDialog
          key={dialog.record?._id ?? 'new'}
          label={label}
          record={dialog.record}
          onCreate={createFn}
          onUpdate={updateFn}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}

      {activeDialog && (
        <ActiveConfirmDialog
          key={activeDialog._id}
          title={activeDialog.active ? `Deactivate ${label}` : `Reactivate ${label}`}
          name={activeDialog.name}
          activating={!activeDialog.active}
          onConfirm={(body) => updateFn(activeDialog._id, body)}
          onClose={() => setActiveDialog(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}
    </div>
  )
}
