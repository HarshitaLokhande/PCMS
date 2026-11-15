import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { recordRound } from '../../api/applications.js'
import { Alert, Button, Checkbox, Input, Modal, Select, Textarea } from '../ui'

const NOTE_MIN = 5
const NOTE_MAX = 500
const NAME_MAX = 100

const ATTENDANCE_OPTIONS = [
  { value: '', label: 'Not recorded' },
  { value: 'Present', label: 'Present' },
  { value: 'Absent', label: 'Absent' },
]

const RESULT_OPTIONS = [
  { value: '', label: 'Not recorded' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Cleared', label: 'Cleared' },
  { value: 'Rejected', label: 'Rejected' },
]

const ABSENT_WARNING = 'This marks the student as a no-show and cannot be undone'

function noteError(note) {
  const length = note.trim().length
  if (length === 0) return ''
  if (length < NOTE_MIN || length > NOTE_MAX) {
    return `When filled, the note must be ${NOTE_MIN} to ${NOTE_MAX} characters.`
  }
  return ''
}

// D148, D170, D175: round attendance and result. Absent needs a second confirmation. Send only set fields.
export default function RecordRoundDialog({ application, onClose, onDone, onReload }) {
  const [name, setName] = useState('')
  const [attendance, setAttendance] = useState('')
  const [result, setResult] = useState('')
  const [note, setNote] = useState('')
  const [confirmedAbsent, setConfirmedAbsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState({ message: '', fields: {} })

  const studentLabel = application.snapshot?.name || application.snapshot?.enrollmentNo || 'this student'
  const trimmedName = name.trim()
  const local = {
    name:
      trimmedName.length < 1 || trimmedName.length > NAME_MAX
        ? `Enter a round name of 1 to ${NAME_MAX} characters.`
        : '',
    attendance:
      !attendance && !result ? 'Set attendance or result (at least one).' : '',
    result: !attendance && !result ? 'Set attendance or result (at least one).' : '',
    note: noteError(note),
    confirm:
      attendance === 'Absent' && !confirmedAbsent
        ? 'Tick the box to confirm this no-show.'
        : '',
  }
  const hasLocalError = Boolean(local.name || (!attendance && !result) || local.note || local.confirm)

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setChecked(true)
    if (hasLocalError) return

    const body = { name: trimmedName }
    if (attendance) body.attendance = attendance
    if (result) body.result = result
    if (note.trim()) body.note = note

    setSaving(true)
    setFailure({ message: '', fields: {} })
    try {
      await recordRound(application.id, body)
    } catch (error) {
      setFailure({ message: errorMessage(error), fields: fieldErrors(error) })
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone(attendance === 'Absent' ? 'Round recorded. The application is now a no-show.' : 'Round recorded.')
  }

  const field = (key) => failure.fields[key] || (checked && local[key]) || undefined

  return (
    <Modal
      open
      onClose={close}
      title="Record round"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={confirm}
            loading={saving}
            disabled={checked && hasLocalError}
            className="w-full sm:w-auto"
          >
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <Alert tone="error" title="The round was not recorded">
            <p>{failure.message}</p>
          </Alert>
        )}
        <p>Record a round for {studentLabel}.</p>
        <Input
          label="Round name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={saving}
          maxLength={NAME_MAX}
          error={field('name')}
        />
        <Select
          label="Attendance"
          value={attendance}
          onChange={(event) => {
            setAttendance(event.target.value)
            if (event.target.value !== 'Absent') setConfirmedAbsent(false)
          }}
          options={ATTENDANCE_OPTIONS}
          disabled={saving}
          error={field('attendance')}
        />
        <Select
          label="Result"
          value={result}
          onChange={(event) => setResult(event.target.value)}
          options={RESULT_OPTIONS}
          disabled={saving}
          error={field('result')}
        />
        {attendance === 'Absent' && (
          <>
            <Alert tone="warning">{ABSENT_WARNING}</Alert>
            <Checkbox
              label="I understand this cannot be undone"
              checked={confirmedAbsent}
              onChange={setConfirmedAbsent}
              disabled={saving}
              error={field('confirm')}
            />
          </>
        )}
        <Textarea
          label="Note (optional)"
          rows={3}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={saving}
          error={field('note')}
          hint={`When filled, ${NOTE_MIN} to ${NOTE_MAX} characters. ${note.trim().length}/${NOTE_MAX}`}
        />
      </div>
    </Modal>
  )
}
