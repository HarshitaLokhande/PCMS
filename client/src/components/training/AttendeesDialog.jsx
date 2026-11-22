import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { getSession, markAttendance } from '../../api/training.js'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  EmptyState,
  LoadingState,
  Modal,
} from '../ui'
import { formatDateTime } from '../../utils/dates.js'
import { trainingAttendanceLabel, trainingAttendanceTone } from '../../utils/statusTones.js'
import { ATTENDANCE_BATCH_MAX } from './sessionHelpers.js'

// D260, D265: attendee list with bulk present/absent. Admin and training only.
export default function AttendeesDialog({ sessionId, title, onClose }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attendees, setAttendees] = useState([])
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [resultLine, setResultLine] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    getSession(sessionId, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setAttendees(Array.isArray(data?.attendees) ? data.attendees : [])
        setSelected(new Set())
        setLoading(false)
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return
        setError(errorMessage(err))
        setLoading(false)
      })
    return () => controller.abort()
  }, [sessionId, reloadKey])

  function toggle(userId, checked) {
    setSelected((previous) => {
      const next = new Set(previous)
      if (checked) next.add(userId)
      else next.delete(userId)
      return next
    })
  }

  function selectAll() {
    setSelected(new Set(attendees.map((row) => row.userId)))
  }

  function clearSelection() {
    setSelected(new Set())
  }

  async function mark(attended) {
    if (busy) return
    const userIds = [...selected]
    if (userIds.length === 0) {
      setActionError('Select at least one student.')
      return
    }
    if (userIds.length > ATTENDANCE_BATCH_MAX) {
      setActionError(`Select at most ${ATTENDANCE_BATCH_MAX} students at a time.`)
      return
    }
    setBusy(true)
    setActionError('')
    setResultLine('')
    try {
      const result = await markAttendance(sessionId, { attended, userIds })
      setBusy(false)
      setResultLine(
        `Updated ${result.updated ?? 0}. Not registered: ${(result.notRegistered ?? []).length}.`
      )
      setReloadKey((key) => key + 1)
    } catch (err) {
      setActionError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title ? `Attendees: ${title}` : 'Attendees'}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy} className="min-h-10">
          Close
        </Button>
      }
    >
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1">
        {loading && <LoadingState label="Loading attendees..." />}
        {!loading && error && (
          <Alert tone="error" title="Could not load attendees">
            {error}
          </Alert>
        )}
        {!loading && !error && attendees.length === 0 && (
          <EmptyState message="Nothing here yet" />
        )}
        {!loading && !error && attendees.length > 0 && (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                onClick={selectAll}
                disabled={busy}
                className="min-h-10"
              >
                Select all
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={clearSelection}
                disabled={busy}
                className="min-h-10"
              >
                Clear
              </Button>
              <Button
                size="sm"
                onClick={() => mark(true)}
                disabled={busy || selected.size === 0}
                className="min-h-10"
              >
                Mark present
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => mark(false)}
                disabled={busy || selected.size === 0}
                className="min-h-10"
              >
                Mark absent
              </Button>
            </div>
            {actionError && (
              <Alert tone="error" title="Attendance not updated">
                {actionError}
              </Alert>
            )}
            {resultLine && (
              <Alert tone="success" title="Result">
                {resultLine}
              </Alert>
            )}
            <ul className="flex flex-col gap-2">
              {attendees.map((row) => (
                <li key={row.userId}>
                  <Checkbox
                    label={row.name || 'Student'}
                    description={`Enrollment ${row.enrollmentNo || '-'}. Registered ${formatDateTime(row.registeredAt)}.`}
                    checked={selected.has(row.userId)}
                    onChange={(checked) => toggle(row.userId, checked)}
                    disabled={busy}
                  />
                  <div className="mt-1 pl-8">
                    <Badge tone={trainingAttendanceTone(row.attended)}>
                      {trainingAttendanceLabel(row.attended)}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}
