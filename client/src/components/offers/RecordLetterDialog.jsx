import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { changeOfferStatus } from '../../api/offers.js'
import { Alert, Button, Input, Modal } from '../ui'

// D178: Record letter. Joining date stays as YYYY-MM-DD text; never turned into a Date.
export default function RecordLetterDialog({ offer, studentLabel, onClose, onDone, onReload }) {
  const [joiningDate, setJoiningDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState({ message: '', joiningDate: '' })

  const localDateError = joiningDate ? '' : 'Enter the joining date.'

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setChecked(true)
    if (localDateError) return

    setSaving(true)
    setFailure({ message: '', joiningDate: '' })
    try {
      await changeOfferStatus(offer.id, { status: 'OfferLetterReceived', joiningDate })
    } catch (error) {
      setFailure({
        message: errorMessage(error),
        joiningDate: fieldErrors(error).joiningDate ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone('Offer letter recorded.')
  }

  return (
    <Modal
      open
      onClose={close}
      title="Record offer letter"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={confirm}
            loading={saving}
            disabled={checked && Boolean(localDateError)}
            className="w-full sm:w-auto"
          >
            {saving ? 'Saving...' : 'Record letter'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <Alert tone="error" title="The letter was not recorded">
            <p>{failure.message}</p>
          </Alert>
        )}
        <p>Record the offer letter for {studentLabel}. Enter the joining date.</p>
        <Input
          label="Joining date"
          type="date"
          required
          value={joiningDate}
          onChange={(event) => setJoiningDate(event.target.value)}
          disabled={saving}
          error={failure.joiningDate || (checked && localDateError) || undefined}
        />
      </div>
    </Modal>
  )
}
