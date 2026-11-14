import { useState } from 'react'
import { ApiError, errorMessage } from '../../api/client.js'
import { applyToDrive } from '../../api/applications.js'
import { ApplicationStatusBadge, EligibilityBadge, ReviewBadge } from '../applications/ApplicationBadges.jsx'
import { Alert, Button, ButtonLink, Card, LoadingState, Modal } from '../ui'
import { formatDateTime } from '../../utils/dates.js'

const HELD_NOTE =
  'Your profile is not verified yet. Your application will be held until a placement officer reviews it.'

// D132: while registration has not opened, the opening time comes first and the closing time second.
function registrationLines(state, dates = {}) {
  const closes = formatDateTime(dates.registrationClosesAt)
  if (state === 'NotOpenYet') {
    return [`Registration opens ${formatDateTime(dates.registrationOpensAt)}.`, `Register by ${closes}.`]
  }
  if (state === 'Open') return [`Registration closes ${closes}.`]
  return [`Registration closed ${closes}.`]
}

// The server's message plus any reasons in details (NOT_ELIGIBLE sends { code, message } for each reason).
function refusal(error) {
  const message = errorMessage(error)
  const reasons =
    error instanceof ApiError && Array.isArray(error.details)
      ? [...new Set(error.details.map((item) => item?.message).filter((text) => text && text !== message))]
      : []
  return { message, reasons }
}

// D128: the student's eligibility for this drive and the Apply button. The server stays the authority.
// eligibility is the GET /drives/:id/eligibility result; onReload() asks the page to load it again.
export default function EligibilityCard({ companyName, dates, eligibility, loading, error, onReload }) {
  const [confirming, setConfirming] = useState(false)
  const [applying, setApplying] = useState(false)
  const [outcome, setOutcome] = useState(null)

  async function apply() {
    if (applying || !eligibility) return
    setApplying(true)
    setOutcome(null)
    try {
      const application = await applyToDrive(eligibility.driveId)
      const held = application?.review?.status === 'Pending'
      setOutcome({
        tone: 'success',
        message: held
          ? `You applied to ${companyName}. Your application is held until a placement officer reviews it.`
          : `You applied to ${companyName}.`,
        reasons: [],
      })
    } catch (failure) {
      setOutcome({ tone: 'error', ...refusal(failure) })
    } finally {
      setApplying(false)
      setConfirming(false)
    }
    onReload()
  }

  let body
  if (loading) {
    body = <LoadingState text="Checking your eligibility..." />
  } else if (error || !eligibility) {
    body = (
      <Alert tone="error" title="Could not check your eligibility">
        <p>{errorMessage(error)}</p>
        <Button variant="secondary" size="sm" className="mt-3 w-full md:w-auto" onClick={onReload}>
          Retry
        </Button>
      </Alert>
    )
  } else {
    const reasons = Array.isArray(eligibility.reasons) ? eligibility.reasons : []
    const profileMissing = reasons.some((reason) => reason?.code === 'PROFILE_MISSING')
    const application = eligibility.application
    const canApply =
      eligibility.status !== 'NotEligible' && eligibility.registrationOpen === true && !application

    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base text-gray-700">Result:</span>
          <EligibilityBadge status={eligibility.status} />
        </div>

        {reasons.length > 0 && (
          <ul aria-label="Reasons" className="list-disc pl-5 text-base text-gray-800">
            {reasons.map((reason, index) => (
              <li key={`${reason?.code}-${index}`} className="break-words">
                {reason?.message}
              </li>
            ))}
          </ul>
        )}

        {profileMissing && (
          <div>
            <ButtonLink to="/profile" variant="secondary" className="w-full md:w-auto">
              Create my profile
            </ButtonLink>
          </div>
        )}

        <div className="flex flex-col gap-1 text-base text-gray-900">
          {registrationLines(eligibility.registrationState, dates).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>

        {application && (
          <div className="flex flex-col gap-3 rounded-md border border-gray-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base text-gray-700">Your application:</span>
              <ApplicationStatusBadge status={application.status} />
              <ReviewBadge status={application.review?.status} applicationStatus={application.status} />
            </div>
            <div>
              <ButtonLink to="/applications" variant="secondary" size="sm" className="w-full md:w-auto">
                Go to my applications
              </ButtonLink>
            </div>
          </div>
        )}

        {eligibility.status === 'RequiresReview' && !application && (
          <Alert tone="warning">
            <p>{HELD_NOTE}</p>
            <ButtonLink to="/profile" variant="secondary" size="sm" className="mt-3 w-full md:w-auto">
              Go to my profile
            </ButtonLink>
          </Alert>
        )}

        {canApply && (
          <div>
            <Button onClick={() => setConfirming(true)} disabled={applying} className="w-full md:w-auto">
              Apply
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <Card title="Your eligibility">
        {outcome && (
          <Alert
            tone={outcome.tone}
            title={outcome.tone === 'error' ? 'Your application was not sent' : undefined}
            className="mb-4"
          >
            <p>{outcome.message}</p>
            {outcome.reasons.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {outcome.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        {body}
      </Card>

      <Modal
        open={confirming}
        onClose={() => {
          if (!applying) setConfirming(false)
        }}
        title="Apply to this drive"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setConfirming(false)}
              disabled={applying}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button onClick={apply} loading={applying} className="w-full sm:w-auto">
              {applying ? 'Applying...' : 'Apply'}
            </Button>
          </>
        }
      >
        <p>Apply to {companyName}? You can withdraw later from My applications.</p>
      </Modal>
    </>
  )
}
