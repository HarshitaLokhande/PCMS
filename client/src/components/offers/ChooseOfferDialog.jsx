import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { chooseOffer } from '../../api/offers.js'
import { Alert, Button, Modal } from '../ui'

// D177: confirm choose; other offers in the set will be declined. onDone after success; onReload after 409.
export default function ChooseOfferDialog({ offer, companyName, roleLabel, onClose, onDone, onReload }) {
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
      await chooseOffer(offer.id)
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && error.status === 409) onReload?.()
      return
    }
    setSaving(false)
    onDone('Offer chosen. Your other offers in the choice set were declined.')
  }

  return (
    <Modal
      open
      onClose={close}
      title="Choose this offer"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button onClick={confirm} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Choosing...' : 'Choose this offer'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="The offer was not chosen">
            <p>{failure}</p>
          </Alert>
        )}
        <p>
          Choose the offer from {companyName} for {roleLabel}? Your other offers will be declined.
        </p>
      </div>
    </Modal>
  )
}
