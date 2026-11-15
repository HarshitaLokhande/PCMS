import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { changeOfferStatus } from '../../api/offers.js'
import { Alert, Button, Modal } from '../ui'

// D178: Accept on behalf after OfferLetterReceived.
export default function StaffAcceptOfferDialog({ offer, studentLabel, onClose, onDone, onReload }) {
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setSaving(true)
    setFailure('')
    try {
      await changeOfferStatus(offer.id, { status: 'Accepted' })
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone('Offer accepted on the student\'s behalf.')
  }

  return (
    <Modal
      open
      onClose={close}
      title="Accept on behalf"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button onClick={confirm} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Accepting...' : 'Accept on behalf'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="The offer was not accepted">
            <p>{failure}</p>
          </Alert>
        )}
        <p>Accept this offer on behalf of {studentLabel}?</p>
      </div>
    </Modal>
  )
}
