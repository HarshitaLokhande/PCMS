import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { updateAssignment } from '../../api/assignments.js'
import { Alert, Button, Modal } from '../ui'

// D207: confirm deactivate or reactivate; sends { active }.
export default function AssignmentActiveDialog({ assignment, onClose, onDone, onReload }) {
  const activating = assignment.active !== true
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')

  const name = assignment.user?.name || 'this person'
  const title = activating ? 'Reactivate assignment' : 'Deactivate assignment'
  const confirmLabel = activating ? 'Reactivate' : 'Deactivate'
  const busyLabel = activating ? 'Reactivating...' : 'Deactivating...'
  const failedTitle = activating ? 'The assignment was not reactivated' : 'The assignment was not deactivated'
  const doneMessage = activating ? 'Assignment reactivated.' : 'Assignment deactivated.'

  function close() {
    if (!saving) onClose()
  }

  async function confirm() {
    if (saving) return
    setSaving(true)
    setFailure('')
    try {
      await updateAssignment(assignment.id, { active: activating })
    } catch (error) {
      setFailure(errorMessage(error))
      setSaving(false)
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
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
          <p>Reactivate the assignment for {name} so they can work on this drive again.</p>
        ) : (
          <p>
            Deactivate the assignment for {name}. They lose access to this drive&apos;s work at once.
          </p>
        )}
      </div>
    </Modal>
  )
}
