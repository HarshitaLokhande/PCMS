import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { createRound, updateRound } from '../../api/interviews.js'
import { istInputToIso, toIstInputValue } from '../../utils/dates.js'
import { ROUND_MODES, emptyRoundForm } from '../../utils/interviewRights.js'
import { Alert, Button, Input, Modal, Select } from '../ui'

function formFromRound(round) {
  if (!round) return emptyRoundForm()
  return {
    name: round.name || '',
    mode: round.mode || 'offline',
    dateTime: toIstInputValue(round.dateTime),
    location: round.location || '',
  }
}

function validate(form) {
  const errors = {}
  const name = form.name.trim()
  if (!name) errors.name = 'Enter a name.'
  else if (name.length > 100) errors.name = 'Use at most 100 characters.'
  if (!form.mode) errors.mode = 'Choose a mode.'
  if (!form.dateTime) errors.dateTime = 'Enter a date and time.'
  else if (!istInputToIso(form.dateTime)) errors.dateTime = 'Enter a valid date and time.'
  if (form.location.trim().length > 200) errors.location = 'Use at most 200 characters.'
  return errors
}

// D80 / D189 / D198 / D208: create or edit a round; datetime-local through IST helpers only.
export default function RoundDialog({
  driveId,
  round = null,
  onClose,
  onDone,
  onReload,
  onDriveReload,
}) {
  const editing = Boolean(round)
  const initial = formFromRound(round)
  const [form, setForm] = useState(initial)
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')

  const errors = validate(form)
  const nameChanged = form.name.trim() !== (initial.name || '').trim()
  const modeChanged = form.mode !== initial.mode
  const dateChanged = form.dateTime !== initial.dateTime
  const locationChanged = form.location.trim() !== (initial.location || '').trim()
  const dirty = !editing || nameChanged || modeChanged || dateChanged || locationChanged
  const canSave = dirty && Object.keys(errors).length === 0

  function close() {
    if (!saving) onClose()
  }

  function patch(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  async function save() {
    if (saving) return
    setChecked(true)
    if (!canSave) return

    setSaving(true)
    setFailure('')
    try {
      if (editing) {
        const body = {}
        if (nameChanged) body.name = form.name.trim()
        if (modeChanged) body.mode = form.mode
        if (dateChanged) body.dateTime = istInputToIso(form.dateTime)
        if (locationChanged) body.location = form.location.trim()
        await updateRound(round.id, body)
        setSaving(false)
        onDone('Round updated.')
        return
      }

      const body = {
        driveId,
        name: form.name.trim(),
        mode: form.mode,
        dateTime: istInputToIso(form.dateTime),
        location: form.location.trim(),
      }
      await createRound(body)
      // D174 / D189: the first round can move Closed to InProgress.
      await onDriveReload?.()
      setSaving(false)
      onDone('Round created.')
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
    }
  }

  return (
    <Modal
      open
      onClose={close}
      title={editing ? 'Edit round' : 'Add round'}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={save}
            loading={saving}
            disabled={!dirty || (checked && !canSave)}
            className="w-full sm:w-auto"
          >
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="Could not save the round">
            <p>{failure}</p>
          </Alert>
        )}

        <Input
          label="Name"
          value={form.name}
          onChange={(event) => patch('name', event.target.value)}
          required
          maxLength={100}
          disabled={saving}
          error={checked ? errors.name : undefined}
          hint={
            editing
              ? 'A round that already has queue entries cannot be renamed.'
              : undefined
          }
        />

        <Select
          label="Mode"
          value={form.mode}
          onChange={(event) => patch('mode', event.target.value)}
          options={ROUND_MODES}
          required
          disabled={saving}
          error={checked ? errors.mode : undefined}
        />

        <Input
          label="Date and time (IST)"
          type="datetime-local"
          value={form.dateTime}
          onChange={(event) => patch('dateTime', event.target.value)}
          required
          disabled={saving}
          error={checked ? errors.dateTime : undefined}
        />

        <Input
          label="Location"
          value={form.location}
          onChange={(event) => patch('location', event.target.value)}
          maxLength={200}
          disabled={saving}
          error={checked ? errors.location : undefined}
          hint="Optional."
        />
      </div>
    </Modal>
  )
}
