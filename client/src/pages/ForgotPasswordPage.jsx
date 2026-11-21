import { useState } from 'react'
import { forgotPassword } from '../api/auth.js'
import { ApiError, errorMessage, fieldErrors } from '../api/client.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import { Alert, Button, Input } from '../components/ui'

const GENERIC_ERROR = 'Something went wrong. Please try again.'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setErrors({})
    setFormError('')
    setSuccess('')
    setSubmitting(true)
    try {
      const data = await forgotPassword(email.trim())
      setSuccess(data?.message || '')
      setEmail('')
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const fields = fieldErrors(error)
        setErrors(fields)
        if (Object.keys(fields).length === 0) setFormError(errorMessage(error))
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(errorMessage(error))
      } else if (error instanceof ApiError && (error.status === 0 || error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT')) {
        setFormError(errorMessage(error))
      } else {
        setFormError(GENERIC_ERROR)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Forgot password"
      subtitle="Enter your account email to receive a password reset link."
      footerText="Remembered it?"
      footerLinkTo="/login"
      footerLinkLabel="Back to login"
    >
      {success ? (
        <Alert tone="success">{success}</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Input
            label="Email"
            type="email"
            name="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={errors.email}
            disabled={submitting}
          />
          <Button type="submit" fullWidth loading={submitting} disabled={submitting}>
            {submitting ? 'Sending...' : 'Send reset link'}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
