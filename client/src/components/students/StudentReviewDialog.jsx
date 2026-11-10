import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../../api/client.js'
import { getProfile, verifyProfile } from '../../api/students.js'
import { Alert, Badge, Button, LoadingState, Modal } from '../ui'
import { formatDateTime } from '../../utils/dates.js'
import ExternalLink from './ExternalLink.jsx'

const VERIFY_NOTE = "Check the CGPA, marks and backlogs against the student's documents before verifying."

export function DeclarationBadge({ choice }) {
  if (choice === 'agree') return <Badge tone="green">Agree</Badge>
  if (choice === 'do_not_agree') return <Badge tone="red">Do not agree</Badge>
  return <Badge tone="grey">Not declared</Badge>
}

export function VerifiedBadge({ verified }) {
  return verified ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Not verified</Badge>
}

function Detail({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="mt-0.5 text-base break-words text-gray-900">{children}</dd>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-base font-semibold text-gray-900">{title}</h3>
      {children}
    </section>
  )
}

const NONE = <p className="text-sm text-gray-600">None added.</p>

function ProfileDetails({ profile }) {
  const { skills = [], projects = [], links = [], declaration } = profile

  return (
    <div className="flex flex-col gap-6">
      <Section title="Contact">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Detail label="Name">{profile.name || '-'}</Detail>
          <Detail label="Email">
            <span className="break-all">{profile.email || '-'}</span>
          </Detail>
        </dl>
      </Section>

      <Section title="Academic">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Detail label="Enrollment number">{profile.enrollmentNo}</Detail>
          <Detail label="Programme">{profile.programme?.name || '-'}</Detail>
          <Detail label="Batch">{profile.batch}</Detail>
          <Detail label="Completed semesters">{profile.completedSemesters}</Detail>
          <Detail label="CGPA">{profile.cgpa}</Detail>
          <Detail label="10th percentage">{profile.tenthPercent}%</Detail>
          <Detail label="12th percentage">{profile.twelfthPercent}%</Detail>
          <Detail label="Active backlogs">{profile.activeBacklogs}</Detail>
          <Detail label="Cleared backlogs">{profile.clearedBacklogs}</Detail>
        </dl>
      </Section>

      <Section title="Skills">
        {skills.length === 0 ? (
          NONE
        ) : (
          <ul className="flex flex-wrap gap-2">
            {skills.map((skill) => (
              <li key={skill} className="max-w-full">
                <Badge tone="blue" wrap>
                  {skill}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Projects">
        {projects.length === 0 ? (
          NONE
        ) : (
          <ul className="flex flex-col gap-3">
            {projects.map((project, index) => (
              <li key={index} className="min-w-0 rounded-md border border-gray-200 p-3">
                <p className="text-base font-medium break-words text-gray-900">{project.title}</p>
                {project.description && (
                  <p className="mt-1 text-sm break-words whitespace-pre-line text-gray-700">{project.description}</p>
                )}
                {project.link && (
                  <p className="mt-1 text-sm">
                    <ExternalLink href={project.link} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Links">
        {links.length === 0 ? (
          NONE
        ) : (
          <ul className="flex flex-col gap-1">
            {links.map((link, index) => (
              <li key={index} className="min-w-0 text-base">
                <ExternalLink href={link} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Declaration">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Detail label="Choice">
            <DeclarationBadge choice={declaration?.choice} />
          </Detail>
          <Detail label="Recorded on">{declaration?.at ? formatDateTime(declaration.at) : '-'}</Detail>
        </dl>
      </Section>

      <Section title="Verification">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Detail label="Status">
            <VerifiedBadge verified={profile.verified} />
          </Detail>
          <Detail label="Verified on">
            {profile.verified && profile.verifiedAt ? formatDateTime(profile.verifiedAt) : 'Not verified'}
          </Detail>
        </dl>
      </Section>
    </div>
  )
}

// D68: verification happens only here, after the data has been shown. The profile is loaded fresh
// so staff verify what is stored now, not what the list showed earlier.
// Mount with key={student.userId} so each student starts with a clean state.
export default function StudentReviewDialog({ student, onClose, onProfileChange }) {
  const [reloadKey, setReloadKey] = useState(0)
  const [load, setLoad] = useState({ key: -1, profile: null, error: '' })
  const [verifying, setVerifying] = useState(false)
  const [notice, setNotice] = useState(null)
  const onProfileChangeRef = useRef(onProfileChange)
  const userId = student.userId

  useEffect(() => {
    onProfileChangeRef.current = onProfileChange
  })

  useEffect(() => {
    const controller = new AbortController()
    getProfile(userId, { signal: controller.signal })
      .then((profile) => {
        setLoad({ key: reloadKey, profile, error: '' })
        onProfileChangeRef.current?.(profile)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLoad({ key: reloadKey, profile: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [userId, reloadKey])

  const loading = load.key !== reloadKey
  const profile = load.profile

  async function handleVerify() {
    if (verifying) return
    setVerifying(true)
    setNotice(null)
    try {
      const saved = await verifyProfile(userId)
      setLoad((current) => ({ ...current, profile: saved }))
      onProfileChangeRef.current?.(saved)
      setNotice({ tone: 'success', text: 'The profile has been verified.' })
    } catch (error) {
      setNotice({ tone: 'error', title: 'Could not verify this profile', text: errorMessage(error) })
    } finally {
      setVerifying(false)
    }
  }

  let body
  if (loading) {
    body = <LoadingState text="Loading the profile..." />
  } else if (!profile) {
    body = (
      <Alert tone="error" title="Could not load this profile">
        <p>{load.error}</p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3 w-full md:w-auto"
          onClick={() => setReloadKey((key) => key + 1)}
        >
          Retry
        </Button>
      </Alert>
    )
  } else {
    body = (
      <div className="flex flex-col gap-6">
        <ProfileDetails profile={profile} />

        {notice && (
          <Alert tone={notice.tone} title={notice.title}>
            {notice.text}
          </Alert>
        )}

        {!profile.verified && (
          <div className="flex flex-col gap-3 border-t border-gray-200 pt-4">
            <p className="text-sm text-gray-700">{VERIFY_NOTE}</p>
            <div>
              <Button loading={verifying} onClick={handleVerify} className="w-full md:w-auto">
                {verifying ? 'Verifying...' : 'Verify this profile'}
              </Button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={student.name || 'Student profile'}
      footer={
        <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
          Close
        </Button>
      }
    >
      {body}
    </Modal>
  )
}
