import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { selectApplication } from '../../api/applications.js'
import { Alert, Button, Input, Modal, RadioGroup, Textarea } from '../ui'

const NOTE_MIN = 5
const NOTE_MAX = 500
const ROLE_MAX = 100

const TYPE_OPTIONS = [
  { value: 'fulltime', label: 'Full-time' },
  { value: 'internship', label: 'Internship' },
  { value: 'ppo', label: 'PPO' },
]

function noteError(note) {
  const length = note.trim().length
  if (length === 0) return ''
  if (length < NOTE_MIN || length > NOTE_MAX) {
    return `When filled, the note must be ${NOTE_MIN} to ${NOTE_MAX} characters.`
  }
  return ''
}

function packageError(text) {
  const trimmed = text.trim()
  if (!trimmed) return ''
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return 'Enter a positive number with at most 2 decimal places.'
  }
  const value = Number(trimmed)
  if (!(value > 0) || value > 500) return 'Enter a positive package of at most 500 LPA.'
  return ''
}

function datesError(type, startDate, endDate) {
  if (type !== 'internship') return { startDate: '', endDate: '' }
  if (!startDate) return { startDate: 'Enter the internship start date.', endDate: '' }
  if (!endDate) return { startDate: '', endDate: 'Enter the internship end date.' }
  if (!(endDate > startDate)) return { startDate: '', endDate: 'The end date must be after the start date.' }
  return { startDate: '', endDate: '' }
}

// D139, D175: select creates an offer. Dates stay as YYYY-MM-DD text. onDone(message) after success.
export default function SelectApplicationDialog({ application, onClose, onDone, onReload }) {
  const [type, setType] = useState('fulltime')
  const [role, setRole] = useState('')
  const [packageText, setPackageText] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState({ message: '', fields: {} })

  const studentLabel = application.snapshot?.name || application.snapshot?.enrollmentNo || 'this student'
  const local = {
    type: type ? '' : 'Choose an offer type.',
    role: role.trim().length > ROLE_MAX ? `Keep the role to ${ROLE_MAX} characters.` : '',
    packageLpa: packageError(packageText),
    ...datesError(type, startDate, endDate),
    note: noteError(note),
  }
  const hasLocalError = Object.values(local).some(Boolean)

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setChecked(true)
    if (hasLocalError) return

    const body = { type }
    const roleText = role.trim()
    if (roleText) body.role = roleText
    if (packageText.trim()) body.packageLpa = Number(packageText.trim())
    if (type === 'internship') {
      body.startDate = startDate
      body.endDate = endDate
    }
    if (note.trim()) body.note = note

    setSaving(true)
    setFailure({ message: '', fields: {} })
    try {
      await selectApplication(application.id, body)
    } catch (error) {
      setFailure({ message: errorMessage(error), fields: fieldErrors(error) })
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone('Applicant selected. An offer was created.')
  }

  const field = (name) => failure.fields[name] || (checked && local[name]) || undefined

  return (
    <Modal
      open
      onClose={close}
      title="Select applicant"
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
            {saving ? 'Selecting...' : 'Confirm'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <Alert tone="error" title="The applicant was not selected">
            <p>{failure.message}</p>
          </Alert>
        )}
        <p>
          Select {studentLabel}. The student gets a new offer and a notification.
        </p>
        <RadioGroup
          legend="Offer type"
          required
          options={TYPE_OPTIONS}
          value={type}
          onChange={setType}
          disabled={saving}
          error={field('type')}
        />
        <Input
          label="Role (optional)"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          disabled={saving}
          maxLength={ROLE_MAX}
          error={field('role')}
        />
        <Input
          label="Package (LPA, optional)"
          inputMode="decimal"
          value={packageText}
          onChange={(event) => setPackageText(event.target.value)}
          disabled={saving}
          error={field('packageLpa')}
          hint="A positive number with at most 2 decimal places."
        />
        {type === 'internship' && (
          <>
            <Input
              label="Start date"
              type="date"
              required
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              disabled={saving}
              error={field('startDate')}
            />
            <Input
              label="End date"
              type="date"
              required
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              disabled={saving}
              error={field('endDate')}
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
