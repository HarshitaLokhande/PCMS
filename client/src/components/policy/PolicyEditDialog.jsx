import { useEffect, useId, useRef, useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { updatePolicy } from '../../api/policy.js'
import { Alert, Button, Checkbox, Input, Modal, Select, Textarea } from '../ui'
import { POLICY_REASON_MAX, POLICY_REASON_MIN } from '../../utils/policyMeta.js'

const BOOLEAN_OPTIONS = [
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
]

function valuesEqual(a, b) {
  return Object.is(a, b)
}

function reasonError(reason) {
  const clean = reason.trim()
  if (clean.length < POLICY_REASON_MIN) return 'Enter a reason for the change.'
  if (clean.length > POLICY_REASON_MAX) {
    return `Use at most ${POLICY_REASON_MAX} characters.`
  }
  return ''
}

function parseNumberText(text) {
  const clean = text.trim()
  if (clean === '' || !/^\d+$/.test(clean)) {
    return { ok: false, error: 'Enter a whole number using digits only.' }
  }
  return { ok: true, value: Number(clean) }
}

function draftFromValue(meta, value) {
  if (meta.type === 'boolean') return { kind: 'boolean', text: value ? 'true' : 'false' }
  if (meta.type === 'number') return { kind: 'number', text: value == null ? '' : String(value) }
  if (meta.type === 'nullableNumber') {
    const unlimited = value === null
    return {
      kind: 'nullableNumber',
      unlimited,
      text: unlimited || value == null ? '' : String(value),
    }
  }
  if (meta.type === 'select') return { kind: 'select', text: value == null ? '' : String(value) }
  return { kind: 'unknown', text: value == null ? '' : String(value) }
}

function resolveDraft(meta, draft) {
  if (meta.type === 'boolean') {
    if (draft.text !== 'true' && draft.text !== 'false') {
      return { ok: false, error: 'Choose Yes or No.' }
    }
    return { ok: true, value: draft.text === 'true' }
  }
  if (meta.type === 'number') return parseNumberText(draft.text)
  if (meta.type === 'nullableNumber') {
    if (draft.unlimited) return { ok: true, value: null }
    return parseNumberText(draft.text)
  }
  if (meta.type === 'select') {
    const allowed = meta.options?.some((option) => option.value === draft.text)
    if (!allowed) return { ok: false, error: 'Choose a valid option.' }
    return { ok: true, value: draft.text }
  }
  return { ok: false, error: 'This setting cannot be edited here.' }
}

// Admin-only edit dialog. Client checks reason length; the server stays the authority.
export default function PolicyEditDialog({ setting, meta, onClose, onSaved }) {
  const formId = useId()
  const [draft, setDraft] = useState(() => draftFromValue(meta, setting.value))
  const [reason, setReason] = useState('')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [localError, setLocalError] = useState('')
  const [serverError, setServerError] = useState('')
  const failureRef = useRef(null)

  useEffect(() => {
    if (serverError || localError) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [serverError, localError])

  const resolved = resolveDraft(meta, draft)
  const nextValue = resolved.ok ? resolved.value : undefined
  const unchanged = resolved.ok && valuesEqual(nextValue, setting.value)
  const reasonTrimmed = reason.trim()
  const reasonProblem = reasonError(reason)
  const saveDisabled = saving || !resolved.ok || unchanged || reasonTrimmed === ''

  function close() {
    if (!saving) onClose()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setChecked(true)
    setServerError('')
    setLocalError('')

    const parsed = resolveDraft(meta, draft)
    if (!parsed.ok) {
      setLocalError(parsed.error)
      return
    }
    const reasonIssue = reasonError(reason)
    if (reasonIssue) {
      setLocalError(reasonIssue)
      return
    }
    if (valuesEqual(parsed.value, setting.value)) {
      setLocalError('Change the value before saving.')
      return
    }

    setSaving(true)
    try {
      await updatePolicy(setting.key, { value: parsed.value, reason: reason.trim() })
      setSaving(false)
      onSaved()
    } catch (error) {
      setSaving(false)
      if (error instanceof ApiError && (error.status === 400 || error.status === 409)) {
        setServerError(errorMessage(error))
        return
      }
      setServerError(errorMessage(error))
    }
  }

  const selectOptions =
    meta.type === 'boolean'
      ? BOOLEAN_OPTIONS
      : (meta.options ?? []).map((option) => ({ value: option.value, label: option.label }))

  return (
    <Modal
      open
      onClose={close}
      title={`Edit ${meta.label}`}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} disabled={saveDisabled} className="w-full sm:w-auto">
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {(serverError || (checked && localError)) && (
          <div ref={failureRef}>
            <Alert tone="error" title="The setting was not saved">
              <p>{serverError || localError}</p>
            </Alert>
          </div>
        )}

        <div>
          <p className="text-base font-medium text-gray-900">{meta.label}</p>
          <p className="mt-1 text-sm text-gray-600">{meta.help}</p>
        </div>

        {meta.type === 'boolean' && (
          <Select
            label="Value"
            required
            options={selectOptions}
            value={draft.text}
            onChange={(event) => setDraft({ kind: 'boolean', text: event.target.value })}
            disabled={saving}
          />
        )}

        {meta.type === 'number' && (
          <Input
            label="Value"
            required
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={draft.text}
            onChange={(event) => setDraft({ kind: 'number', text: event.target.value })}
            disabled={saving}
            error={checked && !resolved.ok ? resolved.error : undefined}
          />
        )}

        {meta.type === 'nullableNumber' && (
          <>
            <Checkbox
              label="Unlimited"
              description="No cap on dream offers."
              checked={draft.unlimited}
              onChange={(unlimited) =>
                setDraft({
                  kind: 'nullableNumber',
                  unlimited,
                  text: unlimited ? '' : draft.text,
                })
              }
              disabled={saving}
            />
            {!draft.unlimited && (
              <Input
                label="Maximum"
                required
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={draft.text}
                onChange={(event) =>
                  setDraft({ kind: 'nullableNumber', unlimited: false, text: event.target.value })
                }
                disabled={saving}
                error={checked && !resolved.ok ? resolved.error : undefined}
              />
            )}
          </>
        )}

        {meta.type === 'select' && (
          <Select
            label="Value"
            required
            options={selectOptions}
            value={draft.text}
            onChange={(event) => setDraft({ kind: 'select', text: event.target.value })}
            disabled={saving}
          />
        )}

        <Textarea
          label="Reason for the change"
          required
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={POLICY_REASON_MAX}
          disabled={saving}
          hint={`Required. ${POLICY_REASON_MIN} to ${POLICY_REASON_MAX} characters.`}
          error={checked && reasonProblem ? reasonProblem : undefined}
        />
      </form>
    </Modal>
  )
}
