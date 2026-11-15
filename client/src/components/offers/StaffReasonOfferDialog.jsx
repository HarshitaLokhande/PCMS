import { useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { changeOfferStatus, overrideOffer } from '../../api/offers.js'
import { Alert, Button, Modal, Textarea } from '../ui'

const REASON_MIN = 5
const REASON_MAX = 500

const COPY = {
  decline: {
    title: 'Decline offer',
    intro: (name) => `Decline the offer for ${name}. The student stays counted as placed and blocked from normal drives.`,
    confirm: 'Decline',
    busy: 'Declining...',
    failed: 'The offer was not declined',
    done: 'Offer declined.',
    variant: 'danger',
    mode: 'status',
    status: 'Declined',
  },
  cancel: {
    title: 'Cancel by company',
    intro: (name) => `Cancel the offer for ${name} because the company withdrew it.`,
    confirm: 'Cancel by company',
    busy: 'Cancelling...',
    failed: 'The offer was not cancelled',
    done: 'Offer cancelled by the company.',
    variant: 'danger',
    mode: 'status',
    status: 'CancelledByCompany',
  },
  override: {
    title: 'Override final offer',
    intro: (name) => `Override the system fallback and make this offer final for ${name}.`,
    confirm: 'Override',
    busy: 'Overriding...',
    failed: 'The offer was not overridden',
    done: 'Final offer overridden.',
    variant: 'danger',
    mode: 'override',
    warning:
      'This replaces the student\'s current final offer. The change is logged in the audit trail.',
  },
}

function reasonError(reason) {
  const length = reason.trim().length
  if (length < REASON_MIN || length > REASON_MAX) {
    return `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`
  }
  return ''
}

// D178: Decline, Cancel by company, or Override. Reason required. Reload after 409 or 403.
export default function StaffReasonOfferDialog({ action, offer, studentLabel, onClose, onDone, onReload }) {
  const copy = COPY[action]
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [checked, setChecked] = useState(false)
  const [failure, setFailure] = useState({ message: '', reason: '' })

  const localReasonError = reasonError(reason)

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving || !copy) return
    setChecked(true)
    if (localReasonError) return

    setSaving(true)
    setFailure({ message: '', reason: '' })
    try {
      if (copy.mode === 'override') {
        await overrideOffer(offer.id, reason)
      } else {
        await changeOfferStatus(offer.id, { status: copy.status, reason })
      }
    } catch (error) {
      setFailure({ message: errorMessage(error), reason: fieldErrors(error).reason ?? '' })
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
            disabled={checked && Boolean(localReasonError)}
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
        {copy.warning && (
          <Alert tone="warning" title="Logged override">
            <p>{copy.warning}</p>
          </Alert>
        )}
        <p>{copy.intro(studentLabel)}</p>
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
