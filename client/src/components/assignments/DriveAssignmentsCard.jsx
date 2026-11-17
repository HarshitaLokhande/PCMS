import { useEffect, useMemo, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listAssignments, listMyAssignments } from '../../api/assignments.js'
import { listCategories, listDepartments, listProgrammes } from '../../api/org.js'
import {
  assignedByLabel,
  canAssign,
  canChangeAssignment,
  functionLabel,
  groupAssignmentPage,
  managedByLabel,
  scopeSummary,
  showsManagedBy,
} from '../../utils/assignmentRights.js'
import {
  assignmentActiveLabel,
  assignmentActiveTone,
  assignmentFunctionTone,
} from '../../utils/statusTones.js'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Pagination,
  Table,
} from '../ui'
import AssignDialog from './AssignDialog.jsx'
import AssignmentActiveDialog from './AssignmentActiveDialog.jsx'
import EditAssignmentDialog from './EditAssignmentDialog.jsx'

const PAGE_SIZE = 20
const ORG_ROLES = new Set(['admin', 'po'])
const SECTION_ROLES = new Set(['admin', 'po', 'coordinator'])

function roleWords(role) {
  if (!role) return '-'
  return role.charAt(0).toUpperCase() + role.slice(1)
}

function FunctionBadges({ functions = [] }) {
  if (!functions.length) return <span className="text-sm text-gray-500">-</span>
  return (
    <ul className="flex max-w-xs flex-wrap gap-1.5">
      {functions.map((fn) => (
        <li key={fn}>
          <Badge tone={assignmentFunctionTone()}>{functionLabel(fn)}</Badge>
        </li>
      ))}
    </ul>
  )
}

function AssignmentActions({
  assignment,
  canChange,
  managedBy,
  onEdit,
  onActive,
  stacked = false,
  disabled = false,
}) {
  if (managedBy) {
    return <span className="text-sm break-words whitespace-normal text-gray-500">Managed by {managedBy}</span>
  }
  if (!canChange) return <span className="text-sm text-gray-500">-</span>

  const name = assignment.user?.name || 'person'
  const layout = stacked
    ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
    : 'flex w-32 flex-col gap-2'

  return (
    <div className={layout}>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => onEdit(assignment)}
        disabled={disabled}
        aria-label={`Edit assignment for ${name}`}
        className={stacked ? 'w-full sm:w-auto' : 'w-full'}
      >
        Edit
      </Button>
      <Button
        size="sm"
        variant={assignment.active ? 'danger' : 'secondary'}
        onClick={() => onActive(assignment)}
        disabled={disabled}
        aria-label={`${assignment.active ? 'Deactivate' : 'Reactivate'} assignment for ${name}`}
        className={stacked ? 'w-full sm:w-auto' : 'w-full'}
      >
        {assignment.active ? 'Deactivate' : 'Reactivate'}
      </Button>
    </div>
  )
}

function AssignmentCard({
  assignment,
  summary,
  assignedBy,
  canChange,
  managedBy,
  onEdit,
  onActive,
  actionsDisabled,
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium break-words text-gray-900">{assignment.user?.name || '-'}</p>
          <p className="text-sm text-gray-600">{roleWords(assignment.user?.role)}</p>
        </div>
        <Badge tone={assignmentActiveTone(assignment.active)}>
          {assignmentActiveLabel(assignment.active)}
        </Badge>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-3">
        <div>
          <dt className="text-sm text-gray-600">Functions</dt>
          <dd className="mt-0.5">
            <FunctionBadges functions={assignment.functions} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Scope</dt>
          <dd className="mt-0.5 text-base break-words text-gray-900">{summary}</dd>
        </div>
        <div>
          <dt className="sr-only">Assigned by</dt>
          <dd className="text-sm break-words text-gray-600">Assigned by {assignedBy}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <AssignmentActions
          assignment={assignment}
          canChange={canChange}
          managedBy={managedBy}
          onEdit={onEdit}
          onActive={onActive}
          stacked
          disabled={actionsDisabled}
        />
      </div>
    </Card>
  )
}

// D207 / D209: assignments for this drive. Admin, PO and coordinator; every drive status; read-only when Completed.
export default function DriveAssignmentsCard({ drive, user }) {
  const driveId = drive?.id
  const viewerId = user?.id ?? user?._id
  const visible = SECTION_ROLES.has(user?.role)
  const loadsOrg = ORG_ROLES.has(user?.role)
  const readOnly = drive?.status === 'Completed'

  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [mine, setMine] = useState({ key: null, assignment: null, error: '' })
  const [org, setOrg] = useState({ key: null, departments: [], categories: [], programmes: [], error: '' })
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')
  const [busyReload, setBusyReload] = useState(false)

  const listKey = `${driveId}|${page}|${reloadKey}`
  const mineKey = `${driveId}|mine`
  const orgKey = 'org'

  useEffect(() => {
    if (!driveId || !visible) return undefined
    const controller = new AbortController()
    listAssignments(
      { driveId, page, limit: PAGE_SIZE },
      { signal: controller.signal }
    )
      .then(({ items, meta }) => setResult({ key: listKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: listKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [driveId, visible, page, listKey])

  useEffect(() => {
    if (!driveId || user?.role !== 'coordinator') return undefined
    const controller = new AbortController()
    listMyAssignments({ signal: controller.signal })
      .then((items) => {
        const assignment =
          (items || []).find((row) => String(row.driveId) === String(driveId)) || null
        setMine({ key: mineKey, assignment, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setMine({ key: mineKey, assignment: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [driveId, user?.role, mineKey])

  useEffect(() => {
    if (!loadsOrg) return undefined
    const controller = new AbortController()
    Promise.all([
      listDepartments({ signal: controller.signal }),
      listCategories({ signal: controller.signal }),
      listProgrammes({}, { signal: controller.signal }),
    ])
      .then(([departments, categories, programmes]) => {
        setOrg({
          key: orgKey,
          departments: departments.items,
          categories: categories.items,
          programmes: programmes.items,
          error: '',
        })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setOrg({
          key: orgKey,
          departments: [],
          categories: [],
          programmes: [],
          error: `Organization names could not be loaded. ${errorMessage(error)}`,
        })
      })
    return () => controller.abort()
  }, [loadsOrg])

  const lookups = useMemo(() => {
    if (!loadsOrg || org.key !== orgKey) return null
    return {
      departments: new Map(org.departments.map((row) => [String(row._id), row.name])),
      categories: new Map(org.categories.map((row) => [String(row._id), row.name])),
      programmes: new Map(org.programmes.map((row) => [String(row._id), row.name])),
    }
  }, [loadsOrg, org])

  const myAssignmentForDrive = user?.role === 'coordinator' ? mine.assignment : null
  const showAssign = !readOnly && canAssign(user, drive, myAssignmentForDrive)

  const groups = useMemo(
    () => groupAssignmentPage(result.items, viewerId),
    [result.items, viewerId]
  )

  if (!visible) return null

  const loading = result.key !== listKey
  const mineLoading = user?.role === 'coordinator' && mine.key !== mineKey
  const pageLimit = result.meta?.limit ?? PAGE_SIZE
  const pageTotal = result.meta?.total ?? 0
  const showPageGroupNote = pageTotal > pageLimit

  function actionProps(assignment) {
    const canChange = !readOnly && canChangeAssignment(user, drive, assignment, myAssignmentForDrive)
    const managedBy =
      !canChange && showsManagedBy(user, drive, assignment, myAssignmentForDrive)
        ? managedByLabel(assignment)
        : null
    return { canChange, managedBy }
  }

  async function reloadSection() {
    setBusyReload(true)
    setReloadKey((value) => value + 1)
    if (user?.role === 'coordinator') {
      try {
        const items = await listMyAssignments()
        const assignment =
          (items || []).find((row) => String(row.driveId) === String(driveId)) || null
        setMine({ key: mineKey, assignment, error: '' })
      } catch (error) {
        setMine({ key: mineKey, assignment: null, error: errorMessage(error) })
      }
    }
    setBusyReload(false)
  }

  function openAssign() {
    setNotice('')
    setDialog({ type: 'assign' })
  }

  function openEdit(assignment) {
    setNotice('')
    setDialog({ type: 'edit', assignment })
  }

  function openActive(assignment) {
    setNotice('')
    setDialog({ type: 'active', assignment })
  }

  async function handleDone(message) {
    setDialog(null)
    setNotice(message)
    await reloadSection()
  }

  function handleReload() {
    return reloadSection()
  }

  const columns = [
    {
      key: 'person',
      header: 'Person',
      render: (row) => (
        <div className="w-44 whitespace-normal">
          <p className="font-medium break-words text-gray-900">{row.user?.name || '-'}</p>
          <p className="text-sm text-gray-600">{roleWords(row.user?.role)}</p>
        </div>
      ),
    },
    {
      key: 'functions',
      header: 'Functions',
      render: (row) => <FunctionBadges functions={row.functions} />,
    },
    {
      key: 'scope',
      header: 'Scope',
      render: (row) => (
        <p className="w-48 break-words whitespace-normal text-gray-900">
          {scopeSummary(row.scope, lookups)}
        </p>
      ),
    },
    {
      key: 'assignedBy',
      header: 'Assigned by',
      render: (row) => (
        <p className="w-36 break-words whitespace-normal text-gray-900">
          {assignedByLabel(row.assignedBy, viewerId)}
        </p>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={assignmentActiveTone(row.active)}>{assignmentActiveLabel(row.active)}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => {
        const { canChange, managedBy } = actionProps(row)
        return (
          <AssignmentActions
            assignment={row}
            canChange={canChange}
            managedBy={managedBy}
            onEdit={openEdit}
            onActive={openActive}
            disabled={busyReload || mineLoading}
          />
        )
      },
    },
  ]

  let body
  if (loading) {
    body = <LoadingState text="Loading assignments..." />
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load assignments">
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
    body = <EmptyState title="Nothing here yet" message="Assignments for this drive will show up here." />
  } else {
    body = (
      <div className="flex min-w-0 flex-col gap-4">
        <ul aria-label="Assignments" className="grid grid-cols-1 gap-6 md:hidden">
          {groups.map((group) => (
            <li key={group.key} className="min-w-0">
              <h3 className="mb-3 text-base font-semibold break-words text-gray-900">{group.title}</h3>
              <ul className="grid grid-cols-1 gap-4">
                {group.rows.map((row) => {
                  const { canChange, managedBy } = actionProps(row)
                  return (
                    <li key={row.id} className="min-w-0">
                      <AssignmentCard
                        assignment={row}
                        summary={scopeSummary(row.scope, lookups)}
                        assignedBy={assignedByLabel(row.assignedBy, viewerId)}
                        canChange={canChange}
                        managedBy={managedBy}
                        onEdit={openEdit}
                        onActive={openActive}
                        actionsDisabled={busyReload || mineLoading}
                      />
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ul>
        <div className="hidden min-w-0 md:block">
          <Table label="Assignments" columns={columns} groups={groups} rowKey="id" />
        </div>
        {showPageGroupNote && (
          <p className="text-sm break-words text-gray-600">Groups show the rows of this page only</p>
        )}
        <Pagination
          page={result.meta?.page ?? page}
          limit={pageLimit}
          total={pageTotal}
          onPageChange={setPage}
          label="Assignments pagination"
        />
      </div>
    )
  }

  return (
    <Card
      title="Assignments"
      actions={
        showAssign && (
          <Button
            onClick={openAssign}
            disabled={busyReload || mineLoading}
            className="w-full md:w-auto"
          >
            Assign
          </Button>
        )
      }
    >
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {mine.error && (
        <Alert tone="warning" className="mb-4">
          {mine.error}
        </Alert>
      )}
      {org.error && (
        <Alert tone="warning" className="mb-4">
          {org.error}
        </Alert>
      )}
      {body}

      {dialog?.type === 'assign' && (
        <AssignDialog
          key="assign"
          driveId={driveId}
          user={user}
          myAssignmentForDrive={myAssignmentForDrive}
          org={loadsOrg ? org : null}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
      {dialog?.type === 'edit' && (
        <EditAssignmentDialog
          key={`edit-${dialog.assignment.id}`}
          assignment={dialog.assignment}
          user={user}
          myAssignmentForDrive={myAssignmentForDrive}
          org={loadsOrg ? org : null}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
      {dialog?.type === 'active' && (
        <AssignmentActiveDialog
          key={`active-${dialog.assignment.id}`}
          assignment={dialog.assignment}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
    </Card>
  )
}
