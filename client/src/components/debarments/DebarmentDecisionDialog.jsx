import { useEffect, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { decideDebarment } from '../../api/debarments.js'
import { debarmentReasonWords } from '../../utils/debarmentRights.js'
import { Alert, Button, Input, Modal, Textarea } from '../ui'
import DebarmentStatusBadge from './DebarmentStatusBadge.jsx'

const REASON_MIN = 5
const REASON_MAX = 500
const REASON_ERROR = `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`
const DRIVES_ERROR = 'Enter a whole number from 1 to 20, or leave it empty for the server default.'
const RELOAD_STATUSES = [403, 409]

const COPY = {
  confirm: {
    title: 'Confirm debarment',
    intro: 'Confirming blocks the student from the drives this debarment covers.',
    confirm: 'Confirm',
    busy: 'Confirming...',
    variant: 'primary',
    failed: 'The debarment was not confirmed',
    done: 'Debarment confirmed.',
  },
  waive: {
    title: 'Waive debarment',
    intro: 'Waiving lifts this debarment so it no longer blocks the student.',
    confirm: 'Waive',
    busy: 'Waiving...',
    variant: 'warning',
    failed: 'The debarment was not waived',
    done: 'Debarment waived.',
  },
}

function reasonError(reason) {
  const length = reason.trim().length
  if (length < REASON_MIN || length > REASON_MAX) return REASON_ERROR
  return ''
}

// Empty means the server uses debarDrivesDefault; the screen never reads the policy endpoint (D182).
function parseDrivesRemaining(text) {
  const trimmed = typeof text === 'string' ? text.trim() : ''
  if (!trimmed) return { value: undefined }
  if (!/^\d+$/.test(trimmed)) return { error: DRIVES_ERROR }
  const value = Number(trimmed)
  if (value < 1 || value > 20) return { error: DRIVES_ERROR }
  return { value }
}

function studentLabel(debarment) {
  return debarment.student?.name || debarment.student?.enrollmentNo || 'the student'
}

function driveLabel(debarment) {
  const company = debarment.drive?.companyName
  const role = debarment.drive?.roleTitle
  if (company && role) return `${company} (${role})`
  return company || role || '-'
}

// D164 / D182: confirm or waive with a recorded reason. After 409 or 403 the list reloads; the dialog stays open.
export default function DebarmentDecisionDialog({ debarment, decision, onClose, onDone, onReload }) {
  const copy = COPY[decision] ?? COPY.confirm
  const [reason, setReason] = useState('')
  const [drivesText, setDrivesText] = useState('')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({ message: '', reason: '', drivesRemaining: '' })
  const failureRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const localReasonError = reasonError(reason)
  const drivesParsed = decision === 'confirm' ? parseDrivesRemaining(drivesText) : { value: undefined }
  const localDrivesError = drivesParsed.error || ''

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving || !copy) return
    setChecked(true)
    if (localReasonError || localDrivesError) return

    setSaving(true)
    setFailure({ message: '', reason: '', drivesRemaining: '' })
    try {
      const payload = { decision, reason }
      if (decision === 'confirm' && drivesParsed.value !== undefined) {
        payload.drivesRemaining = drivesParsed.value
      }
      await decideDebarment(debarment.id, payload)
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        reason: fields.reason ?? '',
        drivesRemaining: fields.drivesRemaining ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone(copy.done)
  }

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
            disabled={checked && Boolean(localReasonError || localDrivesError)}
            className="w-full sm:w-auto"
          >
            {saving ? copy.busy : copy.confirm}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title={copy.failed}>
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}
        <p>{copy.intro}</p>
        <dl className="grid grid-cols-1 gap-2 rounded-md border border-gray-200 p-3 text-sm">
          <div className="min-w-0">
            <dt className="text-gray-600">Student</dt>
            <dd className="break-words text-gray-900">{studentLabel(debarment)}</dd>
            {debarment.student?.enrollmentNo && (
              <dd className="text-gray-700">Enrollment no. {debarment.student.enrollmentNo}</dd>
            )}
          </div>
          <div className="min-w-0">
            <dt className="text-gray-600">Drive</dt>
            <dd className="break-words text-gray-900">{driveLabel(debarment)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-gray-600">Reason</dt>
            <dd className="break-words text-gray-900">{debarmentReasonWords(debarment.reason)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-gray-600">Status</dt>
            <dd className="mt-0.5">
              <DebarmentStatusBadge status={debarment.status} />
            </dd>
          </div>
        </dl>
        {decision === 'confirm' && (
          <Input
            label="Drives remaining"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={drivesText}
            onChange={(event) => setDrivesText(event.target.value)}
            disabled={saving}
            error={failure.drivesRemaining || (checked && localDrivesError) || undefined}
            hint="Optional. Whole number from 1 to 20. Leave empty to use the server default."
          />
        )}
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
        {decision === 'waive' && (
          <p className="text-sm text-gray-700">The student will be notified.</p>
        )}
      </div>
    </Modal>
  )
}
