import { useEffect, useMemo, useRef, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { listPanels, listRounds } from '../../api/interviews.js'
import { useSocketEvent } from '../../hooks/useSocketEvent.js'
import { useSocketRooms } from '../../hooks/useSocketRooms.js'
import { formatDateTime } from '../../utils/dates.js'
import { canManageInterviews, canSeeInterviews } from '../../utils/interviewRights.js'
import { interviewModeLabel, interviewModeTone } from '../../utils/statusTones.js'
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LoadingState,
  Table,
} from '../ui'
import AddStudentsDialog from './AddStudentsDialog.jsx'
import PanelDialog from './PanelDialog.jsx'
import RoundDialog from './RoundDialog.jsx'

const SOCKET_DEBOUNCE_MS = 300

function sameDriveId(payloadDriveId, driveId) {
  if (!payloadDriveId || !driveId) return false
  return String(payloadDriveId).toLowerCase() === String(driveId).toLowerCase()
}

function volunteerNames(panel) {
  const names = (panel.volunteers || [])
    .map((row) => row?.name)
    .filter((name) => name != null && String(name).trim() !== '')
  return names.length > 0 ? names.join(', ') : '-'
}

function PanelActions({ panel, canManage, onEdit, onAddStudents, stacked = false, disabled = false }) {
  if (!canManage) return <span className="text-sm text-gray-500">-</span>
  const layout = stacked
    ? 'flex flex-col gap-2 sm:flex-row sm:flex-wrap'
    : 'flex w-36 flex-col gap-2'

  return (
    <div className={layout}>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => onEdit(panel)}
        disabled={disabled}
        aria-label={`Edit panel ${panel.name}`}
        className={stacked ? 'w-full sm:w-auto' : 'w-full'}
      >
        Edit panel
      </Button>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => onAddStudents(panel)}
        disabled={disabled}
        aria-label={`Add students to ${panel.name}`}
        className={stacked ? 'w-full sm:w-auto' : 'w-full'}
      >
        Add students
      </Button>
    </div>
  )
}

function PanelPhoneCard({ panel, canManage, onEdit, onAddStudents, actionsDisabled }) {
  return (
    <Card>
      <div className="min-w-0">
        <p className="font-medium break-words text-gray-900">{panel.name}</p>
        <p className="text-sm break-words text-gray-600">Room {panel.room}</p>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-3">
        <div>
          <dt className="text-sm text-gray-600">Volunteers</dt>
          <dd className="mt-0.5 text-base break-words text-gray-900">{volunteerNames(panel)}</dd>
        </div>
        <div>
          <dt className="text-sm text-gray-600">Entries</dt>
          <dd className="mt-0.5 text-base text-gray-900">{panel.entryCount ?? 0}</dd>
        </div>
      </dl>
      <div className="mt-4">
        <PanelActions
          panel={panel}
          canManage={canManage}
          onEdit={onEdit}
          onAddStudents={onAddStudents}
          stacked
          disabled={actionsDisabled}
        />
      </div>
    </Card>
  )
}

function RoundCard({
  round,
  panels,
  open,
  onToggle,
  canManage,
  onEditRound,
  onAddPanel,
  onEditPanel,
  onAddStudents,
  actionsDisabled,
}) {
  const panelColumns = [
    {
      key: 'name',
      header: 'Panel',
      render: (row) => <p className="w-36 break-words whitespace-normal font-medium">{row.name}</p>,
    },
    {
      key: 'room',
      header: 'Room',
      render: (row) => <p className="w-28 break-words whitespace-normal">{row.room}</p>,
    },
    {
      key: 'volunteers',
      header: 'Volunteers',
      render: (row) => (
        <p className="w-48 break-words whitespace-normal text-gray-900">{volunteerNames(row)}</p>
      ),
    },
    {
      key: 'entries',
      header: 'Entries',
      render: (row) => row.entryCount ?? 0,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <PanelActions
          panel={row}
          canManage={canManage}
          onEdit={onEditPanel}
          onAddStudents={onAddStudents}
          disabled={actionsDisabled}
        />
      ),
    },
  ]

  return (
    <Card>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-base font-semibold break-words text-gray-900">{round.name}</p>
            <p className="mt-1 text-sm break-words text-gray-600">
              {formatDateTime(round.dateTime)}
            </p>
          </div>
          <Badge tone={interviewModeTone(round.mode)}>{interviewModeLabel(round.mode)}</Badge>
        </div>

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-gray-600">Location</dt>
            <dd className="mt-0.5 text-base break-words text-gray-900">{round.location || '-'}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-600">Panels</dt>
            <dd className="mt-0.5 text-base text-gray-900">{round.panelCount ?? panels.length}</dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {canManage && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onEditRound(round)}
                disabled={actionsDisabled}
                className="w-full sm:w-auto"
              >
                Edit round
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onAddPanel(round)}
                disabled={actionsDisabled}
                className="w-full sm:w-auto"
              >
                Add panel
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onToggle(round.id)}
            className="w-full sm:w-auto"
          >
            {open ? 'Hide panels' : 'Show panels'}
          </Button>
        </div>

        {open && (
          <div className="min-w-0 border-t border-gray-100 pt-4">
            {panels.length === 0 ? (
              <EmptyState title="Nothing here yet" message="Panels for this round will show up here." />
            ) : (
              <>
                <ul aria-label={`Panels for ${round.name}`} className="grid grid-cols-1 gap-4 md:hidden">
                  {panels.map((panel) => (
                    <li key={panel.id}>
                      <PanelPhoneCard
                        panel={panel}
                        canManage={canManage}
                        onEdit={onEditPanel}
                        onAddStudents={onAddStudents}
                        actionsDisabled={actionsDisabled}
                      />
                    </li>
                  ))}
                </ul>
                <div className="hidden min-w-0 md:block">
                  <Table
                    label={`Panels for ${round.name}`}
                    columns={panelColumns}
                    rows={panels}
                    rowKey="id"
                    emptyMessage="Nothing here yet"
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}

// D208: interviews section on the drive page for admin, PO and coordinator.
export default function DriveInterviewsCard({
  drive,
  user,
  myAssignmentForDrive,
  mineLoading = false,
  onDriveReload,
}) {
  const driveId = drive?.id
  const visible = canSeeInterviews(user, drive, myAssignmentForDrive)
  const canManage = canManageInterviews(user, drive, myAssignmentForDrive)

  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, rounds: [], panels: [], error: '' })
  const [openRounds, setOpenRounds] = useState(() => new Set())
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')
  const [busyReload, setBusyReload] = useState(false)
  const socketTimerRef = useRef(null)
  const driveIdRef = useRef(driveId)
  const visibleRef = useRef(visible)

  useEffect(() => {
    driveIdRef.current = driveId
  }, [driveId])

  useEffect(() => {
    visibleRef.current = visible
  }, [visible])

  const listKey = `${driveId}|${reloadKey}`
  const rooms = useMemo(() => {
    if (!visible || !driveId) return []
    return [`drive:${String(driveId).toLowerCase()}`]
  }, [visible, driveId])

  useSocketRooms(rooms)

  useEffect(() => {
    if (!driveId || !visible) return undefined
    const controller = new AbortController()
    const key = listKey

    Promise.all([
      listRounds(driveId, { signal: controller.signal }),
      listPanels({ driveId }, { signal: controller.signal }),
    ])
      .then(([rounds, panels]) => {
        setResult({ key, rounds: rounds || [], panels: panels || [], error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key, rounds: [], panels: [], error: errorMessage(error) })
      })

    return () => controller.abort()
  }, [driveId, visible, listKey])

  useEffect(() => () => {
    if (socketTimerRef.current != null) clearTimeout(socketTimerRef.current)
  }, [])

  function scheduleSectionReload() {
    if (socketTimerRef.current != null) clearTimeout(socketTimerRef.current)
    socketTimerRef.current = setTimeout(() => {
      socketTimerRef.current = null
      setReloadKey((value) => value + 1)
    }, SOCKET_DEBOUNCE_MS)
  }

  useSocketEvent('queue:updated', (payload) => {
    if (!visibleRef.current) return
    if (!sameDriveId(payload?.driveId, driveIdRef.current)) return
    scheduleSectionReload()
  })

  useSocketEvent('panel:updated', (payload) => {
    if (!visibleRef.current) return
    if (!sameDriveId(payload?.driveId, driveIdRef.current)) return
    scheduleSectionReload()
  })

  useSocketEvent('connect', () => {
    if (!visibleRef.current || !driveIdRef.current) return
    scheduleSectionReload()
  })

  const panelsByRound = useMemo(() => {
    const map = new Map()
    for (const panel of result.panels) {
      const key = String(panel.roundId)
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(panel)
    }
    return map
  }, [result.panels])

  // Wait for the shared mine assignment before deciding visibility for a coordinator (D208).
  if (user?.role === 'coordinator' && mineLoading) {
    if (!drive || !['Closed', 'InProgress', 'Completed'].includes(drive.status)) return null
    return (
      <Card title="Interviews">
        <LoadingState text="Loading interviews..." />
      </Card>
    )
  }

  if (!visible) return null

  const loading = result.key !== listKey

  function reloadSection() {
    // D110: the load effect keys its reply; a reply for a drive the user left is ignored.
    setBusyReload(true)
    setReloadKey((value) => value + 1)
    setBusyReload(false)
  }

  function openCreateRound() {
    setNotice('')
    setDialog({ type: 'round' })
  }

  function openEditRound(round) {
    setNotice('')
    setDialog({ type: 'round', round })
  }

  function openCreatePanel(round) {
    setNotice('')
    setDialog({ type: 'panel', roundId: round.id })
  }

  function openEditPanel(panel) {
    setNotice('')
    setDialog({ type: 'panel', panel, roundId: panel.roundId })
  }

  function openAddStudents(panel) {
    setNotice('')
    setDialog({ type: 'students', panel, roundId: panel.roundId })
  }

  function toggleRound(roundId) {
    setOpenRounds((current) => {
      const next = new Set(current)
      const key = String(roundId)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  async function handleDone(message) {
    setDialog(null)
    setNotice(message)
    await reloadSection()
  }

  function handleReload() {
    return reloadSection()
  }

  function handleStudentsClose(options = {}) {
    setDialog(null)
    if (options.reload) {
      setNotice('Students update finished.')
      reloadSection()
    }
  }

  let body
  if (loading) {
    body = <LoadingState text="Loading interviews..." />
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load interviews">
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
  } else if (result.rounds.length === 0) {
    body = <EmptyState title="Nothing here yet" message="Interview rounds for this drive will show up here." />
  } else {
    body = (
      <ul aria-label="Interview rounds" className="flex flex-col gap-4">
        {result.rounds.map((round) => (
          <li key={round.id} className="min-w-0">
            <RoundCard
              round={round}
              panels={panelsByRound.get(String(round.id)) || []}
              open={openRounds.has(String(round.id))}
              onToggle={toggleRound}
              canManage={canManage}
              onEditRound={openEditRound}
              onAddPanel={openCreatePanel}
              onEditPanel={openEditPanel}
              onAddStudents={openAddStudents}
              actionsDisabled={busyReload}
            />
          </li>
        ))}
      </ul>
    )
  }

  const showOpenQueue = drive?.status === 'InProgress'

  return (
    <Card
      title="Interviews"
      actions={
        (showOpenQueue || canManage) && (
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap md:w-auto">
            {showOpenQueue && (
              <ButtonLink
                to={`/queue?drive=${encodeURIComponent(driveId)}`}
                variant="secondary"
                className="w-full md:w-auto"
              >
                Open queue
              </ButtonLink>
            )}
            {canManage && (
              <Button onClick={openCreateRound} disabled={busyReload} className="w-full md:w-auto">
                Add round
              </Button>
            )}
          </div>
        )
      }
    >
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {body}

      {dialog?.type === 'round' && (
        <RoundDialog
          key={dialog.round ? `round-${dialog.round.id}` : 'round-create'}
          driveId={driveId}
          round={dialog.round || null}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
          onDriveReload={onDriveReload}
        />
      )}
      {dialog?.type === 'panel' && (
        <PanelDialog
          key={dialog.panel ? `panel-${dialog.panel.id}` : `panel-create-${dialog.roundId}`}
          roundId={dialog.roundId}
          driveId={driveId}
          panel={dialog.panel || null}
          onClose={() => setDialog(null)}
          onDone={handleDone}
          onReload={handleReload}
        />
      )}
      {dialog?.type === 'students' && (
        <AddStudentsDialog
          key={`students-${dialog.panel.id}`}
          driveId={driveId}
          panel={dialog.panel}
          roundId={dialog.roundId}
          onClose={handleStudentsClose}
          onReload={handleReload}
        />
      )}
    </Card>
  )
}
