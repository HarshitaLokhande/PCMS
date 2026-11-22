import { useEffect, useMemo, useState } from 'react'
import { listCategories, listDepartments } from '../api/org.js'
import { errorMessage } from '../api/client.js'
import { createUser, listUsers, updateUser } from '../api/users.js'
import ActiveAccountDialog from '../components/accounts/ActiveAccountDialog.jsx'
import CreateAccountDialog from '../components/accounts/CreateAccountDialog.jsx'
import EditAccountDialog from '../components/accounts/EditAccountDialog.jsx'
import ActiveStatusBadge from '../components/org/ActiveStatusBadge.jsx'
import {
  ACTIVE_FILTER_OPTIONS,
  PAGE_SIZE,
  SEARCH_DEBOUNCE_MS,
  SEARCH_MAX,
  canManageRow,
  nameById,
  roleOptionsFor,
} from '../components/accounts/accountHelpers.js'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
  Table,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { roleLabel } from '../utils/roles.js'

const TITLE = 'Staff accounts'
const SUBTITLE = 'Students register themselves and are managed on the Students page.'
const EMPTY_MESSAGE = 'Nothing here yet'
const NO_DEPARTMENT_NOTE =
  'Your account has no department, so no accounts can be listed or created'

export default function AccountsPage() {
  const { user } = useAuth()
  const isPo = user?.role === 'po'
  const poHasNoDepartment = isPo && !user?.departmentId
  const roleOptions = useMemo(() => roleOptionsFor(user?.role), [user?.role])
  const defaultRole = roleOptions.some((option) => option.value === 'coordinator')
    ? 'coordinator'
    : (roleOptions[0]?.value ?? 'coordinator')

  const [roleFilter, setRoleFilter] = useState(defaultRole)
  const [activeFilter, setActiveFilter] = useState('')
  const [searchText, setSearchText] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [org, setOrg] = useState({ departments: [], categories: [], error: '' })
  const [createOpen, setCreateOpen] = useState(false)
  const [editAccount, setEditAccount] = useState(null)
  const [activeAccount, setActiveAccount] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setAppliedSearch(searchText.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([listDepartments(options), listCategories(options)])
      .then(([departments, categories]) => {
        if (controller.signal.aborted) return
        setOrg({
          departments: departments.items ?? [],
          categories: categories.items ?? [],
          error: '',
        })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setOrg({
          departments: [],
          categories: [],
          error: `Could not load departments and categories. ${errorMessage(error)}`,
        })
      })
    return () => controller.abort()
  }, [])

  const filters = useMemo(
    () => ({
      role: roleFilter || defaultRole,
      active: activeFilter,
      q: appliedSearch,
    }),
    [roleFilter, activeFilter, appliedSearch, defaultRole]
  )
  const filterKey = JSON.stringify(filters)

  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    const params = {
      role: filters.role,
      page,
      limit: PAGE_SIZE,
    }
    if (filters.active !== '') params.active = filters.active
    if (filters.q) params.q = filters.q

    listUsers(params, { signal: controller.signal })
      .then(({ items, meta }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, meta, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [filters, page, requestKey])

  const loading = result.key !== requestKey

  function reload() {
    setReloadKey((key) => key + 1)
  }

  function openCreate() {
    if (poHasNoDepartment) return
    setNotice('')
    setCreateOpen(true)
  }

  function openEdit(account) {
    setNotice('')
    setEditAccount(account)
  }

  function openActive(account) {
    setNotice('')
    setActiveAccount(account)
  }

  function handleDone(message) {
    setCreateOpen(false)
    setEditAccount(null)
    setActiveAccount(null)
    setNotice(message)
    reload()
  }

  const columns = [
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <div className="w-56 whitespace-normal md:w-64">
          <p className="font-medium break-words text-gray-900">{row.name || '-'}</p>
          <p className="text-sm break-all text-gray-600">{row.email || '-'}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <Badge tone="blue">{roleLabel(row.role)}</Badge>,
    },
    {
      key: 'department',
      header: 'Department',
      render: (row) => (
        <p className="w-40 whitespace-normal break-words text-gray-900">
          {nameById(org.departments, row.departmentId)}
        </p>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => (
        <p className="w-36 whitespace-normal break-words text-gray-900">
          {nameById(org.categories, row.categoryId)}
        </p>
      ),
    },
    {
      key: 'active',
      header: 'Status',
      render: (row) => <ActiveStatusBadge active={row.active} />,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (row) => {
        if (!canManageRow(user, row)) return null
        return (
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
        )
      },
    },
  ]

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading accounts..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load accounts">
        <p>{result.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 min-h-10 w-full md:w-auto" onClick={reload}>
          Retry
        </Button>
      </Alert>
    )
  } else if (result.items.length === 0) {
    body = (
      <Card>
        <EmptyState
          title={EMPTY_MESSAGE}
          message={poHasNoDepartment ? NO_DEPARTMENT_NOTE : undefined}
        />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul aria-label="Staff accounts" className="grid grid-cols-1 gap-4 md:hidden">
          {result.items.map((row) => (
            <li key={row._id} className="min-w-0">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium break-words text-gray-900">{row.name || '-'}</p>
                    <p className="text-sm break-all text-gray-600">{row.email || '-'}</p>
                  </div>
                  <ActiveStatusBadge active={row.active} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge tone="blue">{roleLabel(row.role)}</Badge>
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-2 text-sm text-gray-700">
                  <div>
                    <dt className="font-medium text-gray-900">Department</dt>
                    <dd className="break-words">{nameById(org.departments, row.departmentId)}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-gray-900">Category</dt>
                    <dd className="break-words">{nameById(org.categories, row.categoryId)}</dd>
                  </div>
                </dl>
                {canManageRow(user, row) && (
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
          <Table label="Staff accounts" columns={columns} rows={result.items} rowKey="_id" />
        </div>
        <Pagination
          page={result.meta?.page ?? page}
          limit={result.meta?.limit ?? PAGE_SIZE}
          total={result.meta?.total ?? 0}
          onPageChange={(next) => setPageState({ filterKey, page: next })}
          label="Accounts pagination"
        />
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle={SUBTITLE}
        actions={
          <Button
            onClick={openCreate}
            disabled={poHasNoDepartment}
            className="w-full md:w-auto"
          >
            Create account
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        {org.error && (
          <Alert tone="error" title="Organization lists">
            <p>{org.error}</p>
          </Alert>
        )}
        {notice && <Alert tone="success">{notice}</Alert>}

        <Card>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Select
              label="Role"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              options={roleOptions}
              disabled={poHasNoDepartment}
            />
            <Select
              label="Status"
              value={activeFilter}
              onChange={(event) => setActiveFilter(event.target.value)}
              options={ACTIVE_FILTER_OPTIONS}
              disabled={poHasNoDepartment}
            />
            <Input
              label="Search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value.slice(0, SEARCH_MAX))}
              maxLength={SEARCH_MAX}
              placeholder="Name or email"
              autoComplete="off"
              disabled={poHasNoDepartment}
            />
          </div>
        </Card>

        {body}
      </div>

      {createOpen && !poHasNoDepartment && (
        <CreateAccountDialog
          user={user}
          departments={org.departments}
          categories={org.categories}
          onCreate={createUser}
          onClose={() => setCreateOpen(false)}
          onDone={handleDone}
          onReload={reload}
        />
      )}

      {editAccount && (
        <EditAccountDialog
          key={editAccount._id}
          account={editAccount}
          user={user}
          departments={org.departments}
          categories={org.categories}
          onUpdate={updateUser}
          onClose={() => setEditAccount(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}

      {activeAccount && (
        <ActiveAccountDialog
          key={activeAccount._id}
          account={activeAccount}
          onConfirm={(body) => updateUser(activeAccount._id, body)}
          onClose={() => setActiveAccount(null)}
          onDone={handleDone}
          onReload={reload}
        />
      )}
    </>
  )
}
