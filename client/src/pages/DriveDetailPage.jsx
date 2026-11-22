import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ApiError, errorMessage } from '../api/client.js'
import { getEligibility } from '../api/applications.js'
import { listMyAssignments } from '../api/assignments.js'
import { getDrive } from '../api/drives.js'
import { listProgrammes } from '../api/org.js'
import { listPolicy } from '../api/policy.js'
import DriveAssignmentsCard from '../components/assignments/DriveAssignmentsCard.jsx'
import DriveActions from '../components/drives/DriveActions.jsx'
import DriveApplicantsCard from '../components/drives/DriveApplicantsCard.jsx'
import DriveOffersCard from '../components/drives/DriveOffersCard.jsx'
import EligibilityCard from '../components/drives/EligibilityCard.jsx'
import WhatsAppDialog from '../components/drives/WhatsAppDialog.jsx'
import DriveInterviewsCard from '../components/interviews/DriveInterviewsCard.jsx'
import { Alert, Badge, Button, ButtonLink, Card, LoadingState, PageHeader, Table } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { formatDateTime } from '../utils/dates.js'
import { canManageDrive } from '../utils/driveRights.js'
import { buildWhatsAppMessage, driveLevelLabel, formatPackage } from '../utils/driveText.js'
import {
  driveStatusLabel,
  driveStatusTone,
  registrationStateLabel,
  registrationStateTone,
} from '../utils/statusTones.js'

const TITLE = 'Drive'
const STAFF_ROLES = ['admin', 'po', 'coordinator']
const POLICY_ROLES = ['admin', 'po']

const hasValue = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const orDash = (value) => (hasValue(value) ? value : '-')
const percent = (value) => (hasValue(value) ? `${value}%` : '-')
const REFRESH_FAILED = 'The page could not refresh. Reload to see the latest.'

// D87: a hidden drive is 404 for a student and 403 for staff; a malformed id is refused with 400.
function blockedMessage(error) {
  if (!(error instanceof ApiError)) return null
  if (error.status === 403) return 'You do not have access to this drive.'
  if (error.status === 404 || error.status === 400) return 'Drive not found.'
  return null
}

function BackLink() {
  return (
    <ButtonLink to="/drives" variant="ghost" className="w-full md:w-auto">
      Back to drives
    </ButtonLink>
  )
}

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="mt-0.5 text-base break-words text-gray-900">{children}</dd>
    </div>
  )
}

function Skills({ skills = [] }) {
  if (skills.length === 0) return '-'
  return (
    <ul className="mt-1 flex flex-wrap gap-2">
      {skills.map((skill) => (
        <li key={skill} className="max-w-full">
          <Badge wrap>{skill}</Badge>
        </li>
      ))}
    </ul>
  )
}

function Instructions({ instructions = {} }) {
  const { dressCode, venue, notes } = instructions
  if (!hasValue(dressCode) && !hasValue(venue) && !hasValue(notes)) {
    return <p className="text-base text-gray-600">No instructions yet.</p>
  }
  return (
    <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Fact label="Dress code">{orDash(dressCode)}</Fact>
      <Fact label="Venue">{orDash(venue)}</Fact>
      <div className="min-w-0 md:col-span-2">
        <dt className="text-sm text-gray-600">Notes</dt>
        <dd className="mt-0.5 text-base break-words whitespace-pre-line text-gray-900">{orDash(notes)}</dd>
      </div>
    </dl>
  )
}

export default function DriveDetailPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [notice] = useState(() => (typeof location.state?.notice === 'string' ? location.state.notice : ''))
  const isStaff = STAFF_ROLES.includes(user.role)
  const isStudent = user.role === 'student'
  const readsPolicy = POLICY_ROLES.includes(user.role)
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, drive: null, error: null })
  const [programmeLoad, setProgrammeLoad] = useState({ items: [], error: '' })
  const [reopenPolicy, setReopenPolicy] = useState({ loading: readsPolicy, value: null, error: '' })
  const [actionNotice, setActionNotice] = useState('')
  const [refreshNote, setRefreshNote] = useState({ key: null, text: '' })
  const [whatsAppOpen, setWhatsAppOpen] = useState(false)
  const [eligibilityReloadKey, setEligibilityReloadKey] = useState(0)
  const [eligibilityLoad, setEligibilityLoad] = useState({ key: null, value: null, error: null })
  const [mine, setMine] = useState({ key: null, assignment: null, error: '' })

  const requestKey = `${id}|${reloadKey}`
  const eligibilityKey = `${requestKey}|${eligibilityReloadKey}`
  const mineKey = `${id}|mine`
  const loadsMine = user.role === 'coordinator'

  // The notice from the drive form shows once; a reload or going back does not bring it again.
  useEffect(() => {
    if (location.state?.notice) navigate(location.pathname, { replace: true, state: null })
  }, [location.state, location.pathname, navigate])

  useEffect(() => {
    const controller = new AbortController()
    getDrive(id, { signal: controller.signal })
      .then((drive) => setResult({ key: requestKey, drive, error: null }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, drive: null, error })
      })
    return () => controller.abort()
  }, [id, requestKey])

  // D119, D128: a student's eligibility loads at the same time as the drive.
  useEffect(() => {
    if (!isStudent) return undefined
    const controller = new AbortController()
    getEligibility(id, { signal: controller.signal })
      .then((value) => setEligibilityLoad({ key: eligibilityKey, value, error: null }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setEligibilityLoad({ key: eligibilityKey, value: null, error })
      })
    return () => controller.abort()
  }, [id, isStudent, eligibilityKey])

  useEffect(() => {
    const controller = new AbortController()
    listProgrammes({}, { signal: controller.signal })
      .then(({ items }) => setProgrammeLoad({ items, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setProgrammeLoad({ items: [], error: `Programme names could not be loaded. ${errorMessage(error)}` })
      })
    return () => controller.abort()
  }, [])

  // Coordinators and volunteers get 403 from /policy (Drive screen conventions), so only admin and PO ask.
  useEffect(() => {
    if (!readsPolicy) return undefined
    const controller = new AbortController()
    listPolicy({ signal: controller.signal })
      .then((policy) => {
        const row = policy.find((item) => item.key === 'registrationReopen')
        setReopenPolicy({ loading: false, value: row?.value ?? null, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setReopenPolicy({
          loading: false,
          value: null,
          error: `The reopen setting could not be loaded, so reopening is not offered here. ${errorMessage(error)}`,
        })
      })
    return () => controller.abort()
  }, [readsPolicy])

  // One listMyAssignments for Assignments and Interviews (D207 / D208); ignore a reply after leaving (D110).
  useEffect(() => {
    if (!loadsMine) return undefined
    const controller = new AbortController()
    const key = mineKey
    listMyAssignments({ signal: controller.signal })
      .then((items) => {
        const assignment =
          (items || []).find((row) => String(row.driveId) === String(id)) || null
        setMine({ key, assignment, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setMine({ key, assignment: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [loadsMine, id, mineKey])

  // D94, D109: lifecycle responses are the plain drive, so the page takes targets, registrationState and
  // hiddenTargetCount only from GET. saved (the action response) is the fallback when that reload fails.
  // Returns false when the GET fails so callers can keep their own amber note (D110, D174).
  async function reloadDrive(saved = null) {
    const key = requestKey
    const sameDrive = (current) => current.key === key && current.drive
    try {
      const fresh = await getDrive(id)
      setResult((current) => (sameDrive(current) ? { ...current, drive: fresh } : current))
      setRefreshNote({ key: null, text: '' })
      return true
    } catch {
      if (saved) {
        const { status, dates, criteriaLocked } = saved
        setResult((current) =>
          sameDrive(current) ? { ...current, drive: { ...current.drive, status, dates, criteriaLocked } } : current
        )
      }
      setRefreshNote({ key, text: REFRESH_FAILED })
      return false
    }
  }

  function handleActionDone(saved, message) {
    setActionNotice(message)
    return reloadDrive(saved)
  }

  function handleActionRefused() {
    return reloadDrive()
  }

  async function reloadMine() {
    if (!loadsMine) return
    const key = mineKey
    try {
      const items = await listMyAssignments()
      setMine((current) => {
        if (current.key !== null && current.key !== key) return current
        const assignment =
          (items || []).find((row) => String(row.driveId) === String(id)) || null
        return { key, assignment, error: '' }
      })
    } catch (error) {
      setMine((current) => {
        if (current.key !== null && current.key !== key) return current
        return { key, assignment: null, error: errorMessage(error) }
      })
    }
  }

  const programmeNames = useMemo(
    () => new Map(programmeLoad.items.map((programme) => [String(programme._id), programme.name])),
    [programmeLoad.items]
  )
  const programmeLabel = (programmeId) => programmeNames.get(String(programmeId))

  const loading = result.key !== requestKey
  const { drive, error } = result

  if (loading) {
    return (
      <>
        <PageHeader title={TITLE} />
        <Card>
          <LoadingState text="Loading the drive..." />
        </Card>
      </>
    )
  }

  if (error || !drive) {
    const blocked = blockedMessage(error)
    return (
      <>
        <PageHeader title={TITLE} />
        <Alert tone="error" title={blocked ?? 'Could not load the drive'} className="mb-4">
          {!blocked && (
            <>
              <p>{errorMessage(error)}</p>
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
        <BackLink />
      </>
    )
  }

  const companyName = drive.company?.name || 'Company'
  const dates = drive.dates ?? {}

  const targetColumns = [
    {
      key: 'programme',
      header: 'Programme',
      render: (target) => (
        <p className="w-40 break-words whitespace-normal lg:w-56">
          {programmeLabel(target.programmeId) || 'Unknown programme'}
        </p>
      ),
    },
    { key: 'yearOfPassing', header: 'Year of passing', render: (target) => orDash(target.yearOfPassing) },
    { key: 'minCgpa', header: 'Min CGPA', render: (target) => orDash(target.minCgpa) },
    { key: 'minTenth', header: 'Min 10th', render: (target) => percent(target.minTenth) },
    { key: 'minTwelfth', header: 'Min 12th', render: (target) => percent(target.minTwelfth) },
    {
      key: 'maxActiveBacklogs',
      header: 'Max active backlogs',
      render: (target) => (hasValue(target.maxActiveBacklogs) ? target.maxActiveBacklogs : 'Default'),
    },
  ]

  const whatsAppText = whatsAppOpen
    ? buildWhatsAppMessage(drive, { programmeLabel, link: `${window.location.origin}/drives/${id}` })
    : ''

  return (
    <>
      <PageHeader
        title={companyName}
        subtitle={drive.roleTitle || undefined}
        actions={
          <>
            {isStaff && (
              <Button variant="secondary" onClick={() => setWhatsAppOpen(true)} className="w-full md:w-auto">
                Copy WhatsApp message
              </Button>
            )}
            {POLICY_ROLES.includes(user.role) && (
              <ButtonLink
                to={`/audit?drive=${encodeURIComponent(drive.id)}`}
                variant="secondary"
                className="w-full md:w-auto"
              >
                Audit history
              </ButtonLink>
            )}
          </>
        }
      />
      <ul aria-label="Drive status" className="-mt-3 mb-6 flex flex-wrap gap-2">
        <li>
          <Badge tone={driveStatusTone(drive.status)}>{driveStatusLabel(drive.status)}</Badge>
        </li>
        <li>
          <Badge tone={registrationStateTone(drive.registrationState)}>
            Registration: {registrationStateLabel(drive.registrationState)}
          </Badge>
        </li>
        {drive.isDream && (
          <li>
            <Badge tone="blue">Dream</Badge>
          </li>
        )}
        {isStaff && drive.criteriaLocked && (
          <li>
            <Badge>Criteria locked</Badge>
          </li>
        )}
      </ul>

      <div className="flex flex-col gap-4">
        {(actionNotice || notice) && <Alert tone="success">{actionNotice || notice}</Alert>}
        {refreshNote.key === requestKey && <Alert tone="warning">{refreshNote.text}</Alert>}

        {canManageDrive(user, drive) && (
          <DriveActions
            drive={drive}
            user={user}
            reopenPolicy={reopenPolicy}
            onDone={handleActionDone}
            onRefused={handleActionRefused}
          />
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card title="Details">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Fact label="Level">{driveLevelLabel(drive.level)}</Fact>
              <Fact label="Location">{orDash(drive.location)}</Fact>
              <Fact label="Package">{formatPackage(drive.packageLpa)}</Fact>
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-sm text-gray-600">Required skills</dt>
                <dd className="mt-0.5 text-base text-gray-900">
                  <Skills skills={drive.requiredSkills} />
                </dd>
              </div>
            </dl>
          </Card>

          <Card title="Dates (IST)">
            <dl className="grid grid-cols-1 gap-4">
              <Fact label="Registration opens">{formatDateTime(dates.registrationOpensAt)}</Fact>
              <Fact label="Registration closes">{formatDateTime(dates.registrationClosesAt)}</Fact>
              <Fact label="Drive date">{formatDateTime(dates.driveDate)}</Fact>
            </dl>
          </Card>
        </div>

        {isStudent && (
          <EligibilityCard
            key={id}
            companyName={companyName}
            dates={dates}
            eligibility={eligibilityLoad.value}
            loading={eligibilityLoad.key !== eligibilityKey}
            error={eligibilityLoad.error}
            onReload={() => setEligibilityReloadKey((key) => key + 1)}
          />
        )}

        <Card title="Instructions">
          <Instructions instructions={drive.instructions} />
        </Card>

        <Card title={isStaff ? 'Targets' : 'Criteria for you'}>
          {programmeLoad.error && (
            <Alert tone="warning" className="mb-4">
              {programmeLoad.error}
            </Alert>
          )}
          <Table
            label="Targets"
            columns={targetColumns}
            rows={drive.targets ?? []}
            rowKey="targetIndex"
            emptyMessage={
              isStaff ? 'Nothing here yet. Only targets in your scope are shown.' : 'Nothing here yet.'
            }
          />
        </Card>

        {isStaff && drive.status !== 'Draft' && (
          <DriveApplicantsCard
            key={id}
            drive={drive}
            programmeLabel={programmeLabel}
            user={user}
            onDriveReload={reloadDrive}
          />
        )}

        {isStaff && (
          <DriveOffersCard key={`offers-${id}`} drive={drive} onDriveReload={reloadDrive} />
        )}

        {isStaff && (
          <DriveAssignmentsCard
            key={`assignments-${id}`}
            drive={drive}
            user={user}
            myAssignmentForDrive={loadsMine ? mine.assignment : null}
            mineError={loadsMine ? mine.error : ''}
            mineLoading={loadsMine && mine.key !== mineKey}
            onMineReload={reloadMine}
          />
        )}

        {isStaff && (
          <DriveInterviewsCard
            key={`interviews-${id}`}
            drive={drive}
            user={user}
            myAssignmentForDrive={loadsMine ? mine.assignment : null}
            mineLoading={loadsMine && mine.key !== mineKey}
            onDriveReload={reloadDrive}
          />
        )}

        <div>
          <BackLink />
        </div>
      </div>

      {whatsAppOpen && <WhatsAppDialog text={whatsAppText} onClose={() => setWhatsAppOpen(false)} />}
    </>
  )
}
