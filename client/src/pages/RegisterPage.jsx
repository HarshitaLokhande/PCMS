import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { errorMessage, fieldErrors } from '../api/client.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import { Alert, Button, Input, LoadingState } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { useSlowHint } from '../hooks/useSlowHint.js'

const SLOW_SERVER_HINT =
  'The server may be waking up. The first request after a quiet period can take up to a minute.'
const PASSWORD_MIN_LENGTH = 8

export default function RegisterPage() {
  const { status, register } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const showSlowHint = useSlowHint(submitting)

  if (status === 'loading') return <LoadingState text="Checking your session..." />
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setErrors({})
    setFormError('')
    setSubmitting(true)
    try {
      await register(name.trim(), email.trim(), password)
      navigate('/dashboard', { replace: true })
    } catch (error) {
      const fields = fieldErrors(error)
      setErrors(fields)
      if (Object.keys(fields).length === 0) setFormError(errorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Create a student account"
      subtitle="Staff accounts are created by the placement cell."
      footerText="Already registered?"
      footerLinkTo="/login"
      footerLinkLabel="Log in"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Input
          label="Full name"
          name="name"
          autoComplete="name"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
        <Input
          label="Email"
          type="email"
          name="email"
          autoComplete="email username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <Input
          label="Password"
          type="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <Button type="submit" fullWidth loading={submitting}>
          {submitting ? 'Creating account...' : 'Create account'}
        </Button>
        {showSlowHint && <Alert tone="info">{SLOW_SERVER_HINT}</Alert>}
      </form>
    </AuthLayout>
  )
}
