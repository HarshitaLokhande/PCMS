import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listSessions } from '../api/sessions.js'
import { getMyProfile, saveDeclaration } from '../api/students.js'
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LoadingState,
  PageHeader,
  RadioGroup,
} from '../components/ui'
import { formatDate, formatDateTime } from '../utils/dates.js'

const TITLE = 'Season declaration'
const NO_SESSION_MESSAGE =
  'There is no active placement session for your batch yet. Please ask the placement cell.'

const OPTIONS = [
  {
    value: 'agree',
    label: 'Agree',
    description: 'I take part in this placement session and can apply to drives.',
  },
  {
    value: 'do_not_agree',
    label: 'Do not agree',
    description: 'I do not take part in this session and cannot apply to drives.',
  },
]

const SUCCESS_MESSAGES = {
  agree: 'Your choice has been saved. You agreed to take part in this session.',
  do_not_agree: 'Your choice has been saved. You did not agree, so you cannot apply to drives in this session.',
}

const initialLoad = { status: 'loading', error: '', profile: null, sessions: [] }

const sameId = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase()

function startsLater(a, b) {
  const diff = new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
  return diff > 0 || (diff === 0 && String(a._id) > String(b._id))
}

// D67: same choice as the server (active, batch listed, latest startDate), for display only.
function pickSession(sessions, batch) {
  return sessions
    .filter((session) => session.active && session.eligibleBatches?.includes(batch))
    .reduce((best, session) => (!best || startsLater(session, best) ? session : best), null)
}

function StatusBadge({ choice }) {
  if (choice === 'agree') return <Badge tone="green">Agree</Badge>
  if (choice === 'do_not_agree') return <Badge tone="red">Do not agree</Badge>
  return <Badge tone="grey">Not declared</Badge>
}

function Detail({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="mt-0.5 text-base break-words text-gray-900">{children}</dd>
    </div>
  )
}

export default function DeclarationPage() {
  const [reloadKey, setReloadKey] = useState(0)
  const [load, setLoad] = useState(initialLoad)
  const [choice, setChoice] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([getMyProfile(options), listSessions(options)])
      .then(([profile, sessions]) => {
        setLoad({ status: 'ready', error: '', profile, sessions: sessions.items })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLoad({ ...initialLoad, status: 'error', error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [reloadKey])

  function retry() {
    setLoad(initialLoad)
    setNotice(null)
    setReloadKey((key) => key + 1)
  }

  if (load.status === 'loading') {
    return (
      <>
        <PageHeader title={TITLE} />
        <LoadingState text="Loading your declaration..." />
      </>
    )
  }

  if (load.status === 'error') {
    return (
      <>
        <PageHeader title={TITLE} />
        <Alert tone="error" title="Could not load your declaration">
          <p>{load.error}</p>
          <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={retry}>
            Retry
          </Button>
        </Alert>
      </>
    )
  }

  const { profile, sessions } = load

  if (!profile) {
    return (
      <>
        <PageHeader title={TITLE} />
        <Card>
          <EmptyState
            message="You need a profile before you can make the season declaration. Create your profile first, then come back here."
            action={<ButtonLink to="/profile">Go to my profile</ButtonLink>}
          />
        </Card>
      </>
    )
  }

  const session = pickSession(sessions, profile.batch)

  if (!session) {
    return (
      <>
        <PageHeader title={TITLE} />
        <Alert tone="warning">{NO_SESSION_MESSAGE}</Alert>
      </>
    )
  }

  const declaration = profile.declaration
  const saved = declaration && sameId(declaration.sessionId, session._id) ? declaration : null
  const earlier = declaration && !saved ? declaration : null
  const selected = choice ?? saved?.choice ?? ''
  const unchanged = !selected || selected === saved?.choice
  const versionText = session.guidelinesVersion ? ` (version ${session.guidelinesVersion})` : ''

  function handleChange(value) {
    setChoice(value)
    setNotice(null)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (unchanged || saving) return
    setSaving(true)
    setNotice(null)
    try {
      const result = await saveDeclaration(profile.userId, selected)
      setLoad((current) => ({ ...current, profile: { ...current.profile, declaration: result } }))
      setChoice(null)
      setNotice({ tone: 'success', text: SUCCESS_MESSAGES[result.choice] })
      // The server decides the session (D67); reload if it chose a different one than shown.
      if (!sameId(result.sessionId, session._id)) setReloadKey((key) => key + 1)
    } catch (error) {
      setNotice({ tone: 'error', title: 'Could not save your choice', text: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title={TITLE} subtitle="Choose whether you take part in this placement session." />

      <div className="flex flex-col gap-4 md:gap-6">
        <Card title={session.name}>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Detail label="Guidelines version">{session.guidelinesVersion || '-'}</Detail>
            <Detail label="Eligible batches">{session.eligibleBatches.join(', ')}</Detail>
            <Detail label="Starts">{formatDate(session.startDate)}</Detail>
            <Detail label="Ends">{formatDate(session.endDate)}</Detail>
          </dl>
        </Card>

        <Card title="Your choice">
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-sm text-gray-600">Current status:</span>
            <StatusBadge choice={saved?.choice} />
            {saved?.at && <span className="text-sm text-gray-600">Recorded on {formatDateTime(saved.at)}</span>}
          </div>

          {earlier && (
            <Alert tone="info" className="mb-4">
              Your earlier choice, recorded on {formatDateTime(earlier.at)}, was for a different session. Please
              choose again for this session.
            </Alert>
          )}

          <p className="mb-4 max-w-prose text-base text-gray-700">
            By choosing Agree you confirm that you have read the placement guidelines{versionText} and agree to take
            part in this session. Only students who agree can apply to drives. You can change your choice later.
          </p>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <RadioGroup
              legend="Your declaration"
              name="declaration"
              options={OPTIONS}
              value={selected}
              onChange={handleChange}
              disabled={saving}
              required
            />

            {notice && (
              <Alert tone={notice.tone} title={notice.title}>
                {notice.text}
              </Alert>
            )}

            <div>
              <Button type="submit" loading={saving} disabled={unchanged} className="w-full md:w-auto">
                {saving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  )
}
