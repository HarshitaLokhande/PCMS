import { Badge } from '../ui'
import {
  applicationStatusLabel,
  applicationStatusTone,
  eligibilityStatusLabel,
  eligibilityStatusTone,
  reviewStatusLabel,
  reviewStatusTone,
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
