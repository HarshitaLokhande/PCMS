import { useState } from 'react'
import { errorMessage, fieldErrors } from '../../api/client.js'
import { removeEntry } from '../../api/interviews.js'
import { Alert, Button, Modal, Textarea } from '../ui'

const REASON_MIN = 5
const REASON_MAX = 500

// D200 / D213: staff remove a NotArrived entry with a required reason.
export default function RemoveEntryDialog({ entry, onClose, onRemoved }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({ message: '', reason: '' })

  const trimmed = reason.trim()
  const tooShort = trimmed.length > 0 && trimmed.length < REASON_MIN
  const tooLong = trimmed.length > REASON_MAX
  const canSubmit = trimmed.length >= REASON_MIN && trimmed.length <= REASON_MAX

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving || !canSubmit) return
    setSaving(true)
    setFailure({ message: '', reason: '' })
    try {
      await removeEntry(entry.id, trimmed)
    } catch (error) {
      setFailure({ message: errorMessage(error), reason: fieldErrors(error).reason ?? '' })
      setSaving(false)
      return
    }
    setSaving(false)
    onRemoved()
  }

  const name = entry?.name || 'this student'

  return (
    <Modal
      open
      onClose={close}
      title="Remove from queue"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={confirm}
            loading={saving}
            disabled={!canSubmit}
            className="w-full sm:w-auto"
          >
            {saving ? 'Removing...' : 'Remove from queue'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <Alert tone="error" title="The entry was not removed">
            <p>{failure.message}</p>
          </Alert>
        )}
        <p>
          Remove {name}
          {entry?.enrollmentNo ? ` (${entry.enrollmentNo})` : ''} from the queue? They can be added again
          later.
        </p>
        <Textarea
          label="Reason"
          required
          rows={4}
          maxLength={REASON_MAX}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={saving}
          error={
            failure.reason ||
            (tooShort ? `Enter at least ${REASON_MIN} characters.` : undefined) ||
            (tooLong ? `Keep the reason to ${REASON_MAX} characters.` : undefined)
          }
          hint={`${REASON_MIN} to ${REASON_MAX} characters. ${trimmed.length}/${REASON_MAX}`}
        />
      </div>
    </Modal>
  )
}
