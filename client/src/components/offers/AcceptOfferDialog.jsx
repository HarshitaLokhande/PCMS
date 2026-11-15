import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { acceptOffer } from '../../api/offers.js'
import { Alert, Button, Modal } from '../ui'

// D177: student accept after OfferLetterReceived. onDone after success; onReload after 409.
export default function AcceptOfferDialog({ offer, companyName, roleLabel, onClose, onDone, onReload }) {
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
      await acceptOffer(offer.id)
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && error.status === 409) onReload?.()
      return
    }
    setSaving(false)
    onDone('Offer accepted.')
  }

  return (
    <Modal
      open
      onClose={close}
      title="Accept offer"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button onClick={confirm} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Accepting...' : 'Accept'}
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
        <p>
          Accept the offer from {companyName} for {roleLabel}?
        </p>
      </div>
    </Modal>
  )
}
