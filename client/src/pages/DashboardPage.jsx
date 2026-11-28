import { useEffect, useState } from 'react'
import { listMyApplications, listReviews } from '../api/applications.js'
import { listMyAssignments } from '../api/assignments.js'
import { ApiError, api, errorMessage } from '../api/client.js'
import { listDrives } from '../api/drives.js'
import { getDriveBoard } from '../api/interviews.js'
import { getUnreadCount } from '../api/notifications.js'
import { listSessions } from '../api/training.js'
import { ApplicationStatusBadge } from '../components/applications/ApplicationBadges.jsx'
import {
  IconApplications,
  IconBell,
  IconBriefcase,
  IconCalendar,
  IconQueue,
  IconReviews,
  IconTraining,
} from '../components/dashboard/DashboardIcons.jsx'
import StudentChecklist from '../components/students/StudentChecklist.jsx'
import {
  Alert,
  Badge,
  ButtonLink,
  Card,
  PageHeader,
} from '../components/ui'
import { sidebarRoutes } from '../config/routes.js'
import { useAuth } from '../hooks/useAuth.js'
import { formatDateTime } from '../utils/dates.js'
import { firstName } from '../utils/names.js'
import { QUEUE_STATUS_WORDS } from '../utils/queueRights.js'
import { roleLabel } from '../utils/roles.js'
import { queueStatusTone } from '../utils/statusTones.js'

const EMPTY_MESSAGE = 'Nothing here yet'
const LIST_LIMIT = 100

const CARD_ICONS = {
  'open-drives': IconBriefcase,
  'in-progress': IconBriefcase,
  'open-registration': IconBriefcase,
  applications: IconApplications,
  reviews: IconReviews,
  deadline: IconCalendar,
  unread: IconBell,
  queue: IconQueue,
  training: IconTraining,
}

function iconForCard(key) {
  const Icon = CARD_ICONS[key] || IconBriefcase
  return <Icon />
}

function settledValue(result) {
  if (result.status === 'fulfilled') return { ok: true, value: result.value }
  const error = result.reason
  if (error?.name === 'AbortError') return { ok: false, aborted: true }
  const status = error instanceof ApiError ? error.status : undefined
  return { ok: false, error: errorMessage(error), status, forbidden: status === 403 }
}

/** Drop cards whose request returned 403 instead of showing a red error. */
function visibleCards(cards) {
  return (cards || []).filter((card) => card && !card.forbidden)
}

function statusBreakdown(items) {
  const counts = new Map()
  for (const item of items || []) {
    const status = item?.status
    if (!status) continue
    counts.set(status, (counts.get(status) || 0) + 1)
  }
  return [...counts.entries()].map(([status, count]) => ({ status, count }))
}

function earliestCloseAt(drives) {
  let earliest = null
  for (const drive of drives || []) {
    const raw = drive?.dates?.registrationClosesAt
    if (!raw) continue
    const time = new Date(raw).getTime()
    if (Number.isNaN(time)) continue
    if (earliest === null || time < earliest) earliest = time
  }
  return earliest === null ? null : new Date(earliest).toISOString()
}

function panelAssignedToVolunteer(panel, volunteerId) {
  if (volunteerId == null || volunteerId === '') return false
  const selfId = String(volunteerId)
  return (panel?.volunteerIds || []).some((vid) => String(vid) === selfId)
}

/** Count incomplete queue entries. When volunteerId is set, only panels listing that volunteer (D303). */
function incompleteQueueCount(board, volunteerId) {
  let count = 0
  const byStatus = new Map()
  for (const roundItem of board?.rounds || []) {
    for (const panelItem of roundItem.panels || []) {
      if (volunteerId != null && !panelAssignedToVolunteer(panelItem?.panel, volunteerId)) {
        continue
      }
      for (const entry of panelItem.entries || []) {
        if (!entry || entry.status === 'Completed') continue
        count += 1
        byStatus.set(entry.status, (byStatus.get(entry.status) || 0) + 1)
      }
    }
  }
  return {
    count,
    breakdown: [...byStatus.entries()].map(([status, n]) => ({ status, count: n })),
  }
}

function StatCard({ index, label, loading, error, empty, value, detail, to, icon, mainAction }) {
  return (
    <Card
      className="fade-up flex h-full flex-col border-l-4 border-l-accent-400"
      style={{ '--i': index }}
      interactive
      icon={
        loading ? (
          <span className="skeleton block size-5 rounded-sm" aria-hidden="true" />
        ) : (
          icon
        )
      }
    >
      <p className="type-caption text-muted">{label}</p>
      {loading ? (
        <div className="mt-2 flex flex-1 flex-col gap-2" aria-busy="true" aria-label={`Loading ${label}`}>
          <div className="skeleton h-9 w-20" />
          <div className="skeleton h-4 w-32" />
        </div>
      ) : error ? (
        <Alert tone="error" className="mt-2">
          {error}
        </Alert>
      ) : (
        <div className="mt-2 flex flex-1 flex-col gap-2">
          {empty ? (
            <p className="type-caption text-muted">{EMPTY_MESSAGE}</p>
          ) : (
            <>
              <p className="type-stat break-words text-accent-600">{value}</p>
              {detail ? <div className="type-caption text-muted">{detail}</div> : null}
            </>
          )}
          {to && (
            <div className="mt-auto pt-1">
              <ButtonLink
                to={to}
                variant={mainAction ? 'primary' : 'secondary'}
                size="sm"
                className="w-full md:w-auto"
              >
                Open
              </ButtonLink>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function ShortcutCard({ index, routes, primaryPath }) {
  if (!routes.length) return null
  return (
    <Card
      title="Shortcuts"
      titleUnderline
      interactive
      className="fade-up md:col-span-2 lg:col-span-4"
      style={{ '--i': index }}
    >
      <div className="flex flex-wrap gap-2">
        {routes.map((route) => (
          <ButtonLink
            key={route.path}
            to={route.path}
            variant={route.path === primaryPath ? 'primary' : 'secondary'}
            size="sm"
          >
            {route.title}
          </ButtonLink>
        ))}
      </div>
    </Card>
  )
}

function AdminHealthFooter() {
  const [health, setHealth] = useState({ status: 'loading', error: '' })

  useEffect(() => {
    const controller = new AbortController()
    api
      .get('/health', { auth: false, signal: controller.signal })
      .then(() => setHealth({ status: 'connected', error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setHealth({ status: 'error', error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [])

  return (
    <p className="type-caption mt-8 text-muted">
      {health.status === 'loading' && 'Checking the server…'}
      {health.status === 'connected' && 'Server connected'}
      {health.status === 'error' && `Server: ${health.error}`}
    </p>
  )
}

function cardsLoaderFor(role, userId) {
  if (role === 'student') return loadStudentCards
  if (role === 'admin' || role === 'po') {
    return (signal) => loadStaffDriveCards(signal, { includeReviews: true })
  }
  if (role === 'coordinator') {
    return (signal) => loadStaffDriveCards(signal, { includeReviews: false })
  }
  if (role === 'volunteer') return (signal) => loadVolunteerCards(signal, userId)
  if (role === 'training') return loadTrainingCards
  return async () => []
}

function useDashboardStats(role, userId) {
  const [result, setResult] = useState({ role: null, cards: [], error: '' })

  useEffect(() => {
    const controller = new AbortController()
    const loader = cardsLoaderFor(role, userId)

    Promise.resolve()
      .then(() => loader(controller.signal))
      .then((cards) => {
        if (controller.signal.aborted) return
        setResult({ role, cards: cards || [], error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ role, cards: [], error: errorMessage(error) })
      })

    return () => controller.abort()
  }, [role, userId])

  const loading = result.role !== role
  return {
    loading,
    cards: loading ? [] : result.cards,
    error: loading ? '' : result.error,
  }
}

async function loadOpenDrivesSummary(signal) {
  const first = await listDrives({ status: 'Open', page: 1, limit: LIST_LIMIT }, { signal })
  const total = Number(first.meta?.total) || 0
  let deadlineItems = first.items ?? []
  // List is sorted by registrationClosesAt descending, so the earliest close is on the last page.
  if (total > deadlineItems.length) {
    const lastPage = Math.max(1, Math.ceil(total / LIST_LIMIT))
    const last = await listDrives({ status: 'Open', page: lastPage, limit: LIST_LIMIT }, { signal })
    deadlineItems = last.items ?? []
  }
  return { total, nextDeadline: earliestCloseAt(deadlineItems) }
}

async function loadStudentCards(signal) {
  const [drivesResult, appsResult, unreadResult] = await Promise.allSettled([
    loadOpenDrivesSummary(signal),
    listMyApplications({ page: 1, limit: LIST_LIMIT }, { signal }),
    getUnreadCount({ signal }),
  ])

  const drives = settledValue(drivesResult)
  const apps = settledValue(appsResult)
  const unread = settledValue(unreadResult)
  if (drives.aborted || apps.aborted || unread.aborted) return null

  const openTotal = drives.ok ? drives.value.total : null
  const nextDeadline = drives.ok ? drives.value.nextDeadline : null
  const appItems = apps.ok ? apps.value.items || [] : []
  const appTotal = apps.ok ? Number(apps.value.meta?.total) || 0 : null
  // D303: breakdown only when every application is on the loaded page.
  const showAppBreakdown = apps.ok && appTotal !== null && appTotal <= appItems.length
  const breakdown = showAppBreakdown ? statusBreakdown(appItems) : []
  const unreadCount = unread.ok ? Number(unread.value) || 0 : null

  return visibleCards([
    {
      key: 'open-drives',
      label: 'Open drives open for me',
      to: '/drives',
      forbidden: Boolean(drives.forbidden),
      error: drives.ok || drives.forbidden ? '' : drives.error,
      empty: drives.ok && openTotal === 0,
      value: openTotal,
    },
    {
      key: 'applications',
      label: 'My applications',
      to: '/applications',
      forbidden: Boolean(apps.forbidden),
      error: apps.ok || apps.forbidden ? '' : apps.error,
      empty: apps.ok && appTotal === 0,
      value: appTotal,
      detail:
        showAppBreakdown && breakdown.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {breakdown.map(({ status, count }) => (
              <span key={status} className="inline-flex items-center gap-1">
                <ApplicationStatusBadge status={status} />
                <span className="type-caption text-muted">{count}</span>
              </span>
            ))}
          </div>
        ) : null,
    },
    {
      key: 'deadline',
      label: 'Next registration deadline',
      to: '/drives',
      forbidden: Boolean(drives.forbidden),
      error: drives.ok || drives.forbidden ? '' : drives.error,
      empty: drives.ok && !nextDeadline,
      value: nextDeadline ? formatDateTime(nextDeadline) : null,
    },
    {
      key: 'unread',
      label: 'Unread notifications',
      to: '/notifications',
      forbidden: Boolean(unread.forbidden),
      error: unread.ok || unread.forbidden ? '' : unread.error,
      empty: unread.ok && unreadCount === 0,
      value: unreadCount,
    },
  ])
}

async function loadStaffDriveCards(signal, { includeReviews }) {
  const tasks = [
    listDrives({ status: 'InProgress', page: 1, limit: 1 }, { signal }),
    listDrives({ status: 'Open', page: 1, limit: 1 }, { signal }),
  ]
  if (includeReviews) {
    tasks.push(listReviews({ page: 1, limit: 1 }, { signal }))
  }

  const results = await Promise.allSettled(tasks)
  const inProgress = settledValue(results[0])
  const open = settledValue(results[1])
  const reviews = includeReviews ? settledValue(results[2]) : null
  if (inProgress.aborted || open.aborted || reviews?.aborted) return null

  const cards = [
    {
      key: 'in-progress',
      label: 'Drives in progress',
      to: '/drives',
      forbidden: Boolean(inProgress.forbidden),
      error: inProgress.ok || inProgress.forbidden ? '' : inProgress.error,
      empty: inProgress.ok && (Number(inProgress.value.meta?.total) || 0) === 0,
      value: inProgress.ok ? Number(inProgress.value.meta?.total) || 0 : null,
    },
  ]

  if (includeReviews) {
    const total = reviews.ok ? Number(reviews.value.meta?.total) || 0 : null
    cards.push({
      key: 'reviews',
      label: 'Applications waiting for review',
      to: '/reviews',
      forbidden: Boolean(reviews.forbidden),
      error: reviews.ok || reviews.forbidden ? '' : reviews.error,
      empty: reviews.ok && total === 0,
      value: total,
    })
  }

  cards.push({
    key: 'open-registration',
    label: 'Drives open for registration',
    to: '/drives',
    forbidden: Boolean(open.forbidden),
    error: open.ok || open.forbidden ? '' : open.error,
    empty: open.ok && (Number(open.value.meta?.total) || 0) === 0,
    value: open.ok ? Number(open.value.meta?.total) || 0 : null,
  })

  return visibleCards(cards)
}

async function loadVolunteerCards(signal, volunteerId) {
  const assignmentsResult = await Promise.allSettled([listMyAssignments({ signal })])
  const assignments = settledValue(assignmentsResult[0])
  if (assignments.aborted) return null
  if (!assignments.ok) {
    return visibleCards([
      {
        key: 'queue',
        label: 'Queue entries on my panels',
        to: '/queue',
        forbidden: Boolean(assignments.forbidden),
        error: assignments.forbidden ? '' : assignments.error,
        empty: false,
        value: null,
      },
    ])
  }

  const driveIds = []
  const seen = new Set()
  for (const row of assignments.value || []) {
    const functions = row.functions || []
    if (!functions.includes('interview_rooms')) continue
    const drive = row.drive
    if (!drive || drive.status !== 'InProgress') continue
    const id = String(drive.id)
    if (seen.has(id)) continue
    seen.add(id)
    driveIds.push(id)
  }

  if (driveIds.length === 0) {
    return [
      {
        key: 'queue',
        label: 'Queue entries on my panels',
        to: '/queue',
        error: '',
        empty: true,
        value: 0,
      },
    ]
  }

  const boardResults = await Promise.allSettled(
    driveIds.map((driveId) => getDriveBoard(driveId, { signal }))
  )

  let total = 0
  const byStatus = new Map()
  let firstError = ''
  let anyOk = false

  for (const result of boardResults) {
    const board = settledValue(result)
    if (board.aborted) return null
    if (!board.ok) {
      if (!firstError) firstError = board.error
      continue
    }
    anyOk = true
    // D303: count only panels that list this volunteer in volunteerIds.
    const summary = incompleteQueueCount(board.value, volunteerId)
    total += summary.count
    for (const row of summary.breakdown) {
      byStatus.set(row.status, (byStatus.get(row.status) || 0) + row.count)
    }
  }

  if (!anyOk) {
    const allForbidden = boardResults.every((result) => settledValue(result).forbidden)
    return visibleCards([
      {
        key: 'queue',
        label: 'Queue entries on my panels',
        to: '/queue',
        forbidden: allForbidden,
        error: allForbidden ? '' : firstError || 'Could not load the queue board',
        empty: false,
        value: null,
      },
    ])
  }

  const breakdown = [...byStatus.entries()].map(([status, count]) => ({ status, count }))

  return [
    {
      key: 'queue',
      label: 'Queue entries on my panels',
      to: '/queue',
      error: '',
      empty: total === 0,
      value: total,
      detail:
        breakdown.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {breakdown.map(({ status, count }) => (
              <span key={status} className="inline-flex items-center gap-1">
                <Badge tone={queueStatusTone(status)}>{QUEUE_STATUS_WORDS[status] || status}</Badge>
                <span className="type-caption text-muted">{count}</span>
              </span>
            ))}
          </div>
        ) : null,
    },
  ]
}

async function loadTrainingCards(signal) {
  const [sessionsResult] = await Promise.allSettled([
    listSessions({ when: 'upcoming', page: 1, limit: 1 }, { signal }),
  ])
  const sessions = settledValue(sessionsResult)
  if (sessions.aborted) return null
  const total = sessions.ok ? Number(sessions.value.meta?.total) || 0 : null
  return visibleCards([
    {
      key: 'training',
      label: 'Upcoming training sessions',
      to: '/training',
      forbidden: Boolean(sessions.forbidden),
      error: sessions.ok || sessions.forbidden ? '' : sessions.error,
      empty: sessions.ok && total === 0,
      value: total,
    },
  ])
}

/** At most 6 shortcuts, only from links that role already has (D315). */
const SHORTCUT_PATHS = {
  admin: ['/drives', '/students', '/reviews', '/queue', '/analytics', '/results'],
  po: ['/drives', '/students', '/reviews', '/queue', '/analytics', '/results'],
  coordinator: ['/drives', '/students', '/queue', '/results'],
  student: ['/drives', '/applications', '/profile', '/resume'],
  volunteer: ['/queue'],
  training: ['/training'],
}

const SHORTCUT_TITLES = {
  '/profile': 'Profile',
}

function shortcutsFor(role) {
  const paths = SHORTCUT_PATHS[role] || []
  const byPath = new Map(sidebarRoutes(role).map((route) => [route.path, route]))
  return paths
    .map((path) => {
      const route = byPath.get(path)
      if (!route) return null
      const title = SHORTCUT_TITLES[path] || route.title
      return { path: route.path, title }
    })
    .filter(Boolean)
    .slice(0, 6)
}

function RoleDashboard({ role, userId }) {
  const { loading, cards, error } = useDashboardStats(role, userId)
  const shortcuts = shortcutsFor(role)
  const showPlaceholders = loading && cards.length === 0
  const placeholderCount = role === 'student' ? 4 : role === 'admin' || role === 'po' ? 3 : 1

  // D310: at most one coral control, only when a loaded count is above 0.
  const reviewsCard = cards.find((card) => card.key === 'reviews')
  const openDrivesCard = cards.find((card) => card.key === 'open-drives')
  const reviewsNeedAction =
    !loading && typeof reviewsCard?.value === 'number' && reviewsCard.value > 0
  const drivesNeedAction =
    role === 'student' &&
    !loading &&
    typeof openDrivesCard?.value === 'number' &&
    openDrivesCard.value > 0
  const shortcutPrimaryPath = drivesNeedAction ? '/drives' : null

  return (
    <>
      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6 lg:grid-cols-4">
        {showPlaceholders
          ? Array.from({ length: placeholderCount }, (_, index) => (
              <StatCard key={`loading-${index}`} index={index} label="Loading" loading />
            ))
          : cards.map((card, index) => (
              <StatCard
                key={card.key}
                index={index}
                label={card.label}
                loading={false}
                error={card.error}
                empty={card.empty}
                value={card.value}
                detail={card.detail}
                to={card.to}
                icon={iconForCard(card.key)}
                mainAction={card.key === 'reviews' && reviewsNeedAction}
              />
            ))}
        <ShortcutCard
          index={showPlaceholders ? placeholderCount : cards.length}
          routes={shortcuts}
          primaryPath={shortcutPrimaryPath}
        />
      </div>
    </>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const name = firstName(user.name) || 'there'
  const role = user.role

  return (
    <>
      <PageHeader title={`Welcome, ${name}`} subtitle={roleLabel(role)} strip underline />
      <div className="flex flex-col gap-6">
        {role === 'student' && <StudentChecklist />}
        <RoleDashboard role={role} userId={user.id ?? user._id} />
        {role === 'admin' && <AdminHealthFooter />}
      </div>
    </>
  )
}
