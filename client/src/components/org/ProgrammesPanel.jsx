import { useEffect, useMemo, useState } from 'react'
import {
  createProgramme,
  listCategories,
  listDepartments,
  listProgrammes,
  updateProgramme,
} from '../../api/org.js'
import { errorMessage } from '../../api/client.js'
import { useAuth } from '../../hooks/useAuth.js'
import {
  Alert,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Select,
  Table,
} from '../ui'
import ActiveConfirmDialog from './ActiveConfirmDialog.jsx'
import ActiveStatusBadge from './ActiveStatusBadge.jsx'
import ProgrammeFormDialog from './ProgrammeFormDialog.jsx'

const EMPTY_MESSAGE = 'Nothing here yet'
const sameId = (a, b) => a != null && b != null && String(a) === String(b)

const ACTIVE_FILTER_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
]

function nameById(items, id) {
  return items.find((row) => sameId(row._id, id))?.name || '-'
}

export default function ProgrammesPanel({ refreshKey = 0 }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const isPo = user?.role === 'po'
  const poDepartmentId = user?.departmentId ? String(user.departmentId) : ''
  const canAdd = isAdmin || (isPo && Boolean(poDepartmentId))

  const [departmentFilter, setDepartmentFilter] = useState('')
  const [activeFilter, setActiveFilter] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [lookups, setLookups] = useState({ key: null, departments: [], categories: [], error: '' })
  const [result, setResult] = useState({ key: null, items: [], error: '' })
  const [dialog, setDialog] = useState(null)
  const [activeDialog, setActiveDialog] = useState(null)
  const [notice, setNotice] = useState('')

  const requestKey = `${reloadKey}|${refreshKey}`

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      listDepartments({ signal: controller.signal }),
      listCategories({ signal: controller.signal }),
    ])
      .then(([departments, categories]) => {
        if (controller.signal.aborted) return
        setLookups({
          key: requestKey,
          departments: departments.items,
          categories: categories.items,
          error: '',
        })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLookups({ key: requestKey, departments: [], categories: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [requestKey])

  useEffect(() => {
    const controller = new AbortController()
    listProgrammes({}, { signal: controller.signal })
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

  const loading = result.key !== requestKey || lookups.key !== requestKey

  const departmentOptions = useMemo(
    () => [
      { value: '', label: 'All departments' },
      ...lookups.departments.map((row) => ({ value: String(row._id), label: row.name })),
    ],
    [lookups.departments]
  )

  const filtered = useMemo(() => {
    return result.items.filter((row) => {
      if (departmentFilter && !sameId(row.departmentId, departmentFilter)) return false
      if (activeFilter === 'true' && row.active !== true) return false
      if (activeFilter === 'false' && row.active !== false) return false
      return true
    })
  }, [result.items, departmentFilter, activeFilter])

  function canManage(row) {
    if (isAdmin) return true
    if (isPo && poDepartmentId && sameId(row.departmentId, poDepartmentId)) return true
    return false
  }

  function reload() {
    setReloadKey((key) => key + 1)
  }

  function openAdd() {
    setNotice('')
    setDialog({ programme: null })
  }

  function openEdit(programme) {
    setNotice('')
    setDialog({ programme })
  }

  function openActive(programme) {
    setNotice('')
    setActiveDialog(programme)
  }

  function handleDone(message) {
    setDialog(null)
    setActiveDialog(null)
    setNotice(message)
    reload()
  }

  function ActionButtons({ programme, stacked = false }) {
    if (!canManage(programme)) return stacked ? null : <span className="text-sm text-gray-500">-</span>
    const layout = stacked
      ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
      : 'flex w-40 flex-col gap-2'
    return (
      <div className={layout}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => openEdit(programme)}
          aria-label={`Edit ${programme.name}`}
          className={stacked ? 'w-full sm:w-auto' : 'w-full'}
        >
          Edit
        </Button>
        <Button
          variant={programme.active ? 'danger' : 'secondary'}
          size="sm"
          onClick={() => openActive(programme)}
          aria-label={programme.active ? `Deactivate ${programme.name}` : `Reactivate ${programme.name}`}
          className={stacked ? 'w-full sm:w-auto' : 'w-full'}
        >
          {programme.active ? 'Deactivate' : 'Reactivate'}
        </Button>
      </div>
    )
  }

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <p className="w-40 font-medium break-words whitespace-normal text-gray-900 lg:w-48">{row.name}</p>
      ),
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (
        <p className="w-36 break-words whitespace-normal text-gray-900">
          {nameById(lookups.departments, row.departmentId)}
        </p>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => (
        <p className="w-28 break-words whitespace-normal text-gray-900">
          {nameById(lookups.categories, row.categoryId)}
        </p>
      ),
    },
    {
      key: 'duration',
      header: 'Duration',
      render: (row) => <span className="text-gray-900">{row.durationSemesters}</span>,
    },
    {
      key: 'placement',
      header: 'Placement after',
      render: (row) => <span className="text-gray-900">{row.placementStartsAfterSemester}</span>,
    },
    {
      key: 'active',
      header: 'Status',
      render: (row) => <ActiveStatusBadge active={row.active} />,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (row) => <ActionButtons programme={row} />,
    },
  ]

  const loadError = result.error || lookups.error

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading programmes..." />
      </Card>
    )
  } else if (loadError) {
    body = (
      <Alert tone="error" title="Could not load programmes">
        <p>{loadError}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={reload}>
          Retry
        </Button>
      </Alert>
    )
  } else if (filtered.length === 0) {
    body = (
      <Card>
        <EmptyState title={EMPTY_MESSAGE} />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Programmes" className="grid grid-cols-1 gap-4 md:hidden">
          {filtered.map((row) => (
            <li key={row._id} className="min-w-0">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 font-medium break-words text-gray-900">{row.name}</p>
                  <ActiveStatusBadge active={row.active} />
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
                  <div className="min-w-0">
                    <dt className="text-gray-600">Department</dt>
                    <dd className="break-words text-gray-900">
                      {nameById(lookups.departments, row.departmentId)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-gray-600">Category</dt>
                    <dd className="break-words text-gray-900">
                      {nameById(lookups.categories, row.categoryId)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-gray-600">Duration (semesters)</dt>
                    <dd className="text-gray-900">{row.durationSemesters}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-gray-600">Placement starts after</dt>
                    <dd className="text-gray-900">{row.placementStartsAfterSemester}</dd>
                  </div>
                </dl>
                <div className="mt-4">
                  <ActionButtons programme={row} stacked />
                </div>
              </Card>
            </li>
          ))}
        </ul>
        <div className="hidden md:block">
          <Table label="Programmes" columns={columns} rows={filtered} rowKey="_id" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:max-w-xl">
          <Select
            label="Department"
            options={departmentOptions}
            value={departmentFilter}
            onChange={(event) => setDepartmentFilter(event.target.value)}
          />
          <Select
            label="Status"
            options={ACTIVE_FILTER_OPTIONS}
            value={activeFilter}
            onChange={(event) => setActiveFilter(event.target.value)}
          />
        </div>
        {canAdd && (
          <Button onClick={openAdd} className="w-full sm:w-auto">
            Add programme
          </Button>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {body}

      {dialog && (
        <ProgrammeFormDialog
          key={dialog.programme?._id ?? 'new'}
          programme={dialog.programme}
          departments={lookups.departments}
          categories={lookups.categories}
          user={user}
          onCreate={createProgramme}
          onUpdate={updateProgramme}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}

      {activeDialog && (
        <ActiveConfirmDialog
          key={activeDialog._id}
          title={activeDialog.active ? 'Deactivate programme' : 'Reactivate programme'}
          name={activeDialog.name}
          activating={!activeDialog.active}
          onConfirm={(body) => updateProgramme(activeDialog._id, body)}
          onClose={() => setActiveDialog(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}
    </div>
  )
}
