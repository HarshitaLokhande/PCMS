import { useEffect, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { getMyProfile } from '../../api/students.js'
import { Alert, Badge, Button, ButtonLink, Card, LoadingState } from '../ui'

const initialState = { status: 'loading', profile: null, error: '' }

function stepsFor(profile) {
  return [
    {
      title: 'Create your profile',
      done: Boolean(profile),
      link: { to: '/profile', label: profile ? 'View profile' : 'Create profile' },
    },
    {
      title: 'Accept the season declaration',
      done: profile?.declaration?.choice === 'agree',
      link: { to: '/declaration', label: 'Open declaration' },
    },
    {
      title: 'Wait for verification',
      done: Boolean(profile?.verified),
      pendingText: 'Waiting for a coordinator',
    },
  ]
}

export default function StudentChecklist({ className = '' }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [state, setState] = useState(initialState)

  useEffect(() => {
    const controller = new AbortController()
    getMyProfile({ signal: controller.signal })
      .then((profile) => setState({ status: 'ready', profile, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setState({ status: 'error', profile: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [reloadKey])

  function retry() {
    setState(initialState)
    setReloadKey((key) => key + 1)
  }

  let content
  if (state.status === 'loading') {
    content = <LoadingState text="Loading your next steps..." />
  } else if (state.status === 'error') {
    content = (
      <Alert tone="error" title="Could not load your next steps">
        <p>{state.error}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={retry}>
          Retry
        </Button>
      </Alert>
    )
  } else {
    content = (
      <ol className="flex flex-col divide-y divide-gray-200">
        {stepsFor(state.profile).map((step, index) => (
          <li
            key={step.title}
            className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:justify-between"
          >
            <div className="min-w-0">
              <p className="text-base font-medium break-words text-gray-900">
                {index + 1}. {step.title}
              </p>
              {!step.done && step.pendingText && <p className="text-sm text-gray-600">{step.pendingText}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2 md:shrink-0">
              <Badge tone={step.done ? 'green' : 'amber'}>{step.done ? 'Done' : 'Pending'}</Badge>
              {step.link && (
                <ButtonLink to={step.link.to} variant="secondary" size="sm" className="w-full md:w-auto">
                  {step.link.label}
                </ButtonLink>
              )}
            </div>
          </li>
        ))}
      </ol>
    )
  }

  return (
    <Card title="Your next steps" className={className}>
      {content}
    </Card>
  )
}
