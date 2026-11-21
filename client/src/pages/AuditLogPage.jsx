import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/client.js'
import { listAudit } from '../api/audit.js'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  Table,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { formatDateTime } from '../utils/dates.js'

const TITLE = 'Audit log'
const EMPTY_MESSAGE = 'Nothing here yet'
const PAGE_SIZE = 20

const ROLE_NOTES = {
  admin: 'You see every entry',
  po: "You see entries on your department's drives and actions by people of your department",
  coordinator: 'You see only your own actions',
}

const orDash = (value) => (value === null || value === undefined || value === '' ? '-' : value)

function actionWords(code) {
  const text = String(code || '')
  if (!text) return '-'
  return text
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .join(' ')
}

function entityIdTail(id) {
  const text = String(id || '')
  if (!text) return '-'
  return text.length <= 6 ? text : text.slice(-6)
}

function formatJson(value) {
  if (value === null || value === undefined) return null
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

function readFiltersFromSearch(searchParams) {
  return {
    action: (searchParams.get('action') || '').toUpperCase().slice(0, 60),
    entityType: (searchParams.get('entityType') || '').slice(0, 40),
    driveId: searchParams.get('drive') || '',
    from: searchParams.get('from') || '',
    to: searchParams.get('to') || '',
    page: Math.max(1, Number(searchParams.get('page')) || 1),
  }
}

function buildSearchParams({ action, entityType, driveId, from, to, page }) {
  const params = new URLSearchParams()
  if (action) params.set('action', action)
  if (entityType) params.set('entityType', entityType)
  if (driveId) params.set('drive', driveId)
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  if (page > 1) params.set('page', String(page))
  return params
}

function JsonBlock({ label, value }) {
  const text = formatJson(value)
  return (
    <div className="min-w-0">
      <p className="mb-1 text-sm font-medium text-gray-800">{label}</p>
      {text == null ? (
        <p className="text-sm text-gray-600">Nothing recorded</p>
      ) : (
        <div className="max-h-64 min-w-0 overflow-auto rounded-md border border-gray-200 bg-gray-50 p-3">
          <pre className="m-0 whitespace-pre-wrap break-words font-mono text-xs text-gray-900">{text}</pre>
        </div>
      )}
    </div>
  )
}

function AuditDetailsDialog({ entry, onClose }) {
  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title="Audit entry"
      footer={
        <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
          Close
        </Button>
      }
    >
      {entry && (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-1 gap-2">
            <div>
              <dt className="text-gray-600">Time</dt>
              <dd className="text-gray-900">{formatDateTime(entry.at)}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Action</dt>
              <dd className="text-gray-900">{entry.action}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Entity type</dt>
              <dd className="break-words text-gray-900">{entry.entityType}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Entity id</dt>
              <dd className="break-all text-gray-900">{entry.entityId}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Actor id</dt>
              <dd className="break-all text-gray-900">{entry.actor?.id || '-'}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Drive id</dt>
              <dd className="break-all text-gray-900">{entry.drive?.id || '-'}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Reason</dt>
              <dd className="break-words text-gray-900">{orDash(entry.reason)}</dd>
            </div>
          </dl>
          <JsonBlock label="Before" value={entry.before} />
          <JsonBlock label="After" value={entry.after} />
        </div>
      )}
    </Modal>
  )
}

function AuditCard({ entry, onDetails }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium capitalize break-words text-gray-900">{actionWords(entry.action)}</p>
          <p className="text-xs text-gray-500">{entry.action}</p>
        </div>
        <p className="text-sm text-gray-700">{formatDateTime(entry.at)}</p>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div>
          <dt className="text-gray-600">Actor</dt>
          <dd className="break-words text-gray-900">
            {entry.actor ? `${entry.actor.name} (${entry.actor.role})` : 'Deleted user'}
          </dd>
        </div>
        <div>
          <dt className="text-gray-600">Entity</dt>
          <dd className="break-words text-gray-900">
            {entry.entityType} · {entityIdTail(entry.entityId)}
          </dd>
        </div>
        <div>
          <dt className="text-gray-600">Drive</dt>
          <dd className="break-words text-gray-900">
            {entry.drive
              ? `${entry.drive.companyName || '-'} · ${entry.drive.roleTitle || '-'}`
              : '-'}
          </dd>
        </div>
        <div>
          <dt className="text-gray-600">Reason</dt>
          <dd className="break-words text-gray-900">{orDash(entry.reason)}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <Button variant="secondary" className="w-full" onClick={() => onDetails(entry)}>
          Details
        </Button>
      </div>
    </Card>
  )
}

// AUD-1, AUD-3, EXT-1 / D235, D242, D246. Read only: no create, edit or delete controls (AUD-2).
export default function AuditLogPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const urlFilters = useMemo(() => readFiltersFromSearch(searchParams), [searchParams])
  const urlKey = [
    urlFilters.action,
    urlFilters.entityType,
    urlFilters.driveId,
    urlFilters.from,
    urlFilters.to,
  ].join('|')

  const [draftState, setDraftState] = useState({
    key: urlKey,
    action: urlFilters.action,
    entityType: urlFilters.entityType,
    driveId: urlFilters.driveId,
    from: urlFilters.from,
    to: urlFilters.to,
  })
  if (draftState.key !== urlKey) {
    setDraftState({
      key: urlKey,
      action: urlFilters.action,
      entityType: urlFilters.entityType,
      driveId: urlFilters.driveId,
      from: urlFilters.from,
      to: urlFilters.to,
    })
  }
  const draft = draftState.key === urlKey ? draftState : {
    action: urlFilters.action,
    entityType: urlFilters.entityType,
    driveId: urlFilters.driveId,
    from: urlFilters.from,
    to: urlFilters.to,
  }

  const [dateError, setDateError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [selected, setSelected] = useState(null)

  function setDraft(updater) {
    setDraftState((current) => {
      const base = current.key === urlKey
        ? current
        : {
            key: urlKey,
            action: urlFilters.action,
            entityType: urlFilters.entityType,
            driveId: urlFilters.driveId,
            from: urlFilters.from,
            to: urlFilters.to,
          }
      const next = typeof updater === 'function' ? updater(base) : updater
      return { key: urlKey, ...next }
    })
  }

  const requestKey = [
    urlFilters.action,
    urlFilters.entityType,
    urlFilters.driveId,
    urlFilters.from,
    urlFilters.to,
    urlFilters.page,
    reloadKey,
  ].join('|')

  useEffect(() => {
    const controller = new AbortController()
    const params = {
      page: urlFilters.page,
      limit: PAGE_SIZE,
    }
    if (urlFilters.action) params.action = urlFilters.action
    if (urlFilters.entityType) params.entityType = urlFilters.entityType
    if (urlFilters.driveId) params.driveId = urlFilters.driveId
    if (urlFilters.from) params.from = urlFilters.from
    if (urlFilters.to) params.to = urlFilters.to

    listAudit(params, { signal: controller.signal })
      .then(({ items, meta }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, meta, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })

    return () => controller.abort()
  }, [urlFilters, requestKey])

  const loading = result.key !== requestKey
  const items = result.key === requestKey ? result.items : []
  const meta = result.key === requestKey ? result.meta : null
  const error = result.key === requestKey ? result.error : ''

  function replaceFilters(next, { page = 1 } = {}) {
    const params = buildSearchParams({ ...next, page })
    const query = params.toString()
    navigate(query ? `/audit?${query}` : '/audit', { replace: true })
  }

  function applyFilters(event) {
    event.preventDefault()
    if (draft.from && draft.to && draft.from > draft.to) {
      setDateError('from must not be after to')
      return
    }
    setDateError('')
    replaceFilters({
      action: draft.action.trim().toUpperCase().slice(0, 60),
      entityType: draft.entityType.trim().slice(0, 40),
      driveId: draft.driveId.trim(),
      from: draft.from,
      to: draft.to,
    })
  }

  function clearFilters() {
    setDateError('')
    setDraft({ action: '', entityType: '', driveId: '', from: '', to: '' })
    navigate('/audit', { replace: true })
  }

  function clearDrive() {
    const next = { ...draft, driveId: '' }
    setDraft(next)
    replaceFilters(next)
  }

  function changePage(nextPage) {
    replaceFilters(
      {
        action: urlFilters.action,
        entityType: urlFilters.entityType,
        driveId: urlFilters.driveId,
        from: urlFilters.from,
        to: urlFilters.to,
      },
      { page: nextPage }
    )
  }

  const columns = [
    {
      key: 'time',
      header: 'Time',
      render: (entry) => formatDateTime(entry.at),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (entry) =>
        entry.actor ? (
          <span className="break-words">
            {entry.actor.name}
            <span className="block text-xs text-gray-500">{entry.actor.role}</span>
          </span>
        ) : (
          'Deleted user'
        ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (entry) => (
        <span className="break-words">
          <span className="capitalize">{actionWords(entry.action)}</span>
          <span className="mt-0.5 block text-xs text-gray-500">{entry.action}</span>
        </span>
      ),
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (entry) => (
        <span className="break-words">
          {entry.entityType}
          <span className="mt-0.5 block text-xs text-gray-500">{entityIdTail(entry.entityId)}</span>
        </span>
      ),
    },
    {
      key: 'drive',
      header: 'Drive',
      render: (entry) =>
        entry.drive ? (
          <span className="break-words">
            {entry.drive.companyName || '-'}
            <span className="mt-0.5 block text-xs text-gray-500">{entry.drive.roleTitle || '-'}</span>
          </span>
        ) : (
          '-'
        ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (entry) => <span className="max-w-48 break-words whitespace-normal">{orDash(entry.reason)}</span>,
    },
    {
      key: 'details',
      header: 'Details',
      render: (entry) => (
        <Button size="sm" variant="secondary" onClick={() => setSelected(entry)}>
          Details
        </Button>
      ),
    },
  ]

  const roleNote = ROLE_NOTES[user?.role] || ''

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle={roleNote || undefined}
        actions={
          <Button
            variant="secondary"
            className="w-full md:w-auto"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Refresh
          </Button>
        }
      />

      <Card className="mb-4">
        <form onSubmit={applyFilters} className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Action"
            value={draft.action}
            maxLength={60}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                action: event.target.value.toUpperCase().slice(0, 60),
              }))
            }
            autoComplete="off"
          />
          <Input
            label="Entity type"
            value={draft.entityType}
            maxLength={40}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                entityType: event.target.value.slice(0, 40),
              }))
            }
            autoComplete="off"
          />
          <div className="min-w-0">
            <Input
              label="Drive id"
              value={draft.driveId}
              onChange={(event) => setDraft((current) => ({ ...current, driveId: event.target.value }))}
              autoComplete="off"
            />
            {draft.driveId ? (
              <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={clearDrive}>
                Clear
              </Button>
            ) : null}
          </div>
          <Input
            label="From"
            type="date"
            value={draft.from}
            onChange={(event) => {
              setDateError('')
              setDraft((current) => ({ ...current, from: event.target.value }))
            }}
          />
          <Input
            label="To"
            type="date"
            value={draft.to}
            onChange={(event) => {
              setDateError('')
              setDraft((current) => ({ ...current, to: event.target.value }))
            }}
            error={dateError || undefined}
          />
          <div className="flex flex-col gap-2 md:col-span-2 lg:col-span-1 lg:flex-row lg:items-end">
            <Button type="submit" className="w-full lg:w-auto">
              Apply filters
            </Button>
            <Button type="button" variant="secondary" className="w-full lg:w-auto" onClick={clearFilters}>
              Clear filters
            </Button>
          </div>
        </form>
      </Card>

      {loading && (
        <Card>
          <LoadingState text="Loading audit log..." />
        </Card>
      )}

      {!loading && error && (
        <Alert tone="error" title="Could not load the audit log" className="mb-4">
          <p>{error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full md:w-auto"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Alert>
      )}

      {!loading && !error && items.length === 0 && (
        <Card>
          <EmptyState title={EMPTY_MESSAGE} />
        </Card>
      )}

      {!loading && !error && items.length > 0 && (
        <Card>
          <div className="hidden md:block">
            <Table columns={columns} rows={items} rowKey={(entry) => entry.id} />
          </div>
          <ul className="space-y-3 md:hidden">
            {items.map((entry) => (
              <li key={entry.id}>
                <AuditCard entry={entry} onDetails={setSelected} />
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <Pagination
              page={meta?.page ?? urlFilters.page}
              limit={meta?.limit ?? PAGE_SIZE}
              total={meta?.total ?? 0}
              onPageChange={changePage}
              label="Audit log pagination"
            />
          </div>
        </Card>
      )}

      <AuditDetailsDialog entry={selected} onClose={() => setSelected(null)} />
    </>
  )
}
