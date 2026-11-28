import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { errorMessage, fieldErrors } from '../api/client.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import { Alert, Button, Input, LoadingState } from '../components/ui'
import { canAccess, findRoute } from '../config/routes.js'
import { useAuth } from '../hooks/useAuth.js'
import { useSlowHint } from '../hooks/useSlowHint.js'

const SLOW_SERVER_HINT =
  'The server may be waking up. The first login after a quiet period can take up to a minute.'

// Returns to the page ProtectedRoute sent the user away from, if their role may open it.
function redirectTarget(from, role) {
  if (!from?.pathname || !canAccess(findRoute(from.pathname), role)) return '/dashboard'
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`
}

export default function LoginPage() {
  const { user, status, sessionMessage, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const showSlowHint = useSlowHint(submitting)

  if (status === 'loading') return <LoadingState text="Checking your session..." />
  if (status === 'authenticated') return <Navigate to={redirectTarget(from, user?.role)} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setErrors({})
    setFormError('')
    setSubmitting(true)
    try {
      const nextUser = await login(email.trim(), password)
      navigate(redirectTarget(from, nextUser?.role), { replace: true })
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
        <Link
          to="/forgot-password"
          className="inline-flex min-h-10 w-fit items-center -mt-2 text-base font-medium text-primary-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        >
          Forgot password?
        </Link>
        <Button type="submit" fullWidth loading={submitting}>
          {submitting ? 'Logging in...' : 'Log in'}
        </Button>
        {showSlowHint && <Alert tone="info">{SLOW_SERVER_HINT}</Alert>}
      </form>
    </AuthLayout>
  )
}
