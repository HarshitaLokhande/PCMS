import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { moderateExperience } from '../../api/experiences.js'
import { Alert, Button, Modal } from '../ui'

const RELOAD_STATUSES = [403, 409]

export default function AnonymizeExperienceDialog({ entry, onClose, onDone, onErrorReload }) {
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
      await moderateExperience(entry.id, { action: 'anonymize' })
      setSaving(false)
      onDone('Experience made anonymous.')
    } catch (error) {
      setFailure(errorMessage(error))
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
      title="Make anonymous"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={saving} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            variant="warning"
            onClick={confirm}
            loading={saving}
            className="w-full sm:w-auto"
          >
            {saving ? 'Updating...' : 'Make anonymous'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title="Could not make this anonymous">
            <p>{failure}</p>
          </Alert>
        )}
        <p>
          Hide the author name for{' '}
          <span className="font-medium break-words">
            {entry.company} ({entry.role})
          </span>
          ? This cannot be undone from here.
        </p>
        {entry.authorName && (
          <p className="text-sm text-gray-700">
            Currently shown as <span className="break-words">{entry.authorName}</span>.
          </p>
        )}
      </div>
    </Modal>
  )
}
