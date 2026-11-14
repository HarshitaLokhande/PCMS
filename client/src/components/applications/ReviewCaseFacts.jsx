import { SnapshotVerifiedBadge } from './ApplicationBadges.jsx'
import { companyAndRole, orDash, percent, reasonTexts } from '../../utils/applicationText.js'
import { formatDateTime } from '../../utils/dates.js'

export function EligibilityReasons({ application }) {
  const reasons = reasonTexts(application)
  if (reasons.length === 0) return <p className="text-sm text-gray-600">No reasons recorded.</p>
  return (
    <ul aria-label="Eligibility reasons" className="list-disc pl-5 text-sm text-gray-800">
      {reasons.map((reason, index) => (
        <li key={`${index}-${reason}`} className="break-words">
          {reason}
        </li>
      ))}
    </ul>
  )
}

function Fact({ label, wide = false, children }) {
  return (
    <div className={`min-w-0 ${wide ? 'col-span-2' : ''}`}>
      <dt className="text-gray-600">{label}</dt>
      <dd className="break-words text-gray-900">{children}</dd>
    </div>
  )
}

// D133: the snapshot summary, the drive and the reasons of a held application.
// programmeName(programmeId) returns a display name.
export default function ReviewCaseFacts({ application, programmeName }) {
  const snapshot = application.snapshot ?? {}
  return (
    <div className="flex flex-col gap-3">
      <div className="min-w-0">
        <p className="text-base font-medium break-words text-gray-900">{snapshot.name || '-'}</p>
        <p className="text-sm break-all text-gray-600">{snapshot.email || '-'}</p>
        <div className="mt-2">
          <SnapshotVerifiedBadge verified={snapshot.verified} long />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Fact label="Enrollment no." wide>
          {orDash(snapshot.enrollmentNo)}
        </Fact>
        <Fact label="Programme" wide>
          {programmeName(snapshot.programmeId)}
        </Fact>
        <Fact label="Batch">{orDash(snapshot.batch)}</Fact>
        <Fact label="CGPA">{orDash(snapshot.cgpa)}</Fact>
        <Fact label="10th">{percent(snapshot.tenthPercent)}</Fact>
        <Fact label="12th">{percent(snapshot.twelfthPercent)}</Fact>
        <Fact label="Active backlogs" wide>
          {orDash(snapshot.activeBacklogs)}
        </Fact>
        <Fact label="Company and role" wide>
          {companyAndRole(application)}
        </Fact>
        <Fact label="Applied" wide>
          {formatDateTime(application.appliedAt)}
        </Fact>
      </dl>
      <div className="min-w-0">
        <p className="mb-1 text-sm text-gray-600">Eligibility reasons</p>
        <EligibilityReasons application={application} />
      </div>
    </div>
  )
}
