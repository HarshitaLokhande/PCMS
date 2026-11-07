import { useState } from 'react'
import { changePassword, me } from '../api/auth.js'
import { ApiError, errorMessage, fieldErrors } from '../api/client.js'
import { Alert, Button, Card, Input, PageHeader } from '../components/ui'

const PASSWORD_MIN_LENGTH = 8
const WRONG_PASSWORD_MESSAGE = 'Current password is incorrect'

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')

  // A 401 means either a wrong current password or a dead session (D32, D47).
  // me() tells them apart: if the session is dead, its 401 triggers the normal logout.
  async function handleUnauthorized() {
    try {
      await me()
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) setFormError(errorMessage(error))
      return
    }
    setErrors({ currentPassword: WRONG_PASSWORD_MESSAGE })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrors({})
    setFormError('')
    setSuccess('')

    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setErrors({ newPassword: `Must be at least ${PASSWORD_MIN_LENGTH} characters.` })
      return
    }

    setSubmitting(true)
    try {
      const data = await changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setSuccess(data?.message || 'Password has been changed.')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await handleUnauthorized()
      } else {
        const fields = fieldErrors(error)
        setErrors(fields)
        if (Object.keys(fields).length === 0) setFormError(errorMessage(error))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageHeader title="Change password" />
      <Card className="max-w-xl">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {success && <Alert tone="success">{success}</Alert>}
          {formError && <Alert tone="error">{formError}</Alert>}
          <Input
            label="Current password"
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            error={errors.currentPassword}
          />
          <Input
            label="New password"
            type="password"
            name="newPassword"
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            error={errors.newPassword}
          />
          <Button type="submit" fullWidth loading={submitting}>
            {submitting ? 'Changing password...' : 'Change password'}
          </Button>
        </form>
      </Card>
    </>
  )
}
