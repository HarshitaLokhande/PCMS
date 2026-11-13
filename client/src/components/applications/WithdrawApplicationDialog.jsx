import { useState } from 'react'
import { errorMessage, fieldErrors } from '../../api/client.js'
import { withdrawApplication } from '../../api/applications.js'
import { Alert, Button, Modal, Textarea } from '../ui'

const NOTE_MAX = 500

// D121, D129: optional note, confirm, and the server's message when it refuses.
// onWithdrawn(application) receives the saved application.
export default function WithdrawApplicationDialog({ application, driveName, onClose, onWithdrawn }) {
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({ message: '', note: '' })

  const tooLong = note.trim().length > NOTE_MAX

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving || tooLong) return
    setSaving(true)
    setFailure({ message: '', note: '' })
    let saved
    try {
      saved = await withdrawApplication(application.id, { note })
    } catch (error) {
      setFailure({ message: errorMessage(error), note: fieldErrors(error).note ?? '' })
      setSaving(false)
      return
    }
    setSaving(false)
    onWithdrawn(saved)
  }

  return (
    <Modal
      open
      onClose={close}
      title="Withdraw application"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} loading={saving} disabled={tooLong} className="w-full sm:w-auto">
            {saving ? 'Withdrawing...' : 'Withdraw'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p>
          Withdraw your application to {driveName}? A withdrawn application cannot be submitted again for this
          drive.
        </p>
        <Textarea
          label="Note (optional)"
          rows={3}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          disabled={saving}
          error={failure.note || (tooLong ? `Keep the note to ${NOTE_MAX} characters.` : undefined)}
          hint={`Up to ${NOTE_MAX} characters. ${note.trim().length}/${NOTE_MAX}`}
        />
        {failure.message && (
          <Alert tone="error" title="The application was not withdrawn">
            <p>{failure.message}</p>
          </Alert>
        )}
      </div>
    </Modal>
  )
}
