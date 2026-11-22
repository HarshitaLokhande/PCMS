import { useEffect, useId, useRef, useState } from 'react'
import { ApiError, errorMessage, fieldErrors } from '../../api/client.js'
import { Alert, Button, Input, Modal } from '../ui'

const NAME_MIN = 2
const NAME_MAX = 100
const RELOAD_STATUSES = [403, 409]

function validateName(name) {
  const clean = name.trim()
  if (clean.length < NAME_MIN || clean.length > NAME_MAX) {
    return `Use ${NAME_MIN} to ${NAME_MAX} characters.`
  }
  return ''
}

// Add or edit a department or category (name only). Same limits as createNamedSchema.
export default function NamedFormDialog({
  label,
  record,
  onCreate,
  onUpdate,
  onClose,
  onDone,
  onReload,
}) {
  const formId = useId()
  const isEdit = Boolean(record)
  const [name, setName] = useState(record?.name ?? '')
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState({ message: '', name: '' })
  const failureRef = useRef(null)

  useEffect(() => {
    if (failure.message) failureRef.current?.scrollIntoView({ block: 'nearest' })
  }, [failure.message])

  const localNameError = validateName(name)

  function close() {
    if (!saving) onClose()
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (saving) return
    setChecked(true)
    if (localNameError) return

    const cleanName = name.trim()
    setSaving(true)
    setFailure({ message: '', name: '' })

    try {
      if (isEdit) {
        const changes = {}
        if (cleanName !== record.name) changes.name = cleanName
        if (Object.keys(changes).length === 0) {
          setSaving(false)
          onClose()
          return
        }
        await onUpdate(record._id, changes)
        setSaving(false)
        onDone(`${cleanName} was saved.`)
      } else {
        await onCreate({ name: cleanName })
        setSaving(false)
        onDone(`${cleanName} was added.`)
      }
    } catch (error) {
      const fields = fieldErrors(error)
      setFailure({
        message: errorMessage(error),
        name: fields.name ?? '',
      })
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
    }
  }

  const title = isEdit ? `Edit ${label}` : `Add ${label}`
  const failedTitle = isEdit ? `The ${label} was not saved` : `The ${label} was not added`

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
      </form>
    </Modal>
  )
}
