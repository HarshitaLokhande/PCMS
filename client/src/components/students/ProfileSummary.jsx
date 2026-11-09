import { Badge } from '../ui'
import { formatDate } from '../../utils/dates.js'
import ExternalLink from './ExternalLink.jsx'

function Detail({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="mt-0.5 text-base break-words text-gray-900">{children}</dd>
    </div>
  )
}

function VerificationBadge({ profile }) {
  if (profile.verified) return <Badge tone="green">Verified on {formatDate(profile.verifiedAt)}</Badge>
  return <Badge tone="amber">Not verified</Badge>
}

function DeclarationBadge({ declaration }) {
  if (declaration?.choice === 'agree') {
    return <Badge tone="green">Declaration agreed on {formatDate(declaration.at)}</Badge>
  }
  if (declaration?.choice === 'do_not_agree') return <Badge tone="red">Declaration not agreed</Badge>
  return <Badge tone="amber">Declaration not given</Badge>
}

function Section({ title, children }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-base font-semibold text-gray-900">{title}</h3>
      {children}
    </div>
  )
}

const NONE = <p className="text-sm text-gray-600">None added.</p>

export default function ProfileSummary({ profile, departmentName }) {
  const { skills = [], projects = [], links = [] } = profile

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        <VerificationBadge profile={profile} />
        <DeclarationBadge declaration={profile.declaration} />
      </div>

      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Detail label="Name">{profile.name || '-'}</Detail>
        <Detail label="Email">
          <span className="break-all">{profile.email || '-'}</span>
        </Detail>
        <Detail label="Enrollment number">{profile.enrollmentNo}</Detail>
        <Detail label="Programme">{profile.programme?.name || '-'}</Detail>
        <Detail label="Department">{departmentName || '-'}</Detail>
        <Detail label="Batch">{profile.batch}</Detail>
        <Detail label="Completed semesters">{profile.completedSemesters}</Detail>
        <Detail label="CGPA">{profile.cgpa}</Detail>
        <Detail label="10th percentage">{profile.tenthPercent}%</Detail>
        <Detail label="12th percentage">{profile.twelfthPercent}%</Detail>
        <Detail label="Active backlogs">{profile.activeBacklogs}</Detail>
        <Detail label="Cleared backlogs">{profile.clearedBacklogs}</Detail>
      </dl>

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
    </div>
  )
}
