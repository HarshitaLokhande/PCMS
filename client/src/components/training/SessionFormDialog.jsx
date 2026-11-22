import { useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { createSession, updateSession } from '../../api/training.js'
import { istInputToIso, toIstInputValue } from '../../utils/dates.js'
import { Alert, Button, Input, Modal } from '../ui'
import {
  CAPACITY_ERROR,
  END_AFTER_START,
  TITLE_MAX,
  VENUE_MAX,
  parseCapacity,
  venueError,
} from './sessionHelpers.js'

function emptyForm() {
  return { title: '', start: '', end: '', venue: '', capacityText: '' }
}

function formFromSession(session) {
  if (!session) return emptyForm()
  return {
    title: session.title || '',
    start: toIstInputValue(session.schedule?.start),
    end: toIstInputValue(session.schedule?.end),
    venue: session.venue || '',
    capacityText: session.capacity != null ? String(session.capacity) : '',
  }
}

function validate(form, { editing, registeredCount }) {
  const errors = {}
  const title = form.title.trim()
  if (!title) errors.title = 'Enter a title.'
  else if (title.length > TITLE_MAX) errors.title = `Use at most ${TITLE_MAX} characters.`

  if (!form.start) errors.start = 'Enter a start date and time.'
  else if (!istInputToIso(form.start)) errors.start = 'Enter a valid date and time.'

  if (!form.end) errors.end = 'Enter an end date and time.'
  else if (!istInputToIso(form.end)) errors.end = 'Enter a valid date and time.'

  const startIso = istInputToIso(form.start)
  const endIso = istInputToIso(form.end)
  if (startIso && endIso && Date.parse(endIso) <= Date.parse(startIso)) {
    errors.end = END_AFTER_START
  }

  const venueProblem = venueError(form.venue)
  if (venueProblem) errors.venue = venueProblem

  const capacity = parseCapacity(form.capacityText)
  if (capacity.error) errors.capacity = capacity.error
  else if (editing && capacity.value < registeredCount) {
    errors.capacity = `Capacity cannot go below the ${registeredCount} already registered.`
  }

  return { errors, capacity: capacity.value }
}

// D80, D258, D265: create or edit; datetime-local through IST helpers only.
export default function SessionFormDialog({ session = null, onClose, onDone }) {
  const editing = Boolean(session)
  const initial = formFromSession(session)
  const registeredCount = session?.registeredCount ?? 0
  const [form, setForm] = useState(initial)
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')

  const { errors, capacity } = validate(form, { editing, registeredCount })
  const titleChanged = form.title.trim() !== (initial.title || '').trim()
  const startChanged = form.start !== initial.start
  const endChanged = form.end !== initial.end
  const venueChanged = form.venue.trim() !== (initial.venue || '').trim()
  const capacityChanged = form.capacityText.trim() !== (initial.capacityText || '').trim()
  const dirty =
    !editing || titleChanged || startChanged || endChanged || venueChanged || capacityChanged
  const canSave = dirty && Object.keys(errors).length === 0

  function close() {
    if (!busy) onClose()
  }

  function patch(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function save() {
    if (busy) return
    setChecked(true)
    if (!canSave) return

    setBusy(true)
    setFailure('')
    try {
      if (editing) {
        const body = {}
        if (titleChanged) body.title = form.title.trim()
        if (venueChanged) body.venue = form.venue.trim()
        if (capacityChanged) body.capacity = capacity
        if (startChanged || endChanged) {
          body.schedule = {
            start: istInputToIso(form.start),
            end: istInputToIso(form.end),
          }
        }
        await updateSession(session.id, body)
        setBusy(false)
        onDone('Session updated.')
        return
      }

      await createSession({
        title: form.title.trim(),
        venue: form.venue.trim(),
        capacity,
        schedule: {
          start: istInputToIso(form.start),
          end: istInputToIso(form.end),
        },
      })
      setBusy(false)
      onDone('Session created.')
    } catch (error) {
      setFailure(errorMessage(error))
      setBusy(false)
    }
  }

  const show = (field) => (checked ? errors[field] : '')

  return (
    <Modal
      open
      onClose={close}
      title={editing ? 'Edit session' : 'Create session'}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy} className="min-h-10">
            Cancel
          </Button>
          <Button onClick={save} disabled={busy || !canSave} className="min-h-10">
            {busy ? 'Saving...' : editing ? 'Save changes' : 'Create session'}
          </Button>
        </>
      }
    >
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1">
        <Input
          label="Title"
          required
          maxLength={TITLE_MAX}
          value={form.title}
          onChange={(event) => patch('title', event.target.value)}
          error={show('title')}
          disabled={busy}
          autoComplete="off"
        />
        <Input
          label="Starts (IST)"
          required
          type="datetime-local"
          value={form.start}
          onChange={(event) => patch('start', event.target.value)}
          error={show('start')}
          disabled={busy}
          hint="Wall-clock time in IST."
        />
        <Input
          label="Ends (IST)"
          required
          type="datetime-local"
          value={form.end}
          onChange={(event) => patch('end', event.target.value)}
          error={show('end')}
          disabled={busy}
          hint="Must be after the start."
        />
        <Input
          label="Venue or link"
          required
          maxLength={VENUE_MAX}
          value={form.venue}
          onChange={(event) => patch('venue', event.target.value)}
          error={show('venue')}
          disabled={busy}
          autoComplete="off"
          hint="A place name, or a link that starts with http:// or https://."
        />
        <Input
          label="Capacity"
          required
          inputMode="numeric"
          value={form.capacityText}
          onChange={(event) => patch('capacityText', event.target.value)}
          error={show('capacity')}
          disabled={busy}
          autoComplete="off"
          hint={
            editing
              ? `Whole number 1 to 1000. Capacity cannot go below the ${registeredCount} already registered.`
              : CAPACITY_ERROR
          }
        />
        {failure && (
          <Alert tone="error" title="Could not save">
            {failure}
          </Alert>
        )}
      </div>
    </Modal>
  )
}
