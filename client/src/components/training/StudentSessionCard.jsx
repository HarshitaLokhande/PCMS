import { useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { cancel, register } from '../../api/training.js'
import ExternalLink from '../students/ExternalLink.jsx'
import { Alert, Badge, Button, Card } from '../ui'
import { formatDateTime } from '../../utils/dates.js'
import { trainingStatusLabel, trainingStatusTone } from '../../utils/statusTones.js'
import { canCancel, canRegister, studentSessionStatus } from './sessionHelpers.js'

// D259, D265: student session card with Register / Cancel; server stays the authority.
export default function StudentSessionCard({ session, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [tone, setTone] = useState('error')
  const status = studentSessionStatus(session)
  const showRegister = canRegister(session)
  const showCancel = canCancel(session)

  async function run(action) {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      await action()
      setBusy(false)
      onChanged?.()
    } catch (error) {
      setTone('error')
      setMessage(errorMessage(error))
      setBusy(false)
      if (error?.status === 409) onChanged?.()
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 text-base font-semibold break-words text-gray-900">{session.title}</h2>
        <Badge tone={trainingStatusTone(status)}>{trainingStatusLabel(status)}</Badge>
      </div>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-sm">
        <div className="min-w-0">
          <dt className="text-gray-600">Starts</dt>
          <dd className="text-gray-900">{formatDateTime(session.schedule?.start)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Ends</dt>
          <dd className="text-gray-900">{formatDateTime(session.schedule?.end)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Venue</dt>
          <dd className="text-gray-900">
            <ExternalLink href={session.venue}>{session.venue}</ExternalLink>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-gray-600">Seats</dt>
          <dd className="text-gray-900">
            Seats left: {session.seatsLeft ?? 0} of {session.capacity}
          </dd>
        </div>
      </dl>
      {message && (
        <Alert tone={tone} className="mt-3">
          {message}
        </Alert>
      )}
      {(showRegister || showCancel) && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {showRegister && (
            <Button
              onClick={() => run(() => register(session.id))}
              disabled={busy}
              className="min-h-10 w-full sm:w-auto"
            >
              {busy ? 'Working...' : 'Register'}
            </Button>
          )}
          {showCancel && (
            <Button
              variant="secondary"
              onClick={() => run(() => cancel(session.id))}
              disabled={busy}
              className="min-h-10 w-full sm:w-auto"
            >
              {busy ? 'Working...' : 'Cancel registration'}
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}
