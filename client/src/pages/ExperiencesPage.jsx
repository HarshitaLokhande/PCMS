import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { listMyExperiences } from '../api/experiences.js'
import ExperiencesBrowse from '../components/experiences/ExperiencesBrowse.jsx'
import ExperienceShareForm from '../components/experiences/ExperienceShareForm.jsx'
import ExperiencesModeration from '../components/experiences/ExperiencesModeration.jsx'
import MyExperiences from '../components/experiences/MyExperiences.jsx'
import { Alert, Button, PageHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'

const TITLE = 'Interview experiences'
const DISCLAIMER =
  'Experiences are shared by students. They are not official and never affect eligibility or results.'

const STUDENT_TABS = [
  { id: 'browse', label: 'Browse' },
  { id: 'share', label: 'Share yours' },
  { id: 'mine', label: 'My entries' },
]

const MODERATOR_ROLES = new Set(['admin', 'po', 'training'])

function tabFromSearch(searchParams) {
  const value = searchParams.get('tab')
  if (value === 'share' || value === 'mine' || value === 'browse') return value
  return 'browse'
}

// EXP-1 to EXP-4 / UC-48 to UC-50 / D250, D251, D261, D262.
export default function ExperiencesPage() {
  const { user } = useAuth()
  const isModerator = MODERATOR_ROLES.has(user?.role)
  const isStudent = user?.role === 'student'
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = tabFromSearch(searchParams)
  const [mineCount, setMineCount] = useState(null)
  const [mineRefreshKey, setMineRefreshKey] = useState(0)

  const onCount = useCallback((count) => {
    setMineCount(count)
  }, [])

  useEffect(() => {
    if (!isStudent) return undefined
    const controller = new AbortController()
    listMyExperiences({ signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return
        setMineCount(items.length)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
      })
    return () => controller.abort()
  }, [isStudent, mineRefreshKey])

  function setTab(next) {
    const params = new URLSearchParams(searchParams)
    if (next === 'browse') params.delete('tab')
    else params.set('tab', next)
    setSearchParams(params, { replace: true })
  }

  function handleSubmitted() {
    setMineRefreshKey((key) => key + 1)
  }

  let body
  if (isModerator) {
    body = <ExperiencesModeration />
  } else if (isStudent) {
    body = (
      <>
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Experience sections">
          {STUDENT_TABS.map((item) => {
            const active = tab === item.id
            let label = item.label
            if (item.id === 'mine' && typeof mineCount === 'number') {
              label = `My entries (${mineCount})`
            }
            return (
              <Button
                key={item.id}
                role="tab"
                aria-selected={active}
                variant={active ? 'primary' : 'secondary'}
                onClick={() => setTab(item.id)}
                className="min-h-10"
              >
                {label}
              </Button>
            )
          })}
        </div>
        {tab === 'browse' && <ExperiencesBrowse />}
        {tab === 'share' && <ExperienceShareForm onSubmitted={handleSubmitted} />}
        {tab === 'mine' && (
          <MyExperiences refreshKey={mineRefreshKey} onCount={onCount} />
        )}
      </>
    )
  } else {
    body = (
      <Alert tone="error" title="Unavailable">
        You do not have access to this page.
      </Alert>
    )
  }

  return (
    <>
      <PageHeader title={TITLE} subtitle={DISCLAIMER} />
      {body}
    </>
  )
}
