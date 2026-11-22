import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { Alert, Button, Modal } from '../ui'
import { DEACTIVATE_CONFIRM, RELOAD_STATUSES } from './accountHelpers.js'

// Deactivate or Reactivate: sends only { active }. Reloads the list after 403 or 409.
export default function ActiveAccountDialog({
  account,
  onConfirm,
  onClose,
  onDone,
  onReload,
}) {
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')

  const activating = !account.active
  const name = account.name || 'this account'
  const title = activating ? 'Reactivate account' : 'Deactivate account'
  const confirmLabel = activating ? 'Reactivate' : 'Deactivate'
  const busyLabel = activating ? 'Reactivating...' : 'Deactivating...'
  const failedTitle = activating ? 'Could not reactivate' : 'Could not deactivate'
  const doneMessage = activating ? `${name} was reactivated.` : `${name} was deactivated.`

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setSaving(true)
    setFailure('')
    try {
      await onConfirm({ active: activating })
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && RELOAD_STATUSES.includes(error.status)) {
        onReload?.()
      }
      return
    }
    setSaving(false)
    onDone(doneMessage)
  }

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
          <Button
            variant={activating ? 'primary' : 'danger'}
            onClick={confirm}
            loading={saving}
            className="w-full sm:w-auto"
          >
            {saving ? busyLabel : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {failure && (
          <Alert tone="error" title={failedTitle}>
            <p>{failure}</p>
          </Alert>
        )}
        {activating ? (
          <p>Reactivate {name} so they can log in again.</p>
        ) : (
          <p>
            Deactivate {name}. {DEACTIVATE_CONFIRM}
          </p>
        )}
      </div>
    </Modal>
  )
}
