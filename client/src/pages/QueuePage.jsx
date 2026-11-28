import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { listMyAssignments } from '../api/assignments.js'
import { errorMessage } from '../api/client.js'
import { listDrives } from '../api/drives.js'
import { getDriveBoard, updateEntryStatus } from '../api/interviews.js'
import LiveStatusNote from '../components/LiveStatusNote.jsx'
import RemoveEntryDialog from '../components/queue/RemoveEntryDialog.jsx'
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  Select,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { useSocketEvent } from '../hooks/useSocketEvent.js'
import { useSocketRooms } from '../hooks/useSocketRooms.js'
import { useSocketStatus } from '../hooks/useSocketStatus.js'
import { useVisiblePolling } from '../hooks/useVisiblePolling.js'
import { formatDateTime } from '../utils/dates.js'
import { canRemoveEntry, QUEUE_STATUS_WORDS, queueActionsFor } from '../utils/queueRights.js'
import {
  interviewModeLabel,
  interviewModeTone,
  queueStatusTone,
} from '../utils/statusTones.js'

const TITLE = 'Queue'
const DRIVE_PAGE_LIMIT = 100
const STAFF_ROLES = new Set(['admin', 'po'])
const ASSIGNMENT_ROLES = new Set(['coordinator', 'volunteer'])

const COUNT_BADGES = [
  { key: 'NotArrived', label: 'Not arrived' },
  { key: 'CalledToWaitingRoom', label: 'Called' },
  { key: 'Ongoing', label: 'Interview' },
  { key: 'Completed', label: 'Done' },
  { key: 'Absent', label: 'Absent' },
]

function driveOptionLabel(drive) {
  const company = drive.companyName || drive.company?.name || 'Company'
  const role = drive.roleTitle
  return role ? `${company} · ${role}` : company
}

function sameDriveId(payloadDriveId, selectedId) {
  if (!payloadDriveId || !selectedId) return false
  return String(payloadDriveId).toLowerCase() === String(selectedId).toLowerCase()
}

function panelRoomsFromBoard(board) {
  const rooms = []
  const seen = new Set()
  for (const roundItem of board?.rounds || []) {
    for (const panelItem of roundItem.panels || []) {
      const id = panelItem?.panel?.id
      if (id == null) continue
      const room = `panel:${String(id).toLowerCase()}`
      if (seen.has(room)) continue
      seen.add(room)
      rooms.push(room)
    }
  }
  return rooms
}

function EntryActions({ entry, user, busy, onStatus, onRemove, stacked = false }) {
  const actions = queueActionsFor(entry.status)
  const showRemove = canRemoveEntry(user, entry)

  if (actions.length === 0 && !showRemove) {
    return <span className="type-caption text-muted">-</span>
  }

  const layout = stacked
    ? 'flex flex-col gap-2'
    : 'flex w-44 flex-col gap-2'

  // D314: one coral primary for the next step; Mark absent and other actions stay secondary.
  return (
    <div className={layout}>
      {actions.map((action) => (
        <Button
          key={action.status}
          size="sm"
          variant={action.tone === 'primary' ? 'primary' : 'secondary'}
          onClick={() => onStatus(entry, action.status)}
          disabled={busy}
          aria-label={`${action.label} for ${entry.name || 'student'}`}
          className="min-h-11 w-full"
        >
          {action.label}
        </Button>
      ))}
      {showRemove && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onRemove(entry)}
          disabled={busy}
          aria-label={`Remove ${entry.name || 'student'} from queue`}
          className="min-h-11 w-full"
        >
          Remove from queue
        </Button>
      )}
    </div>
  )
}

function EntryCard({ entry, isStaff, user, busy, onStatus, onRemove }) {
  return (
    <div className="min-w-0 rounded-md border border-sand-border bg-primary-50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="type-heading break-words text-ink">
            #{entry.position} · {entry.name || '-'}
          </p>
          <p className="type-caption break-words text-muted">{entry.enrollmentNo || '-'}</p>
          {isStaff && entry.programmeName && (
            <p className="type-caption mt-1 break-words text-muted">{entry.programmeName}</p>
          )}
        </div>
        <Badge tone={queueStatusTone(entry.status)} wrap>
          {QUEUE_STATUS_WORDS[entry.status] || entry.status}
        </Badge>
      </div>
      <div className="mt-3">
        <EntryActions
          entry={entry}
          user={user}
          busy={busy}
          onStatus={onStatus}
          onRemove={onRemove}
          stacked
        />
      </div>
    </div>
  )
}

function EntryRow({ entry, isStaff, user, busy, onStatus, onRemove }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t border-sand-border py-3 first:border-t-0 first:pt-0 last:pb-0 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="type-heading break-words text-ink">
            #{entry.position} · {entry.name || '-'}
          </p>
          <Badge tone={queueStatusTone(entry.status)} wrap>
            {QUEUE_STATUS_WORDS[entry.status] || entry.status}
          </Badge>
        </div>
        <p className="type-caption mt-1 break-words text-muted">{entry.enrollmentNo || '-'}</p>
        {isStaff && entry.programmeName && (
          <p className="type-caption mt-0.5 break-words text-muted">{entry.programmeName}</p>
        )}
      </div>
      <div className="shrink-0 md:w-44">
        <EntryActions entry={entry} user={user} busy={busy} onStatus={onStatus} onRemove={onRemove} />
      </div>
    </div>
  )
}

function PanelCard({ panelItem, isStaff, user, busyEntryId, onStatus, onRemove }) {
  const panel = panelItem.panel
  const counts = panelItem.counts || {}
  const entries = panelItem.entries || []

  return (
    <Card>
      <div className="min-w-0">
        <p className="type-heading break-words text-ink">{panel?.name || 'Panel'}</p>
        <p className="type-caption break-words text-muted">Room {panel?.room || '-'}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {COUNT_BADGES.map((item) => (
          <Badge key={item.key} tone={queueStatusTone(item.key)}>
            {item.label} {counts[item.key] ?? 0}
          </Badge>
        ))}
      </div>
      <div className="mt-4">
        {entries.length === 0 ? (
          <p className="type-caption text-muted">Nothing here yet</p>
        ) : (
          <>
            <ul aria-label={`Entries for ${panel?.name || 'panel'}`} className="flex flex-col gap-3 md:hidden">
              {entries.map((entry) => (
                <li key={entry.id} className="min-w-0">
                  <EntryCard
                    entry={entry}
                    isStaff={isStaff}
                    user={user}
                    busy={busyEntryId === entry.id}
                    onStatus={onStatus}
                    onRemove={onRemove}
                  />
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              {entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  isStaff={isStaff}
                  user={user}
                  busy={busyEntryId === entry.id}
                  onStatus={onStatus}
                  onRemove={onRemove}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </Card>
  )
}

function RoundSection({ roundItem, isStaff, user, busyEntryId, onStatus, onRemove }) {
  const round = roundItem.round
  const panels = roundItem.panels || []

  return (
    <section className="min-w-0" aria-label={round?.name || 'Round'}>
      <div className="mb-3 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="type-heading break-words text-ink">{round?.name || 'Round'}</h2>
          {round?.mode && (
            <Badge tone={interviewModeTone(round.mode)}>{interviewModeLabel(round.mode)}</Badge>
          )}
        </div>
        <p className="type-caption mt-1 break-words text-muted">
          {formatDateTime(round?.dateTime)}
          {round?.location ? ` · ${round.location}` : ''}
        </p>
      </div>
      {panels.length === 0 ? (
        <EmptyState title="Nothing here yet" />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {panels.map((panelItem) => (
            <li key={panelItem.panel?.id} className="min-w-0">
              <PanelCard
                panelItem={panelItem}
                isStaff={isStaff}
                user={user}
                busyEntryId={busyEntryId}
                onStatus={onStatus}
                onRemove={onRemove}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// D213: queue board for admin, PO, coordinator and volunteer.
export default function QueuePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const driveFromUrl = searchParams.get('drive') || ''

  const isStaff = user?.role !== 'volunteer'
  const usesAssignments = ASSIGNMENT_ROLES.has(user?.role)
  const usesDriveList = STAFF_ROLES.has(user?.role)

  const [driveOptions, setDriveOptions] = useState([])
  const [drivesMeta, setDrivesMeta] = useState({ loading: true, error: '', truncated: false, shown: 0 })
  const [drivesReloadKey, setDrivesReloadKey] = useState(0)
  // Board payload is tagged with driveId so a reply for a left drive is ignored in render (D110).
  const [boardState, setBoardState] = useState({ driveId: '', board: null, error: '', bgError: '' })
  const [actionError, setActionError] = useState('')
  const [busyEntryId, setBusyEntryId] = useState(null)
  const [removeTarget, setRemoveTarget] = useState(null)

  const boardRef = useRef(null)
  const selectedDriveRef = useRef(driveFromUrl)
  const softDrivesReloadRef = useRef(false)
  const { connected } = useSocketStatus()
  const pollMs = connected ? 60000 : 15000

  useEffect(() => {
    selectedDriveRef.current = driveFromUrl
    boardRef.current = null
  }, [driveFromUrl])

  useEffect(() => {
    if (!user) return undefined
    const controller = new AbortController()
    const background = softDrivesReloadRef.current
    softDrivesReloadRef.current = false

    async function loadDrives() {
      if (!background) {
        setDrivesMeta({ loading: true, error: '', truncated: false, shown: 0 })
      }
      try {
        if (usesDriveList) {
          const { items, meta } = await listDrives(
            { status: 'InProgress', page: 1, limit: DRIVE_PAGE_LIMIT },
            { signal: controller.signal }
          )
          if (controller.signal.aborted) return
          const options = (items || []).map((drive) => ({
            value: String(drive.id),
            label: driveOptionLabel(drive),
          }))
          const total = meta?.total ?? options.length
          setDriveOptions(options)
          setDrivesMeta({
            loading: false,
            error: '',
            truncated: total > options.length,
            shown: options.length,
          })
        } else if (usesAssignments) {
          const rows = await listMyAssignments({ signal: controller.signal })
          if (controller.signal.aborted) return
          const seen = new Set()
          const options = []
          for (const row of rows || []) {
            const functions = row.functions || []
            if (!functions.includes('interview_rooms')) continue
            const drive = row.drive
            if (!drive || drive.status !== 'InProgress') continue
            const id = String(drive.id)
            if (seen.has(id)) continue
            seen.add(id)
            options.push({ value: id, label: driveOptionLabel(drive) })
          }
          setDriveOptions(options)
          setDrivesMeta({ loading: false, error: '', truncated: false, shown: options.length })
        } else {
          setDriveOptions([])
          setDrivesMeta({ loading: false, error: '', truncated: false, shown: 0 })
        }
      } catch (err) {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        if (background) return
        setDriveOptions([])
        setDrivesMeta({ loading: false, error: errorMessage(err), truncated: false, shown: 0 })
      }
    }

    loadDrives()
    return () => controller.abort()
  }, [user, usesAssignments, usesDriveList, drivesReloadKey])

  // Deep links keep driveFromUrl even before the picker list loads; the Select only
  // shows a value once that id is in the options.
  const selectedDriveId = driveFromUrl
  const selectValue = driveOptions.some((option) => option.value === selectedDriveId)
    ? selectedDriveId
    : ''

  function selectDrive(nextId) {
    setActionError('')
    setBusyEntryId(null)
    setRemoveTarget(null)
    const params = new URLSearchParams(searchParams)
    if (nextId) params.set('drive', nextId)
    else params.delete('drive')
    const query = params.toString()
    navigate(query ? `/queue?${query}` : '/queue', { replace: true })
  }

  const loadBoard = useCallback(async (signal) => {
    const driveId = selectedDriveRef.current
    if (!driveId) {
      boardRef.current = null
      setBoardState({ driveId: '', board: null, error: '', bgError: '' })
      return
    }
    try {
      const next = await getDriveBoard(driveId, { signal })
      // D110: ignore a reply for a drive the user has already left.
      if (signal.aborted || selectedDriveRef.current !== driveId) return
      boardRef.current = next
      setBoardState({ driveId, board: next, error: '', bgError: '' })
    } catch (err) {
      if (signal.aborted || err?.name === 'AbortError') return
      if (selectedDriveRef.current !== driveId) return
      const message = errorMessage(err)
      if (boardRef.current != null) {
        setBoardState((current) =>
          current.driveId === driveId
            ? { ...current, bgError: message }
            : { driveId, board: null, error: message, bgError: '' }
        )
      } else {
        boardRef.current = null
        setBoardState({ driveId, board: null, error: message, bgError: '' })
      }
    }
  }, [])

  const { refresh, refreshSoon, lastLoadedAt } = useVisiblePolling(loadBoard, [selectedDriveId], {
    enabled: Boolean(selectedDriveId),
    intervalMs: pollMs,
  })

  const socketRooms = useMemo(() => {
    if (!selectedDriveId) return []
    if (user?.role === 'volunteer') {
      const board = boardState.driveId === selectedDriveId ? boardState.board : null
      return panelRoomsFromBoard(board)
    }
    if (user?.role === 'admin' || user?.role === 'po' || user?.role === 'coordinator') {
      return [`drive:${String(selectedDriveId).toLowerCase()}`]
    }
    return []
  }, [selectedDriveId, user?.role, boardState.driveId, boardState.board])

  useSocketRooms(socketRooms)

  const refetchAssignmentsSoft = useCallback(() => {
    if (!usesAssignments) return
    softDrivesReloadRef.current = true
    setDrivesReloadKey((key) => key + 1)
  }, [usesAssignments])

  const refetchAssignmentsAndBoard = useCallback(() => {
    refetchAssignmentsSoft()
    refreshSoon()
  }, [refetchAssignmentsSoft, refreshSoon])

  useSocketEvent('queue:updated', (payload) => {
    if (!sameDriveId(payload?.driveId, selectedDriveRef.current)) return
    refreshSoon()
  })

  useSocketEvent('panel:updated', (payload) => {
    if (payload?.kind === 'assignment') {
      refetchAssignmentsAndBoard()
      return
    }
    if (!sameDriveId(payload?.driveId, selectedDriveRef.current)) return
    refreshSoon()
  })

  useSocketEvent('connect', () => {
    refetchAssignmentsSoft()
    if (selectedDriveRef.current) refreshSoon()
  })

  async function handleStatus(entry, status) {
    if (busyEntryId) return
    const driveId = selectedDriveRef.current
    setBusyEntryId(entry.id)
    setActionError('')
    try {
      await updateEntryStatus(entry.id, { status })
      if (selectedDriveRef.current !== driveId) return
      await refresh()
    } catch (err) {
      if (selectedDriveRef.current !== driveId) return
      if (err?.status === 409 || err?.status === 403) {
        setActionError(errorMessage(err))
        await refresh()
      } else {
        setActionError(errorMessage(err))
      }
    } finally {
      if (selectedDriveRef.current === driveId) setBusyEntryId(null)
    }
  }

  function openRemove(entry) {
    setActionError('')
    setRemoveTarget({ entry, driveId: selectedDriveId })
  }

  async function handleRemoved() {
    const driveId = selectedDriveRef.current
    setRemoveTarget(null)
    if (selectedDriveRef.current !== driveId) return
    await refresh()
  }

  const removeEntry =
    removeTarget && removeTarget.driveId === selectedDriveId ? removeTarget.entry : null
  const visibleActionError = boardState.driveId === selectedDriveId ? actionError : ''

  const board = boardState.driveId === selectedDriveId ? boardState.board : null
  const boardError = boardState.driveId === selectedDriveId ? boardState.error : ''
  const bgError = boardState.driveId === selectedDriveId ? boardState.bgError : ''
  const rounds = board?.rounds || []
  const boardEmpty =
    Boolean(selectedDriveId) &&
    board != null &&
    (rounds.length === 0 || rounds.every((round) => (round.panels || []).length === 0))

  let drivesBody
  if (drivesMeta.loading) {
    drivesBody = <LoadingState text="Loading drives..." />
  } else if (drivesMeta.error) {
    drivesBody = (
      <Alert tone="error" title="Could not load drives">
        <p>{drivesMeta.error}</p>
      </Alert>
    )
  } else if (driveOptions.length === 0 && usesAssignments) {
    drivesBody = (
      <EmptyState title="Nothing here yet" message="You are not assigned to any drive that is in progress yet" />
    )
  } else if (driveOptions.length === 0) {
    drivesBody = (
      <EmptyState title="Nothing here yet" message="No drives are in progress right now." />
    )
  } else {
    drivesBody = (
      <div className="flex flex-col gap-3">
        <Select
          label="Drive"
          options={driveOptions}
          placeholder="Select a drive"
          value={selectValue}
          onChange={(event) => selectDrive(event.target.value)}
        />
        {drivesMeta.truncated && (
          <p className="type-caption text-muted">Showing the first {drivesMeta.shown} drives</p>
        )}
      </div>
    )
  }

  let boardBody = null
  if (selectedDriveId) {
    if (board == null && !boardError) {
      boardBody = <LoadingState text="Loading queue..." />
    } else if (boardError) {
      boardBody = (
        <Alert tone="error" title="Could not load the queue">
          <p>{boardError}</p>
          <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={refresh}>
            Retry
          </Button>
        </Alert>
      )
    } else if (boardEmpty) {
      boardBody = <EmptyState title="Nothing here yet" />
    } else {
      boardBody = (
        <div className="flex flex-col gap-8">
          {rounds.map((roundItem) => (
            <RoundSection
              key={roundItem.round?.id}
              roundItem={roundItem}
              isStaff={isStaff}
              user={user}
              busyEntryId={busyEntryId}
              onStatus={handleStatus}
              onRemove={openRemove}
            />
          ))}
        </div>
      )
    }
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle={
          selectedDriveId && lastLoadedAt ? `Updated ${formatDateTime(lastLoadedAt)}` : undefined
        }
        actions={
          selectedDriveId ? (
            <Button variant="secondary" onClick={refresh} className="w-full md:w-auto">
              Refresh
            </Button>
          ) : undefined
        }
      />

      <Card className="mb-6">{drivesBody}</Card>

      {selectedDriveId && (
        <>
          <LiveStatusNote />
          {visibleActionError && (
            <Alert tone="error" className="mb-4">
              {visibleActionError}
            </Alert>
          )}
          {bgError && (
            <Alert tone="warning" className="mb-4">
              Could not refresh. Showing the last loaded board. {bgError}
            </Alert>
          )}
          {board?.truncated && (
            <Alert tone="warning" className="mb-4">
              Only the first 1000 entries are shown
            </Alert>
          )}
          {boardBody}
        </>
      )}

      {removeEntry && (
        <RemoveEntryDialog
          entry={removeEntry}
          onClose={() => setRemoveTarget(null)}
          onRemoved={handleRemoved}
        />
      )}
    </>
  )
}
