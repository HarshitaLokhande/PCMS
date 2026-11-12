import { useId, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { closeDrive, completeDrive, lockCriteria, publishDrive, reopenDrive, unlockCriteria } from '../../api/drives.js'
import { Alert, Button, ButtonLink, Card, Input, Modal, Textarea } from '../ui'
import { formatDateTime, istInputToIso, zonedIsoToMs } from '../../utils/dates.js'
import { canReopenDrive } from '../../utils/driveRights.js'
import { driveStatusLabel } from '../../utils/statusTones.js'

const REASON_MIN = 5
const REASON_MAX = 500
const REASON_RULE = `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`
const actionButton = 'w-full md:w-auto'

function reasonError(reason) {
  const length = reason.trim().length
  return length < REASON_MIN || length > REASON_MAX ? REASON_RULE : ''
}

// D93: the new close time is in the future, after registration opens and not after the drive date.
function closeTimeError(text, dates = {}) {
  const iso = istInputToIso(text)
  if (!iso) return 'Enter the new closing date and time.'
  const closesAt = zonedIsoToMs(iso)
  if (closesAt <= Date.now()) return 'The new closing time must be in the future.'
  const opensAt = zonedIsoToMs(dates.registrationOpensAt)
  if (!Number.isNaN(opensAt) && closesAt <= opensAt) {
    return `The new closing time must be after registration opens (${formatDateTime(dates.registrationOpensAt)}).`
  }
  const driveDate = zonedIsoToMs(dates.driveDate)
  if (!Number.isNaN(driveDate) && closesAt > driveDate) {
    return `The new closing time must not be after the drive date (${formatDateTime(dates.driveDate)}).`
  }
  return ''
}

// Every action's dialog text, request and success message. The server decides; these only describe.
const ACTIONS = {
  publish: {
    title: 'Publish drive',
    confirm: 'Publish drive',
    busy: 'Publishing...',
    run: (id) => publishDrive(id),
    done: (drive) =>
      drive.criteriaLocked
        ? 'Drive published. The criteria were locked.'
        : 'Drive published. The criteria were not locked, so they can still be edited.',
  },
  close: {
    title: 'Close registration',
    confirm: 'Close registration',
    busy: 'Closing...',
    run: (id) => closeDrive(id),
    done: () => 'Registration closed.',
  },
  reopen: {
    title: 'Reopen registration',
    confirm: 'Reopen registration',
    busy: 'Reopening...',
    run: (id, form) =>
      reopenDrive(id, { reason: form.reason.trim(), registrationClosesAt: istInputToIso(form.closesAt) }),
    done: (drive) => `Registration reopened until ${formatDateTime(drive.dates?.registrationClosesAt)}.`,
  },
  unlock: {
    title: 'Unlock criteria',
    confirm: 'Unlock criteria',
    busy: 'Unlocking...',
    run: (id, form) => unlockCriteria(id, { reason: form.reason.trim() }),
    done: () => 'Criteria unlocked.',
  },
  lock: {
    title: 'Lock criteria',
    confirm: 'Lock criteria',
    busy: 'Locking...',
    run: (id) => lockCriteria(id),
    done: () => 'Criteria locked.',
  },
  complete: {
    title: 'Mark drive completed',
    confirm: 'Mark completed',
    busy: 'Completing...',
    run: (id) => completeDrive(id),
    done: () => 'Drive marked completed.',
  },
}

const EMPTY_FORM = { reason: '', closesAt: '' }

function refusal(error) {
  if (error instanceof ApiError && error.status === 404) return { title: 'Drive not found.', text: '', details: [] }
  const message = errorMessage(error)
  const details =
    error instanceof ApiError && Array.isArray(error.details)
      ? [...new Set(error.details.map((item) => item?.message).filter((text) => text && text !== message))]
      : []
  return { title: 'The server refused this action', text: message, details }
}

function DialogBody({ action, drive, form, errors, onChange, saving }) {
  if (action === 'publish') {
    return <p>Publishing opens this drive. Students whose programme and batch match a target will see it.</p>
  }
  if (action === 'close') {
    return <p>Registration closes now. Students can no longer register for this drive.</p>
  }
  if (action === 'lock') {
    return (
      <p>
        Locking stops changes to the company, session, level, owner department, dream flag, targets and
        registration dates until the criteria are unlocked again with a reason.
      </p>
    )
  }
  if (action === 'complete') {
    return <p>A completed drive can only be read. Nothing on it can be changed afterwards.</p>
  }

  const reasonField = (
    <Textarea
      label="Reason"
      required
      rows={3}
      maxLength={REASON_MAX}
      value={form.reason}
      onChange={(event) => onChange('reason', event.target.value)}
      disabled={saving}
      error={errors.reason}
      hint={`${REASON_MIN} to ${REASON_MAX} characters. ${form.reason.trim().length}/${REASON_MAX}`}
    />
  )

  if (action === 'unlock') {
    return (
      <div className="flex flex-col gap-4">
        <p>Unlocking lets the owner change the criteria and targets again. The unlock and its reason are recorded in the audit log.</p>
        {reasonField}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <p>
        Registration opens again until the new closing time. The reopen and its reason are recorded in the audit log.
      </p>
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-gray-600">Registration opened</dt>
          <dd className="text-gray-900">{formatDateTime(drive.dates?.registrationOpensAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Drive date</dt>
          <dd className="text-gray-900">{formatDateTime(drive.dates?.driveDate)}</dd>
        </div>
      </dl>
      {reasonField}
      <Input
        label="New closing date and time (IST)"
        type="datetime-local"
        required
        value={form.closesAt}
        onChange={(event) => onChange('closesAt', event.target.value)}
        disabled={saving}
        error={errors.closesAt}
        hint="In the future, after registration opened and not after the drive date."
      />
    </div>
  )
}

// D84, D99, D100: the owner's actions for the drive's current status. Mount only for a user who canManageDrive.
// reopenPolicy: { loading, value, error } for the registrationReopen setting.
// onDone(saved, message) and onRefused() reload the drive from the server and return a promise.
export default function DriveActions({ drive, user, reopenPolicy, onDone, onRefused }) {
  const [action, setAction] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState(null)
  const [saving, setSaving] = useState(false)
  const publishHintId = useId()

  const status = drive.status
  const targetCount = (drive.targets?.length ?? 0) + (drive.hiddenTargetCount ?? 0)
  const mayReopen = canReopenDrive(user, drive)

  function open(next) {
    if (saving) return
    setAction(next)
    setForm(EMPTY_FORM)
    setErrors({})
    setFailure(null)
  }

  function close() {
    if (!saving) setAction(null)
  }

  function change(field, value) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
  }

  function validate() {
    const next = {}
    if (action === 'unlock' || action === 'reopen') next.reason = reasonError(form.reason)
    if (action === 'reopen') next.closesAt = closeTimeError(form.closesAt, drive.dates)
    return Object.fromEntries(Object.entries(next).filter(([, message]) => message))
  }

  async function confirm() {
    if (saving || !action) return
    const found = validate()
    setErrors(found)
    setFailure(null)
    if (Object.keys(found).length > 0) return

    const config = ACTIONS[action]
    setSaving(true)
    let saved
    try {
      saved = await config.run(drive.id, form)
    } catch (error) {
      const fields = fieldErrors(error)
      setErrors({ reason: fields.reason, closesAt: fields.registrationClosesAt })
      setFailure(refusal(error))
      setSaving(false)
      // D109: the drive may have changed elsewhere; the dialog and its error stay until the user cancels.
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) onRefused()
      return
    }
    setAction(null)
    await onDone(saved, `${config.done(saved)} The drive is now ${driveStatusLabel(saved.status)}.`)
    setSaving(false)
  }

  const editLink = (
    <ButtonLink to={`/drives/${encodeURIComponent(drive.id)}/edit`} variant="secondary" className={actionButton}>
      Edit
    </ButtonLink>
  )
  const criteriaButton = drive.criteriaLocked ? (
    <Button variant="secondary" onClick={() => open('unlock')} disabled={saving} className={actionButton}>
      Unlock criteria
    </Button>
  ) : (
    <Button variant="secondary" onClick={() => open('lock')} disabled={saving} className={actionButton}>
      Lock criteria
    </Button>
  )

  let buttons = null
  let note = null
  if (status === 'Draft') {
    buttons = (
      <>
        {editLink}
        <Button
          onClick={() => open('publish')}
          disabled={saving || targetCount === 0}
          aria-describedby={targetCount === 0 ? publishHintId : undefined}
          className={actionButton}
        >
          Publish drive
        </Button>
      </>
    )
    if (targetCount === 0) {
      note = <p id={publishHintId}>Add at least one target before publishing.</p>
    }
  } else if (status === 'Open') {
    buttons = (
      <>
        {editLink}
        <Button variant="secondary" onClick={() => open('close')} disabled={saving} className={actionButton}>
          Close registration
        </Button>
        {criteriaButton}
      </>
    )
  } else if (status === 'Closed') {
    const showReopen = mayReopen && reopenPolicy.value === 'poOnly'
    buttons = (
      <>
        {editLink}
        {showReopen && (
          <Button onClick={() => open('reopen')} disabled={saving} className={actionButton}>
            Reopen registration
          </Button>
        )}
        {criteriaButton}
      </>
    )
    if (mayReopen && reopenPolicy.error) note = <p>{reopenPolicy.error}</p>
    else if (mayReopen && !reopenPolicy.loading && !showReopen) {
      note = <p>Reopening registration is turned off in the policy settings.</p>
    }
  } else if (status === 'InProgress') {
    buttons = (
      <>
        {editLink}
        <Button onClick={() => open('complete')} disabled={saving} className={actionButton}>
          Mark completed
        </Button>
      </>
    )
  } else if (status === 'Completed') {
    note = <p>This drive is completed.</p>
  }

  const config = action ? ACTIONS[action] : null

  return (
    <>
      <Card title="Actions">
        <div className="flex flex-col gap-3">
          {buttons && <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">{buttons}</div>}
          {note && <div className="text-sm text-gray-700">{note}</div>}
        </div>
      </Card>

      <Modal
        open={Boolean(config)}
        onClose={close}
        title={config?.title}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button onClick={confirm} loading={saving} className="w-full sm:w-auto">
              {saving ? config?.busy : config?.confirm}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <DialogBody action={action} drive={drive} form={form} errors={errors} onChange={change} saving={saving} />
          {failure && (
            <Alert tone="error" title={failure.title}>
              {failure.text && <p>{failure.text}</p>}
              {failure.details.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {failure.details.map((detail) => (
                    <li key={detail}>{detail}</li>
                  ))}
                </ul>
              )}
            </Alert>
          )}
        </div>
      </Modal>
    </>
  )
}
