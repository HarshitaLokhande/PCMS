import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { resolveReview } from '../../api/applications.js'
import ReviewCaseFacts from './ReviewCaseFacts.jsx'
import { Alert, Button, Modal, Textarea } from '../ui'

const REASON_MIN = 5
const REASON_MAX = 500
const REASON_ERROR = `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`
// The application is gone from the queue (missing, or no longer Applied with a Pending review).
const GONE_STATUSES = [404, 409]

const COPY = {
  approve: {
    title: 'Approve application',
    intro: 'Approving lets the application continue. Its status stays Applied.',
    confirm: 'Approve',
    busy: 'Approving...',
    variant: 'primary',
    failed: 'The application was not approved',
  },
  reject: {
    title: 'Reject application',
    intro: 'Rejecting sets the review and the application to Rejected.',
    confirm: 'Reject',
    busy: 'Rejecting...',
    variant: 'danger',
    failed: 'The application was not rejected',
  },
}

// D122, APP-16: approve or reject a held application with a recorded reason. The server stays the authority.
// onDecided(application) receives the saved application; onClose(gone) is told whether the row should leave the list.
export default function ReviewDecisionDialog({ application, decision, programmeName, onClose, onDecided }) {
  const copy = COPY[decision] ?? COPY.approve
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({ message: '', reason: '', gone: false })
  const failureRef = useRef(null)

  // On a phone the refusal can be below the visible part of the dialog.
  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const length = reason.trim().length
  const reasonError = length < REASON_MIN || length > REASON_MAX ? REASON_ERROR : ''

  function close() {
    if (!saving) onClose(failure.gone)
  }

  async function confirm() {
    if (saving || failure.gone) return
    setChecked(true)
    if (reasonError) return
    setSaving(true)
    setFailure({ message: '', reason: '', gone: false })
    let saved
    try {
      saved = await resolveReview(application.id, { decision, reason })
    } catch (error) {
      setFailure({
        message: errorMessage(error),
        reason: fieldErrors(error).reason ?? '',
        gone: error instanceof ApiError && GONE_STATUSES.includes(error.status),
      })
      setSaving(false)
      return
    }
    setSaving(false)
    onDecided(saved)
  }

  return (
    <Modal
      open
      onClose={close}
      title={copy.title}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            {failure.gone ? 'Close' : 'Cancel'}
          </Button>
          <Button
            variant={copy.variant}
            onClick={confirm}
            loading={saving}
            disabled={failure.gone}
            className="w-full sm:w-auto"
          >
            {saving ? copy.busy : copy.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p>{copy.intro}</p>
        <div className="rounded-md border border-gray-200 p-3">
          <ReviewCaseFacts application={application} programmeName={programmeName} />
        </div>
        <Textarea
          label="Reason"
          required
          rows={4}
          maxLength={REASON_MAX}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={saving || failure.gone}
          error={failure.reason || (checked && reasonError) || undefined}
          hint={`${REASON_MIN} to ${REASON_MAX} characters. ${length}/${REASON_MAX}`}
        />
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title={copy.failed}>
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}
      </div>
    </Modal>
  )
}
