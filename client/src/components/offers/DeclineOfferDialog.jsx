import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { declineOffer } from '../../api/offers.js'
import { Alert, Button, Modal, Textarea } from '../ui'

const REASON_MIN = 5
const REASON_MAX = 500

function reasonError(reason) {
  const length = reason.trim().length
  if (length < REASON_MIN || length > REASON_MAX) {
    return `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`
  }
  return ''
}

// D177 / APP-10: student decline; stays placed and blocked. onDone after success; onReload after 409.
export default function DeclineOfferDialog({ offer, companyName, roleLabel, onClose, onDone, onReload }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState({ message: '', reason: '' })

  const localReasonError = reasonError(reason)

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setChecked(true)
    if (localReasonError) return

    setSaving(true)
    setFailure({ message: '', reason: '' })
    try {
      await declineOffer(offer.id, reason)
    } catch (error) {
      setFailure({ message: errorMessage(error), reason: fieldErrors(error).reason ?? '' })
      setSaving(false)
      if (error instanceof ApiError && error.status === 409) onReload?.()
      return
    }
    setSaving(false)
    onDone('Offer declined. You stay counted as placed and blocked from normal drives.')
  }

  return (
    <Modal
      open
      onClose={close}
      title="Decline offer"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={confirm}
            loading={saving}
            disabled={checked && Boolean(localReasonError)}
            className="w-full sm:w-auto"
          >
            {saving ? 'Declining...' : 'Decline'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <Alert tone="error" title="The offer was not declined">
            <p>{failure.message}</p>
          </Alert>
        )}
        <p>
          Decline the offer from {companyName} for {roleLabel}? You stay counted as placed and blocked from
          normal drives.
        </p>
        <Textarea
          label="Reason"
          required
          rows={3}
          maxLength={REASON_MAX}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={saving}
          error={failure.reason || (checked && localReasonError) || undefined}
          hint={`${REASON_MIN} to ${REASON_MAX} characters. ${reason.trim().length}/${REASON_MAX}`}
        />
      </div>
    </Modal>
  )
}
