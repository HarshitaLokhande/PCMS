import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { changeApplicationStatus } from '../../api/applications.js'
import { Alert, Button, Modal, Textarea } from '../ui'

const NOTE_MIN = 5
const NOTE_MAX = 500

const COPY = {
  shortlist: {
    status: 'Shortlisted',
    title: 'Shortlist applicant',
    intro: 'Mark this application as Shortlisted.',
    confirm: 'Confirm',
    busy: 'Saving...',
    failed: 'The application was not shortlisted',
    done: 'Applicant shortlisted.',
    variant: 'primary',
  },
  inRound: {
    status: 'InRound',
    title: 'Move to round',
    intro: 'Mark this application as In round.',
    confirm: 'Confirm',
    busy: 'Saving...',
    failed: 'The application was not moved to a round',
    done: 'Applicant moved to round.',
    variant: 'primary',
  },
  reject: {
    status: 'Rejected',
    title: 'Reject applicant',
    intro: 'Mark this application as Rejected.',
    confirm: 'Confirm',
    busy: 'Rejecting...',
    failed: 'The application was not rejected',
    done: 'Applicant rejected.',
    variant: 'danger',
  },
}

function noteError(note) {
  const length = note.trim().length
  if (length === 0) return ''
  if (length < NOTE_MIN || length > NOTE_MAX) {
    return `When filled, the note must be ${NOTE_MIN} to ${NOTE_MAX} characters.`
  }
  return ''
}

// D174: Shortlist, Move to round or Reject with an optional note. onDone(message) after success;
// onReload() after success and after a 409 or 403 so the list and drive stay in sync.
export default function ChangeApplicationStatusDialog({ action, application, onClose, onDone, onReload }) {
  const copy = COPY[action]
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState({ message: '', note: '' })

  const localNoteError = noteError(note)
  const studentLabel = application.snapshot?.name || application.snapshot?.enrollmentNo || 'this student'

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving || !copy) return
    setChecked(true)
    if (localNoteError) return

    setSaving(true)
    setFailure({ message: '', note: '' })
    try {
      await changeApplicationStatus(application.id, { status: copy.status, note })
    } catch (error) {
      setFailure({ message: errorMessage(error), note: fieldErrors(error).note ?? '' })
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone(copy.done)
  }

  if (!copy) return null

  return (
    <Modal
      open
      onClose={close}
      title={copy.title}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            variant={copy.variant}
            onClick={confirm}
            loading={saving}
            disabled={checked && Boolean(localNoteError)}
            className="w-full sm:w-auto"
          >
            {saving ? copy.busy : copy.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <Alert tone="error" title={copy.failed}>
            <p>{failure.message}</p>
          </Alert>
        )}
        <p>
          {copy.intro} Student: {studentLabel}.
        </p>
        <Textarea
          label="Note (optional)"
          rows={3}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={saving}
          error={failure.note || (checked && localNoteError) || undefined}
          hint={`When filled, ${NOTE_MIN} to ${NOTE_MAX} characters. ${note.trim().length}/${NOTE_MAX}`}
        />
      </div>
    </Modal>
  )
}
