import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listDepartments, listProgrammes } from '../api/org.js'
import { getMyProfile } from '../api/students.js'
import ProfileForm from '../components/students/ProfileForm.jsx'
import ProfileSummary from '../components/students/ProfileSummary.jsx'
import { Alert, Button, Card, LoadingState, PageHeader } from '../components/ui'

const TITLE = 'My profile'
const RESET_MESSAGE =
  'Your profile is now marked as not verified. A coordinator must verify it again before you can apply.'

const initialLoad = { status: 'loading', error: '', profile: null, programmes: [], departments: [] }

export default function ProfilePage() {
  const [reloadKey, setReloadKey] = useState(0)
  const [load, setLoad] = useState(initialLoad)
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState(null)
  const topRef = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([getMyProfile(options), listProgrammes({ active: true }, options), listDepartments(options)])
      .then(([profile, programmes, departments]) => {
        setLoad({
          status: 'ready',
          error: '',
          profile,
          programmes: programmes.items,
          departments: departments.items,
        })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLoad({ ...initialLoad, status: 'error', error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [reloadKey])

  function retry() {
    setLoad(initialLoad)
    setReloadKey((key) => key + 1)
  }

  function handleSaved(saved) {
    const previous = load.profile
    let next
    if (!previous) next = { tone: 'success', text: 'Your profile has been created. A coordinator will verify it.' }
    else if (previous.verified && !saved.verified) next = { tone: 'warning', text: RESET_MESSAGE }
    else next = { tone: 'success', text: 'Your changes have been saved.' }
    setLoad((current) => ({ ...current, profile: saved }))
    setEditing(false)
    setNotice(next)
    topRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  function startEditing() {
    setNotice(null)
    setEditing(true)
  }

  if (load.status === 'loading') {
    return (
      <>
        <PageHeader title={TITLE} />
        <LoadingState text="Loading your profile..." />
      </>
    )
  }

  if (load.status === 'error') {
    return (
      <>
        <PageHeader title={TITLE} />
        <Alert tone="error" title="Could not load your profile">
          <p>{load.error}</p>
          <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={retry}>
            Retry
          </Button>
        </Alert>
      </>
    )
  }

  const { profile, programmes, departments } = load
  const departmentName = profile
    ? departments.find((department) => String(department._id) === String(profile.departmentId))?.name
    : undefined

  return (
    <div ref={topRef} className="scroll-mt-36 md:scroll-mt-6">
      <PageHeader
        title={TITLE}
        subtitle={profile ? undefined : 'You have not created your profile yet.'}
      />
      {notice && (
        <Alert tone={notice.tone} className="mb-4">
          {notice.text}
        </Alert>
      )}

      {profile ? (
        <Card
          title={editing ? 'Edit your profile' : 'Your profile'}
          actions={
            !editing && (
              <Button variant="secondary" size="sm" onClick={startEditing}>
                Edit
              </Button>
            )
          }
        >
          {editing ? (
            <ProfileForm
              mode="edit"
              profile={profile}
              programmes={programmes}
              departments={departments}
              onSaved={handleSaved}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <ProfileSummary profile={profile} departmentName={departmentName} />
          )}
        </Card>
      ) : (
        <Card title="Create your profile">
          <p className="mb-6 text-base text-gray-700">
            Fill in your academic details once. A coordinator checks them and marks your profile as verified. You can
            apply to drives only after that. Changing marks, backlogs or your programme later needs a new
            verification.
          </p>
          <ProfileForm
            mode="create"
            profile={null}
            programmes={programmes}
            departments={departments}
            onSaved={handleSaved}
          />
        </Card>
      )}
    </div>
  )
}
