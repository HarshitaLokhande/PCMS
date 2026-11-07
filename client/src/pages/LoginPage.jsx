import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { errorMessage, fieldErrors } from '../api/client.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import { Alert, Button, Input, LoadingState } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { useSlowHint } from '../hooks/useSlowHint.js'

const SLOW_SERVER_HINT =
  'The server may be waking up. The first login after a quiet period can take up to a minute.'

export default function LoginPage() {
  const { status, sessionMessage, login } = useAuth()
  const navigate = useNavigate()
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
      await login(email.trim(), password)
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
      title="Log in"
      subtitle="Placement Cell Management Platform"
      footerText="New student?"
      footerLinkTo="/register"
      footerLinkLabel="Create an account"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {sessionMessage && !formError && <Alert tone="warning">{sessionMessage}</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}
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
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <Button type="submit" fullWidth loading={submitting}>
          {submitting ? 'Logging in...' : 'Log in'}
        </Button>
        {showSlowHint && <Alert tone="info">{SLOW_SERVER_HINT}</Alert>}
      </form>
    </AuthLayout>
  )
}
