import { useEffect, useMemo, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { listAssignments } from '../../api/assignments.js'
import { createPanel, updatePanel } from '../../api/interviews.js'
import { Alert, Button, Checkbox, Input, Modal } from '../ui'

function emptyForm() {
  return { name: '', room: '', volunteerIds: [] }
}

function formFromPanel(panel) {
  if (!panel) return emptyForm()
  return {
    name: panel.name || '',
    room: panel.room || '',
    volunteerIds: (panel.volunteerIds || []).map(String),
  }
}

function sortedEqual(a, b) {
  const left = [...(a || [])].map(String).sort()
  const right = [...(b || [])].map(String).sort()
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function validate(form) {
  const errors = {}
  const name = form.name.trim()
  const room = form.room.trim()
  if (!name) errors.name = 'Enter a name.'
  else if (name.length > 100) errors.name = 'Use at most 100 characters.'
  if (!room) errors.room = 'Enter a room.'
  else if (room.length > 100) errors.room = 'Use at most 100 characters.'
  if (form.volunteerIds.length > 20) errors.volunteers = 'Choose at most 20 volunteers.'
  return errors
}

function isInterviewVolunteer(assignment) {
  return (
    assignment?.user?.role === 'volunteer' &&
    Array.isArray(assignment.functions) &&
    assignment.functions.includes('interview_rooms')
  )
}

// D190 / D199 / D208: create or edit a panel; volunteers from active interview_rooms assignments.
export default function PanelDialog({
  roundId,
  driveId,
  panel = null,
  onClose,
  onDone,
  onReload,
}) {
  const editing = Boolean(panel)
  const initial = formFromPanel(panel)
  const [form, setForm] = useState(initial)
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [volunteers, setVolunteers] = useState({ key: null, items: [], error: '' })

  const loadKey = `${driveId}|volunteers`

  useEffect(() => {
    if (!driveId) return undefined
    const controller = new AbortController()
    listAssignments(
      { driveId, active: true, limit: 100 },
      { signal: controller.signal }
    )
      .then(({ items }) => {
        const rows = (items || []).filter(isInterviewVolunteer)
        setVolunteers({ key: loadKey, items: rows, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setVolunteers({
          key: loadKey,
          items: [],
          error: `Volunteers could not be loaded. ${errorMessage(error)}`,
        })
      })
    return () => controller.abort()
  }, [driveId, loadKey])

  const volunteerOptions = useMemo(
    () =>
      volunteers.items.map((row) => ({
        id: String(row.userId ?? row.user?.id ?? ''),
        name: row.user?.name || 'Unknown',
      })),
    [volunteers.items]
  )

  const errors = validate(form)
  const nameChanged = form.name.trim() !== (initial.name || '').trim()
  const roomChanged = form.room.trim() !== (initial.room || '').trim()
  const volunteersChanged = !sortedEqual(form.volunteerIds, initial.volunteerIds)
  const dirty = !editing || nameChanged || roomChanged || volunteersChanged
  const canSave = dirty && Object.keys(errors).length === 0
  const volunteersLoading = volunteers.key !== loadKey

  function close() {
    if (!saving) onClose()
  }

  function patch(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function toggleVolunteer(id, checkedValue) {
    setForm((current) => {
      const next = checkedValue
        ? [...new Set([...current.volunteerIds, id])]
        : current.volunteerIds.filter((value) => value !== id)
      return { ...current, volunteerIds: next }
    })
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
        if (roomChanged) body.room = form.room.trim()
        if (volunteersChanged) body.volunteerIds = form.volunteerIds
        await updatePanel(panel.id, body)
      } else {
        const body = {
          roundId,
          name: form.name.trim(),
          room: form.room.trim(),
        }
        if (form.volunteerIds.length > 0) body.volunteerIds = form.volunteerIds
        await createPanel(body)
      }
      setSaving(false)
      onDone(editing ? 'Panel updated.' : 'Panel created.')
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
      title={editing ? 'Edit panel' : 'Add panel'}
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
          <Alert tone="error" title="Could not save the panel">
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
        />

        <Input
          label="Room"
          value={form.room}
          onChange={(event) => patch('room', event.target.value)}
          required
          maxLength={100}
          disabled={saving}
          error={checked ? errors.room : undefined}
        />

        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-gray-800">Volunteers</legend>
          {volunteers.error && (
            <Alert tone="warning" className="mb-3">
              {volunteers.error}
            </Alert>
          )}
          {volunteersLoading ? (
            <p className="text-sm text-gray-600">Loading volunteers...</p>
          ) : volunteerOptions.length === 0 ? (
            <p className="text-sm break-words text-gray-600">
              No volunteers are assigned to interview rooms on this drive yet. Assign them in the
              Assignments section above.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {volunteerOptions.map((row) => (
                <li key={row.id}>
                  <Checkbox
                    label={row.name}
                    checked={form.volunteerIds.includes(row.id)}
                    onChange={(value) => toggleVolunteer(row.id, value)}
                    disabled={saving}
                  />
                </li>
              ))}
            </ul>
          )}
          {checked && errors.volunteers && (
            <p className="mt-1 text-sm text-red-700">{errors.volunteers}</p>
          )}
        </fieldset>
      </div>
    </Modal>
  )
}
