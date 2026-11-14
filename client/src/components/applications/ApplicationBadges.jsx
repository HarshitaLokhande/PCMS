import { Badge } from '../ui'
import {
  applicationStatusLabel,
  applicationStatusTone,
  eligibilityStatusLabel,
  eligibilityStatusTone,
  reviewStatusLabel,
  reviewStatusTone,
  verifiedTone,
} from '../../utils/statusTones.js'

export function ApplicationStatusBadge({ status }) {
  return <Badge tone={applicationStatusTone(status)}>{applicationStatusLabel(status)}</Badge>
}

// Shown only while the application is Applied; NotRequired (and a missing review) shows nothing.
export function ReviewBadge({ status, applicationStatus }) {
  if (applicationStatus !== 'Applied') return null
  const label = reviewStatusLabel(status)
  if (!label) return null
  return <Badge tone={reviewStatusTone(status)}>{label}</Badge>
}

export function EligibilityBadge({ status }) {
  return <Badge tone={eligibilityStatusTone(status)}>{eligibilityStatusLabel(status)}</Badge>
}

// The verified flag stored in the application's profile snapshot. long adds the word "Profile".
export function SnapshotVerifiedBadge({ verified, long = false }) {
  const label = verified === true ? 'Verified' : 'Not verified'
  return (
    <Badge tone={verifiedTone(verified)}>{long ? `Profile ${label.toLowerCase()}` : label}</Badge>
  )
}
