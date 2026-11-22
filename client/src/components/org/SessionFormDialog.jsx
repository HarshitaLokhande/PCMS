import { useEffect, useId, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { toIstInputValue } from '../../utils/dates.js'
import { Alert, Button, Input, Modal, TagInput } from '../ui'

const NAME_MIN = 2
const NAME_MAX = 100
const GUIDELINES_MAX = 50
const MIN_BATCH = 2000
const MAX_BATCH = 2100
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
const RELOAD_STATUSES = [403, 409]

function isoToDateInput(value) {
  if (!value) return ''
  const text = toIstInputValue(value)
  return text ? text.slice(0, 10) : ''
}

function validateName(name) {
  const clean = name.trim()
  if (clean.length < NAME_MIN || clean.length > NAME_MAX) {
    return `Use ${NAME_MIN} to ${NAME_MAX} characters.`
  }
  return ''
}

function validateDate(text, label) {
  const trimmed = typeof text === 'string' ? text.trim() : ''
  if (!trimmed) return `Enter the ${label}.`
  if (!DATE_ONLY.test(trimmed)) return `Enter the ${label} as YYYY-MM-DD.`
  return ''
}

function parseBatches(tags) {
  if (!Array.isArray(tags) || tags.length === 0) {
    return { error: 'Add at least one eligible batch year.' }
  }
  const years = []
  const seen = new Set()
  for (const tag of tags) {
    const trimmed = String(tag).trim()
    if (!/^\d+$/.test(trimmed)) {
      return { error: 'Each batch must be a whole number year.' }
    }
    const year = Number(trimmed)
    if (year < MIN_BATCH || year > MAX_BATCH) {
      return { error: `Each batch year must be from ${MIN_BATCH} to ${MAX_BATCH}.` }
    }
    if (seen.has(year)) {
      return { error: 'Remove duplicate batch years.' }
    }
    seen.add(year)
    years.push(year)
  }
  return { value: years }
}

function sameBatches(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  return a.every((value, index) => value === b[index])
}

// Session dates stay as YYYY-MM-DD text (D38, D41). Never wrap them in new Date before sending.
export default function SessionFormDialog({ session, onCreate, onUpdate, onClose, onDone, onReload }) {
  const formId = useId()
  const isEdit = Boolean(session)
  const [name, setName] = useState(session?.name ?? '')
  const [startDate, setStartDate] = useState(isoToDateInput(session?.startDate))
  const [endDate, setEndDate] = useState(isoToDateInput(session?.endDate))
  const [batchTags, setBatchTags] = useState(
    Array.isArray(session?.eligibleBatches) ? session.eligibleBatches.map(String) : []
  )
  const [guidelinesVersion, setGuidelinesVersion] = useState(session?.guidelinesVersion ?? '')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({
    message: '',
    name: '',
    startDate: '',
    endDate: '',
    eligibleBatches: '',
    guidelinesVersion: '',
  })
  const failureRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const localNameError = validateName(name)
  const localStartError = validateDate(startDate, 'start date')
  const localEndError = validateDate(endDate, 'end date')
  let localOrderError = ''
  if (!localStartError && !localEndError && endDate.trim() <= startDate.trim()) {
    localOrderError = 'End date must be after start date.'
  }
  const batchesParsed = parseBatches(batchTags)
  const guidelines = guidelinesVersion.trim()
  const localGuidelinesError =
    guidelines.length > GUIDELINES_MAX
      ? `Use at most ${GUIDELINES_MAX} characters.`
      : ''

  function close() {
    if (!saving) onClose()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setChecked(true)

    if (
      localNameError ||
      localStartError ||
      localEndError ||
      localOrderError ||
      batchesParsed.error ||
      localGuidelinesError
    ) {
      return
    }

    setSaving(true)
    setFailure({
      message: '',
      name: '',
      startDate: '',
      endDate: '',
      eligibleBatches: '',
      guidelinesVersion: '',
    })

    try {
      if (isEdit) {
        const changes = {}
        const cleanName = name.trim()
        if (cleanName !== session.name) changes.name = cleanName
        if (startDate.trim() !== isoToDateInput(session.startDate)) changes.startDate = startDate.trim()
        if (endDate.trim() !== isoToDateInput(session.endDate)) changes.endDate = endDate.trim()
        if (!sameBatches(batchesParsed.value, session.eligibleBatches ?? [])) {
          changes.eligibleBatches = batchesParsed.value
        }
        const previousGuidelines = (session.guidelinesVersion ?? '').trim()
        if (guidelines && guidelines !== previousGuidelines) {
          changes.guidelinesVersion = guidelines
        }
        if (Object.keys(changes).length === 0) {
          setSaving(false)
          onClose()
          return
        }
        await onUpdate(session._id, changes)
        setSaving(false)
        onDone(`${cleanName} was saved.`)
      } else {
        const body = {
          name: name.trim(),
          startDate: startDate.trim(),
          endDate: endDate.trim(),
          eligibleBatches: batchesParsed.value,
        }
        if (guidelines) body.guidelinesVersion = guidelines
        await onCreate(body)
        setSaving(false)
        onDone(`${body.name} was added.`)
      }
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        name: fields.name ?? '',
        startDate: fields.startDate ?? '',
        endDate: fields.endDate ?? '',
        eligibleBatches: fields.eligibleBatches ?? '',
        guidelinesVersion: fields.guidelinesVersion ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
    }
  }

  const title = isEdit ? 'Edit session' : 'Add session'
  const failedTitle = isEdit ? 'The session was not saved' : 'The session was not added'

  return (
    <Modal
      open
      onClose={close}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} className="w-full sm:w-auto">
            {saving ? 'Saving...' : isEdit ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {failure.message && (
          <div ref={failureRef}>
            <Alert tone="error" title={failedTitle}>
              <p>{failure.message}</p>
            </Alert>
          </div>
        )}

        <Input
          label="Name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={NAME_MAX}
          autoComplete="off"
          error={(checked && localNameError) || failure.name || undefined}
          disabled={saving}
        />

        <Input
          label="Start date"
          required
          type="date"
          value={startDate}
          onChange={(event) => setStartDate(event.target.value)}
          error={(checked && localStartError) || failure.startDate || undefined}
          disabled={saving}
        />

        <Input
          label="End date"
          required
          type="date"
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
          error={
            (checked && (localEndError || localOrderError)) || failure.endDate || undefined
          }
          disabled={saving}
        />

        <TagInput
          label="Eligible batches"
          values={batchTags}
          onChange={setBatchTags}
          placeholder="Year, then Enter"
          hint={`Whole years from ${MIN_BATCH} to ${MAX_BATCH}. At least one.`}
          error={(checked && batchesParsed.error) || failure.eligibleBatches || undefined}
          disabled={saving}
        />

        <Input
          label="Guidelines version"
          value={guidelinesVersion}
          onChange={(event) => setGuidelinesVersion(event.target.value)}
          maxLength={GUIDELINES_MAX}
          autoComplete="off"
          hint="Optional, up to 50 characters."
          error={(checked && localGuidelinesError) || failure.guidelinesVersion || undefined}
          disabled={saving}
        />
      </form>
    </Modal>
  )
}
