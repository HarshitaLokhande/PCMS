import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { resetPassword } from '../api/auth.js'
import { ApiError, errorMessage, fieldErrors } from '../api/client.js'
import AuthLayout from '../components/layout/AuthLayout.jsx'
import { Alert, Button, Input } from '../components/ui'

// Matches server resetPasswordSchema and crypto.randomBytes(32).toString('hex') (D32).
const TOKEN_PATTERN = /^[0-9a-f]{64}$/
const MAX_TOKEN_LENGTH = 200
const PASSWORD_MIN_LENGTH = 8
const INVALID_LINK_MESSAGE = 'This link is not valid or has expired'
const GENERIC_ERROR = 'Something went wrong. Please try again.'

// Module cache so React Strict Mode remounts do not re-read a cleared hash (D247).
let hashTokenRead = false
let hashTokenValue = null

function parseHashToken(hash) {
  const match = /^#token=([^#]*)$/.exec(hash)
  const value = match?.[1] ?? ''
  if (value && value.length <= MAX_TOKEN_LENGTH && TOKEN_PATTERN.test(value)) return value
  return null
}

function takeResetTokenFromHash() {
  const hash = window.location.hash
  // A fresh fragment always wins (new email link via client navigation).
  if (/^#token=/.test(hash)) {
    hashTokenRead = true
    hashTokenValue = parseHashToken(hash)
    window.history.replaceState(null, '', window.location.pathname)
    return hashTokenValue
  }
  if (hashTokenRead) return hashTokenValue
  hashTokenRead = true
  hashTokenValue = null
  window.history.replaceState(null, '', window.location.pathname)
  return null
}

function clearCachedResetToken() {
  hashTokenValue = null
}

export default function ResetPasswordPage() {
  const [token, setToken] = useState(takeResetTokenFromHash)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    window.history.replaceState(null, '', window.location.pathname)
    return () => {
      // Strict Mode remounts in development; only clear for a real unmount in production (D248).
      if (import.meta.env.PROD) {
        clearCachedResetToken()
      }
    }
  }, [])

  function clearTokenFromState() {
    clearCachedResetToken()
    setToken(null)
    setPassword('')
    setConfirmPassword('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrors({})
    setFormError('')
    setSuccess('')

    if (password.length < PASSWORD_MIN_LENGTH) {
      setErrors({ password: `Must be at least ${PASSWORD_MIN_LENGTH} characters.` })
      return
    }
    if (password !== confirmPassword) {
      setErrors({ confirmPassword: 'Passwords must match.' })
      return
    }

    setSubmitting(true)
    try {
      const data = await resetPassword({ token, password })
      setSuccess(data?.message || '')
      clearTokenFromState()
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setFormError(errorMessage(error))
      } else if (error instanceof ApiError && (error.status === 400 || error.status === 410)) {
        const fields = fieldErrors(error)
        if (fields.password) {
          setErrors({ password: fields.password })
        } else {
          setFormError(errorMessage(error))
          clearTokenFromState()
        }
      } else if (
        error instanceof ApiError &&
        (error.status === 0 || error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT')
      ) {
        setFormError(errorMessage(error))
      } else {
        setFormError(GENERIC_ERROR)
      }
    } finally {
      setSubmitting(false)
    }
  }

  const requestNewLink = (
    <Link
      to="/forgot-password"
      className="inline-flex min-h-10 items-center justify-center rounded-md px-1 font-medium text-primary-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
    >
      Request a new reset link
    </Link>
  )

  if (success) {
    return (
      <AuthLayout title="Reset password" subtitle="Your password has been updated.">
        <div className="flex flex-col gap-4">
          <Alert tone="success">{success}</Alert>
          <Link
            to="/login"
            className="inline-flex min-h-10 items-center justify-center rounded-md px-1 font-medium text-primary-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          >
            Go to login
          </Link>
        </div>
      </AuthLayout>
    )
  }

  if (!token) {
    return (
      <AuthLayout title="Reset password" subtitle="Use the link from your email to choose a new password.">
        <div className="flex flex-col gap-4">
          <Alert tone="error">{formError || INVALID_LINK_MESSAGE}</Alert>
          {requestNewLink}
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Choose a new password for your account."
      footerText="Need a new link?"
      footerLinkTo="/forgot-password"
      footerLinkLabel="Request one"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Input
          label="New password"
          type="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          disabled={submitting}
        />
        <Input
          label="Confirm password"
          type="password"
          name="confirmPassword"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          error={errors.confirmPassword}
          disabled={submitting}
        />
        <Button type="submit" fullWidth loading={submitting} disabled={submitting}>
          {submitting ? 'Resetting...' : 'Reset password'}
        </Button>
      </form>
    </AuthLayout>
  )
}
