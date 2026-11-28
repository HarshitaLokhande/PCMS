import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ApiError, errorMessage } from '../api/client.js'
import { getDriveDetail, getOverview, getWorkload, listDrives } from '../api/analytics.js'
import { listSessions } from '../api/sessions.js'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Table,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { CHART_AXIS_MUTED, CHART_GRID, CHART_SERIES } from '../utils/chartColors.js'
import { formatDateTime } from '../utils/dates.js'
import { driveLevelLabel } from '../utils/driveText.js'
import { driveStatusLabel, driveStatusTone } from '../utils/statusTones.js'

const TITLE = 'Analytics'
const EMPTY_MESSAGE = 'Nothing here yet'
const PAGE_SIZE = 20
const COMPANY_CHART_LIMIT = 10
const SERIES_A = CHART_SERIES[0]
const SERIES_B = CHART_SERIES[1]
const AXIS_TICK = { fontSize: 11, fill: CHART_AXIS_MUTED }

const OVERVIEW_ROLES = new Set(['admin', 'po'])
const WORKLOAD_ROLES = new Set(['admin', 'po'])
const DRIVE_PROGRESS_ROLES = new Set(['admin', 'po', 'coordinator'])

const DRIVE_STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  ...['Open', 'Closed', 'InProgress', 'Completed'].map((status) => ({
    value: status,
    label: driveStatusLabel(status),
  })),
]

const orDash = (value) => (value === null || value === undefined || value === '' ? '-' : value)

function formatLpa(value) {
  if (value === null || value === undefined) return '-'
  return `${value} LPA`
}

function formatPercent(value) {
  if (value === null || value === undefined) return '-'
  const number = Number(value)
  if (!Number.isFinite(number)) return '-'
  return `${number.toFixed(1)}%`
}

function shortLabel(text, max = 10) {
  const value = String(text ?? '')
  if (value.length <= max) return value
  return `${value.slice(0, max - 1)}…`
}

function StatCard({ label, value }) {
  return (
    <Card className="border-l-4 border-l-accent-400 p-4 md:p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold break-words text-accent-600">{value}</p>
    </Card>
  )
}

function ChartBlock({ title, note, data, bars, tableColumns, tableRows, allowDecimals = false }) {
  const hasData = Array.isArray(data) && data.length > 0

  return (
    <Card title={title}>
      {note && <p className="mb-3 text-sm text-gray-600">{note}</p>}
      {!hasData ? (
        <EmptyState title={EMPTY_MESSAGE} />
      ) : (
        <>
          <div className="h-[260px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
                <XAxis
                  dataKey="label"
                  tick={AXIS_TICK}
                  interval={0}
                  tickFormatter={(value) => shortLabel(value)}
                />
                <YAxis allowDecimals={allowDecimals} tick={AXIS_TICK} width={36} />
                <Tooltip />
                {bars.map((bar) => (
                  <Bar key={bar.dataKey} dataKey={bar.dataKey} name={bar.name} fill={bar.fill} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 min-w-0">
            <Table
              columns={tableColumns}
              rows={tableRows}
              rowKey={(row) => row.id ?? row.departmentId ?? row.companyId ?? row.batch ?? row.label}
            />
          </div>
        </>
      )}
    </Card>
  )
}

function batchesFromEligible(sessions, sessionId) {
  const selected = sessions.find((session) => String(session._id) === String(sessionId))
  return [...(selected?.eligibleBatches ?? [])]
    .sort((a, b) => a - b)
    .map((year) => ({ value: String(year), label: String(year) }))
}

function batchesFromByBatch(byBatch) {
  return [...(byBatch ?? [])]
    .map((row) => Number(row.batch))
    .filter((year) => Number.isFinite(year))
    .sort((a, b) => a - b)
    .map((year) => ({ value: String(year), label: String(year) }))
}

function OverviewSection({
  role,
  reloadKey,
  sessions,
  sessionsFailed,
  sessionId,
  onSessionIdChange,
}) {
  const [batch, setBatch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [filterOptions, setFilterOptions] = useState({ departments: [], batchesFromOverview: [] })
  const [state, setState] = useState({ key: null, data: null, error: '' })

  const requestKey = `${sessionId}|${batch}|${departmentId}|${reloadKey}`
  const isAdmin = role === 'admin'

  useEffect(() => {
    const controller = new AbortController()
    const params = {}
    if (sessionId) params.sessionId = sessionId
    if (batch) params.batch = Number(batch)
    if (departmentId) params.departmentId = departmentId

    getOverview(params, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        if (!batch && !departmentId) {
          setFilterOptions({
            departments: (data?.byDepartment ?? []).map((row) => ({
              value: String(row.departmentId),
              label: row.name || String(row.departmentId),
            })),
            batchesFromOverview: batchesFromByBatch(data?.byBatch),
          })
        }
        setState({ key: requestKey, data, error: '' })
        if (!sessionId && data?.session?.id) {
          onSessionIdChange(String(data.session.id))
        }
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setState({ key: requestKey, data: null, error: errorMessage(error) })
      })

    return () => controller.abort()
  }, [sessionId, batch, departmentId, reloadKey, requestKey, onSessionIdChange])

  const loading = state.key !== requestKey
  const data = state.key === requestKey ? state.data : null
  const error = state.key === requestKey ? state.error : ''

  const listedSessionOptions = sessions.map((session) => ({
    value: String(session._id),
    label: session.name,
  }))
  const sessionMissingFromList =
    Boolean(sessionId) &&
    data?.session?.id &&
    String(data.session.id) === String(sessionId) &&
    !listedSessionOptions.some((option) => option.value === String(sessionId))
  const sessionOptions = sessionMissingFromList
    ? [{ value: String(data.session.id), label: data.session.name }, ...listedSessionOptions]
    : listedSessionOptions

  const batchChoices = sessionsFailed
    ? filterOptions.batchesFromOverview.length > 0
      ? filterOptions.batchesFromOverview
      : batchesFromByBatch(data?.byBatch)
    : batchesFromEligible(sessions, sessionId)
  const batchOptions = [{ value: '', label: 'All batches' }, ...batchChoices]
  const departmentOptions = [{ value: '', label: 'All departments' }, ...filterOptions.departments]

  const totals = data?.totals
  const byDepartment = data?.byDepartment ?? []
  const byBatch = data?.byBatch ?? []
  const byCompany = data?.byCompany ?? []
  const companyChartRows = byCompany.slice(0, COMPANY_CHART_LIMIT)
  const funnel = data?.funnel

  const departmentChart = byDepartment.map((row) => ({
    id: row.departmentId,
    label: row.name || 'Dept',
    agreed: row.agreed,
    placed: row.placed,
  }))
  const batchChart = byBatch.map((row) => ({
    id: String(row.batch),
    label: String(row.batch),
    placementPercent: row.placementPercent,
  }))
  const companyChart = companyChartRows.map((row) => ({
    id: row.companyId,
    label: row.companyName || 'Company',
    offers: row.offers,
    students: row.students,
  }))
  const funnelRows = funnel
    ? [
        { id: 'applied', label: 'Applied', count: funnel.applied },
        { id: 'shortlisted', label: 'Shortlisted', count: funnel.shortlisted },
        { id: 'interviewed', label: 'Interviewed', count: funnel.interviewed },
        { id: 'selected', label: 'Selected', count: funnel.selected },
      ]
    : []
  const funnelChart = funnelRows.some((row) => row.count > 0) ? funnelRows : []

  function handleSessionChange(event) {
    onSessionIdChange(event.target.value)
    setBatch('')
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Select
          label="Session"
          value={sessionId}
          onChange={handleSessionChange}
          options={sessionOptions}
          placeholder={sessionId ? undefined : 'Select a session'}
        />
        <Select
          label="Batch"
          value={batch}
          onChange={(event) => setBatch(event.target.value)}
          options={batchOptions}
        />
        {isAdmin && (
          <Select
            label="Department"
            value={departmentId}
            onChange={(event) => setDepartmentId(event.target.value)}
            options={departmentOptions}
          />
        )}
      </div>

      {sessionsFailed && (
        <Alert tone="warning">
          <p>Session list could not be loaded. Batch years are taken from the overview figures.</p>
        </Alert>
      )}

      {loading && (
        <Card>
          <LoadingState text="Loading analytics..." />
        </Card>
      )}

      {!loading && error && (
        <Alert tone="error" title="Could not load analytics">
          <p>{error}</p>
        </Alert>
      )}

      {!loading && !error && data?.session == null && (
        <Alert tone="info" title="No active session">
          <p>There is no active session yet</p>
        </Alert>
      )}

      {!loading && !error && data?.session != null && (
        <>
          <p className="text-sm text-gray-600">Session: {data.session.name}</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Students who agreed" value={orDash(totals?.agreed)} />
            <StatCard label="Placed" value={orDash(totals?.placed)} />
            <StatCard label="Placement percent" value={formatPercent(totals?.placementPercent)} />
            <StatCard label="With package" value={orDash(totals?.withPackage)} />
            <StatCard label="Average package" value={formatLpa(totals?.averageLpa)} />
            <StatCard label="Median package" value={formatLpa(totals?.medianLpa)} />
            <StatCard label="Maximum package" value={formatLpa(totals?.maxLpa)} />
          </div>

          <div className="space-y-4">
            <ChartBlock
              title="By department"
              data={departmentChart}
              bars={[
                { dataKey: 'agreed', name: 'Agreed', fill: SERIES_A },
                { dataKey: 'placed', name: 'Placed', fill: SERIES_B },
              ]}
              tableColumns={[
                {
                  key: 'name',
                  header: 'Name',
                  render: (row) => <span className="break-words">{row.name || '-'}</span>,
                },
                { key: 'agreed', header: 'Agreed', render: (row) => row.agreed },
                { key: 'placed', header: 'Placed', render: (row) => row.placed },
                {
                  key: 'percent',
                  header: 'Percent',
                  render: (row) => formatPercent(row.placementPercent),
                },
                {
                  key: 'avg',
                  header: 'Average package',
                  render: (row) => formatLpa(row.averageLpa),
                },
              ]}
              tableRows={byDepartment}
            />

            <ChartBlock
              title="By batch"
              data={batchChart}
              allowDecimals
              bars={[{ dataKey: 'placementPercent', name: 'Placement %', fill: SERIES_A }]}
              tableColumns={[
                { key: 'batch', header: 'Batch', render: (row) => row.batch },
                { key: 'agreed', header: 'Agreed', render: (row) => row.agreed },
                { key: 'placed', header: 'Placed', render: (row) => row.placed },
                {
                  key: 'percent',
                  header: 'Percent',
                  render: (row) => formatPercent(row.placementPercent),
                },
                {
                  key: 'avg',
                  header: 'Average package',
                  render: (row) => formatLpa(row.averageLpa),
                },
              ]}
              tableRows={byBatch}
            />

            <ChartBlock
              title="By company"
              note={
                byCompany.length > 0
                  ? `Chart shows at most the first ${COMPANY_CHART_LIMIT} companies.`
                  : undefined
              }
              data={companyChart}
              bars={[
                { dataKey: 'offers', name: 'Offers', fill: SERIES_A },
                { dataKey: 'students', name: 'Students', fill: SERIES_B },
              ]}
              tableColumns={[
                {
                  key: 'company',
                  header: 'Company',
                  render: (row) => <span className="break-words">{row.companyName || '-'}</span>,
                },
                { key: 'drives', header: 'Drives', render: (row) => row.drives },
                { key: 'offers', header: 'Offers', render: (row) => row.offers },
                { key: 'students', header: 'Students', render: (row) => row.students },
                {
                  key: 'avg',
                  header: 'Average package',
                  render: (row) => formatLpa(row.averageLpa),
                },
              ]}
              tableRows={byCompany}
            />

            <ChartBlock
              title="Funnel"
              data={funnelChart}
              bars={[{ dataKey: 'count', name: 'Applications', fill: SERIES_A }]}
              tableColumns={[
                { key: 'stage', header: 'Stage', render: (row) => row.label },
                { key: 'count', header: 'Count', render: (row) => row.count },
              ]}
              tableRows={funnelRows}
            />
          </div>
        </>
      )}
    </div>
  )
}

function DriveFunnelBars({ counts }) {
  const rows = [
    { label: 'Applied', count: counts?.applied ?? 0 },
    { label: 'Shortlisted', count: counts?.shortlisted ?? 0 },
    { label: 'Interviewed', count: counts?.interviewed ?? 0 },
    { label: 'Selected', count: counts?.selected ?? 0 },
  ]
  const hasData = rows.some((row) => row.count > 0)
  if (!hasData) return <EmptyState title={EMPTY_MESSAGE} />

  return (
    <div className="h-[260px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
          <XAxis dataKey="label" tick={AXIS_TICK} interval={0} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} width={36} />
          <Tooltip />
          <Bar dataKey="count" name="Count" fill={SERIES_A} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function DriveDetailDialog({ driveId, onClose }) {
  const [state, setState] = useState({ key: null, detail: null, error: '' })

  useEffect(() => {
    if (!driveId) return undefined
    const controller = new AbortController()
    getDriveDetail(driveId, { signal: controller.signal })
      .then((detail) => {
        if (controller.signal.aborted) return
        setState({ key: driveId, detail, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        const message =
          error instanceof ApiError && (error.status === 403 || error.status === 404)
            ? error.message
            : errorMessage(error)
        setState({ key: driveId, detail: null, error: message })
      })
    return () => controller.abort()
  }, [driveId])

  const loading = Boolean(driveId) && state.key !== driveId
  const detail = state.key === driveId ? state.detail : null
  const error = state.key === driveId ? state.error : ''
  const eligibleLabel =
    detail?.eligible === null && detail?.truncated === true
      ? 'Too many to count'
      : orDash(detail?.eligible)

  return (
    <Modal
      open={Boolean(driveId)}
      onClose={onClose}
      title={detail ? `${detail.companyName || 'Drive'} · ${detail.roleTitle || '-'}` : 'Drive details'}
      footer={
        <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
          Close
        </Button>
      }
    >
      {loading && <LoadingState text="Loading drive details..." />}
      {!loading && error && (
        <Alert tone="error" title="Could not load details">
          <p>{error}</p>
        </Alert>
      )}
      {!loading && !error && detail && (
        <div className="space-y-4">
          <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-gray-600">Applied</dt>
              <dd className="text-gray-900">{detail.counts?.applied ?? 0}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Shortlisted</dt>
              <dd className="text-gray-900">{detail.counts?.shortlisted ?? 0}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Interviewed</dt>
              <dd className="text-gray-900">{detail.counts?.interviewed ?? 0}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Selected</dt>
              <dd className="text-gray-900">{detail.counts?.selected ?? 0}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Offers</dt>
              <dd className="text-gray-900">{detail.counts?.offers ?? 0}</dd>
            </div>
            <div>
              <dt className="text-gray-600">Accepted</dt>
              <dd className="text-gray-900">{detail.counts?.accepted ?? 0}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-gray-600">Eligible students in your scope</dt>
              <dd className="text-gray-900">{eligibleLabel}</dd>
            </div>
          </dl>
          <DriveFunnelBars counts={detail.counts} />
        </div>
      )}
    </Modal>
  )
}

function DriveProgressSection({ reloadKey, sessionId }) {
  const [status, setStatus] = useState('')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [detailId, setDetailId] = useState(null)

  const filterKey = `${sessionId ?? ''}|${status}`
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    const params = { page, limit: PAGE_SIZE }
    if (status) params.status = status
    if (sessionId) params.sessionId = sessionId
    listDrives(params, { signal: controller.signal })
      .then(({ items, meta }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, meta, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [status, sessionId, page, reloadKey, requestKey])

  const loading = result.key !== requestKey
  const items = result.key === requestKey ? result.items : []
  const meta = result.key === requestKey ? result.meta : null
  const error = result.key === requestKey ? result.error : ''

  const columns = [
    {
      key: 'company',
      header: 'Company',
      render: (row) => <span className="break-words font-medium">{row.companyName || '-'}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <span className="break-words">{row.roleTitle || '-'}</span>,
    },
    {
      key: 'level',
      header: 'Level',
      render: (row) => <Badge>{driveLevelLabel(row.level)}</Badge>,
    },
    {
      key: 'dream',
      header: 'Dream',
      render: (row) => (row.isDream ? <Badge tone="amber">Dream</Badge> : '-'),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={driveStatusTone(row.status)}>{driveStatusLabel(row.status)}</Badge>
      ),
    },
    {
      key: 'closes',
      header: 'Registration closes',
      render: (row) => formatDateTime(row.registrationClosesAt),
    },
    { key: 'applied', header: 'Applied', render: (row) => row.counts?.applied ?? 0 },
    { key: 'shortlisted', header: 'Shortlisted', render: (row) => row.counts?.shortlisted ?? 0 },
    { key: 'interviewed', header: 'Interviewed', render: (row) => row.counts?.interviewed ?? 0 },
    { key: 'selected', header: 'Selected', render: (row) => row.counts?.selected ?? 0 },
    { key: 'offers', header: 'Offers', render: (row) => row.counts?.offers ?? 0 },
    { key: 'accepted', header: 'Accepted', render: (row) => row.counts?.accepted ?? 0 },
    {
      key: 'details',
      header: 'Details',
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setDetailId(row.driveId)}
          aria-label={`Details for ${row.companyName || 'drive'}`}
        >
          Details
        </Button>
      ),
    },
  ]

  return (
    <Card title="Drive progress">
      <div className="mb-4 max-w-sm">
        <Select
          label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          options={DRIVE_STATUS_OPTIONS}
        />
      </div>

      {loading && <LoadingState text="Loading drive progress..." />}

      {!loading && error && (
        <Alert tone="error" title="Could not load drive progress">
          <p>{error}</p>
        </Alert>
      )}

      {!loading && !error && items.length === 0 && <EmptyState title={EMPTY_MESSAGE} />}

      {!loading && !error && items.length > 0 && (
        <>
          <div className="hidden md:block">
            <Table columns={columns} rows={items} rowKey={(row) => row.driveId} />
          </div>
          <ul className="space-y-3 md:hidden">
            {items.map((row) => (
              <li key={row.driveId}>
                <Card className="p-4 md:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium break-words text-gray-900">{row.companyName || '-'}</p>
                      <p className="text-sm break-words text-gray-700">{row.roleTitle || '-'}</p>
                    </div>
                    <Badge tone={driveStatusTone(row.status)}>{driveStatusLabel(row.status)}</Badge>
                  </div>
                  <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
                    <div>
                      <dt className="text-gray-600">Level</dt>
                      <dd>
                        <Badge>{driveLevelLabel(row.level)}</Badge>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Dream</dt>
                      <dd>{row.isDream ? <Badge tone="amber">Dream</Badge> : '-'}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Registration closes</dt>
                      <dd>{formatDateTime(row.registrationClosesAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Applied</dt>
                      <dd>{row.counts?.applied ?? 0}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Shortlisted</dt>
                      <dd>{row.counts?.shortlisted ?? 0}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Interviewed</dt>
                      <dd>{row.counts?.interviewed ?? 0}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Selected</dt>
                      <dd>{row.counts?.selected ?? 0}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Offers</dt>
                      <dd>{row.counts?.offers ?? 0}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Accepted</dt>
                      <dd>{row.counts?.accepted ?? 0}</dd>
                    </div>
                  </dl>
                  <div className="mt-4">
                    <Button
                      variant="secondary"
                      className="w-full"
                      onClick={() => setDetailId(row.driveId)}
                    >
                      Details
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <Pagination
              page={meta?.page ?? page}
              limit={meta?.limit ?? PAGE_SIZE}
              total={meta?.total ?? 0}
              onPageChange={(next) => setPageState({ filterKey, page: next })}
              label="Drive progress pagination"
            />
          </div>
        </>
      )}

      <DriveDetailDialog driveId={detailId} onClose={() => setDetailId(null)} />
    </Card>
  )
}

function WorkloadSection({ reloadKey }) {
  const [state, setState] = useState({ key: null, items: [], error: '' })
  const requestKey = String(reloadKey)

  useEffect(() => {
    const controller = new AbortController()
    getWorkload({ signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return
        setState({ key: requestKey, items: items ?? [], error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setState({ key: requestKey, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [reloadKey, requestKey])

  const loading = state.key !== requestKey
  const items = state.key === requestKey ? state.items : []
  const error = state.key === requestKey ? state.error : ''

  const columns = [
    {
      key: 'name',
      header: 'Coordinator',
      render: (row) => <span className="break-words font-medium">{row.name || '-'}</span>,
    },
    { key: 'active', header: 'Active assignments', render: (row) => row.activeAssignments },
    {
      key: 'actions',
      header: 'Actions in the last 30 days',
      render: (row) => row.actionsLast30Days,
    },
  ]

  return (
    <Card title="Coordinator workload">
      {loading && <LoadingState text="Loading workload..." />}
      {!loading && error && (
        <Alert tone="error" title="Could not load workload">
          <p>{error}</p>
        </Alert>
      )}
      {!loading && !error && items.length === 0 && <EmptyState title={EMPTY_MESSAGE} />}
      {!loading && !error && items.length > 0 && (
        <>
          <div className="hidden md:block">
            <Table columns={columns} rows={items} rowKey={(row) => row.userId} />
          </div>
          <ul className="space-y-3 md:hidden">
            {items.map((row) => (
              <li key={row.userId}>
                <Card className="p-4 md:p-4">
                  <p className="font-medium break-words text-gray-900">{row.name || '-'}</p>
                  <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
                    <div>
                      <dt className="text-gray-600">Active assignments</dt>
                      <dd>{row.activeAssignments}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-600">Actions in the last 30 days</dt>
                      <dd>{row.actionsLast30Days}</dd>
                    </div>
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}

// ANA-1 to ANA-4, ANA-5, EXT-1 / D229 to D234, D238, D246, D267. No student-level data; no rejection charts.
export default function AnalyticsPage() {
  const { user } = useAuth()
  const role = user?.role
  const showOverview = OVERVIEW_ROLES.has(role)
  const showWorkload = WORKLOAD_ROLES.has(role)
  const showDriveProgress = DRIVE_PROGRESS_ROLES.has(role)

  const [reloadKey, setReloadKey] = useState(0)
  const [sessions, setSessions] = useState([])
  const [sessionsFailed, setSessionsFailed] = useState(false)
  const [sessionId, setSessionId] = useState('')

  // Admin and PO only: sessions list once on open (newest startDate first from the API). Coordinator must not call it (D267).
  useEffect(() => {
    if (!showOverview) return undefined
    const controller = new AbortController()
    listSessions({ signal: controller.signal })
      .then(({ items }) => {
        if (controller.signal.aborted) return
        setSessions(items ?? [])
        setSessionsFailed(false)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setSessions([])
        setSessionsFailed(true)
      })
    return () => controller.abort()
  }, [showOverview])

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle="Figures are live and limited to your scope"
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

      <div className="space-y-6">
        {showOverview && (
          <OverviewSection
            role={role}
            reloadKey={reloadKey}
            sessions={sessions}
            sessionsFailed={sessionsFailed}
            sessionId={sessionId}
            onSessionIdChange={setSessionId}
          />
        )}
        {showDriveProgress && (
          <DriveProgressSection
            reloadKey={reloadKey}
            sessionId={showOverview ? sessionId : undefined}
          />
        )}
        {showWorkload && <WorkloadSection reloadKey={reloadKey} />}
        {!showOverview && !showDriveProgress && !showWorkload && (
          <Card>
            <EmptyState title={EMPTY_MESSAGE} />
          </Card>
        )}
      </div>
    </>
  )
}
