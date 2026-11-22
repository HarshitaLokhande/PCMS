import { useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { deleteResume } from '../../api/resume.js'
import { Alert, Button, Modal } from '../ui'

// D264: confirm before clearing resume text from the profile.
export default function DeleteResumeDialog({ open, onClose, onDone }) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')

  function close() {
    if (!busy) onClose()
  }

  async function confirm() {
    if (busy) return
    setBusy(true)
    setFailure('')
    try {
      await deleteResume()
      setBusy(false)
      onDone()
    } catch (error) {
      setFailure(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="Delete my resume"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy} className="min-h-10">
            Keep resume
          </Button>
          <Button variant="danger" onClick={confirm} disabled={busy} className="min-h-10">
            {busy ? 'Deleting...' : 'Delete my resume'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-gray-700">
        This removes the text we kept from your resume. Your confirmed skills stay until you change
        them.
      </p>
      {failure && (
        <Alert tone="error" title="Could not delete" className="mt-4">
          {failure}
        </Alert>
      )}
    </Modal>
  )
}
