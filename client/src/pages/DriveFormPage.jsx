import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError, errorMessage } from '../api/client.js'
import { listCompanies } from '../api/companies.js'
import { getDrive } from '../api/drives.js'
import { listDepartments, listProgrammes } from '../api/org.js'
import { listPolicy } from '../api/policy.js'
import { listSessions } from '../api/sessions.js'
import DriveForm from '../components/drives/DriveForm.jsx'
import { defaultSessionId } from '../components/drives/driveFields.js'
import { Alert, Button, ButtonLink, Card, LoadingState, PageHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { isDriveOwner } from '../utils/driveRights.js'

const COMPANY_LIMIT = 100

// The server's 403 message is shown as it is; a missing or malformed id reads "Drive not found." (D106).
function blockedError(error) {
  if (!(error instanceof ApiError)) return null
  if (error.status === 403) return { title: 'You cannot edit this drive', text: errorMessage(error) }
  if (error.status === 404 || error.status === 400) return { title: 'Drive not found.', text: '' }
  return null
}

async function loadFormData(id, options) {
  const [companies, sessions, programmes, departments, policy, drive] = await Promise.all([
    listCompanies({ limit: COMPANY_LIMIT }, options),
    listSessions(options),
    listProgrammes({ active: true }, options),
    listDepartments(options),
    listPolicy(options),
    id ? getDrive(id, options) : Promise.resolve(null),
  ])
  return {
    companies: companies.items,
    companiesTruncated: (companies.meta?.total ?? 0) > companies.items.length,
    sessions: sessions.items,
    programmes: programmes.items,
    departments: departments.items,
    policyDays: policy.find((row) => row.key === 'registrationWindowDays')?.value,
    drive,
  }
}

export default function DriveFormPage() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const { user } = useAuth()
  const navigate = useNavigate()
  const [reloadKey, setReloadKey] = useState(0)
  const [load, setLoad] = useState({ key: null, data: null, error: null })

  const title = isEdit ? 'Edit drive' : 'New drive'
  const requestKey = `${id ?? 'new'}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    loadFormData(id, { signal: controller.signal })
      .then((data) => setLoad({ key: requestKey, data, error: null }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLoad({ key: requestKey, data: null, error })
      })
    return () => controller.abort()
  }, [id, requestKey])

  function handleSaved(saved, mode) {
    const notice = mode === 'edit' ? 'Your changes have been saved.' : 'The drive has been created as a draft.'
    navigate(`/drives/${encodeURIComponent(saved.id)}`, { state: { notice } })
  }

  const backLink = (
    <ButtonLink
      to={isEdit ? `/drives/${encodeURIComponent(id)}` : '/drives'}
      variant="ghost"
      className="w-full md:w-auto"
    >
      {isEdit ? 'Back to the drive' : 'Back to drives'}
    </ButtonLink>
  )

  if (load.key !== requestKey) {
    return (
      <>
        <PageHeader title={title} />
        <Card>
          <LoadingState text={isEdit ? 'Loading the drive...' : 'Loading the form...'} />
        </Card>
      </>
    )
  }

  if (load.error || !load.data) {
    const blocked = blockedError(load.error)
    return (
      <>
        <PageHeader title={title} />
        <Alert tone="error" title={blocked?.title ?? 'Could not load the form'} className="mb-4">
          {blocked ? (
            blocked.text && <p>{blocked.text}</p>
          ) : (
            <>
              <p>{errorMessage(load.error)}</p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3 w-full md:w-auto"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Retry
              </Button>
            </>
          )}
        </Alert>
        {backLink}
      </>
    )
  }

  const { drive, ...lists } = load.data

  // A PO may see a university drive with targets in their department but cannot edit it (D83).
  if (isEdit && !isDriveOwner(user, drive)) {
    return (
      <>
        <PageHeader title={title} />
        <Alert tone="error" title="You cannot edit this drive" className="mb-4">
          You can edit only drives you own.
        </Alert>
        {backLink}
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={title}
        subtitle={
          isEdit
            ? [drive.company?.name, drive.roleTitle].filter(Boolean).join(' - ') || undefined
            : 'Save it as a draft now and publish it from the drive page later.'
        }
      />
      <DriveForm
        key={requestKey}
        mode={isEdit ? 'edit' : 'create'}
        drive={drive}
        user={user}
        defaultSession={defaultSessionId(lists.sessions)}
        onSaved={handleSaved}
        {...lists}
      />
    </>
  )
}
