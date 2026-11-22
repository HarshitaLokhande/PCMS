import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { moderateExperience } from '../../api/experiences.js'
import { Alert, Button, Modal, Textarea } from '../ui'

const REASON_MIN = 5
const REASON_MAX = 500
const REASON_ERROR = `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`
const RELOAD_STATUSES = [403, 409]

export default function RejectExperienceDialog({ entry, onClose, onDone, onErrorReload }) {
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({ message: '', reason: '' })
  const failureRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const localReasonError =
    reason.trim().length < REASON_MIN || reason.trim().length > REASON_MAX ? REASON_ERROR : ''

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
      await moderateExperience(entry.id, { action: 'reject', reason: reason.trim() })
      setSaving(false)
      onDone('Experience rejected.')
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        reason: fields.reason ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onErrorReload?.(errorMessage(error))
      }
    }
  }

  return (
    <Modal
      open
      onClose={close}
      title="Reject experience"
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
            {saving ? 'Rejecting...' : 'Reject'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title="The experience was not rejected">
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}
        <p>
          Reject{' '}
          <span className="font-medium break-words">
            {entry.company} ({entry.role})
          </span>
          .
        </p>
        <Textarea
          label="Reason"
          required
          rows={4}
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
