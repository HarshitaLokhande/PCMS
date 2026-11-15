import { Badge } from '../ui'
import {
  offerFinalLabel,
  offerFinalTone,
  offerStatusLabel,
  offerStatusTone,
  offerTypeLabel,
  offerTypeTone,
} from '../../utils/statusTones.js'

export function OfferStatusBadge({ status }) {
  return <Badge tone={offerStatusTone(status)}>{offerStatusLabel(status)}</Badge>
}

export function OfferTypeBadge({ type }) {
  return <Badge tone={offerTypeTone(type)}>{offerTypeLabel(type)}</Badge>
}

export function OfferFinalBadge({ isFinal }) {
  if (isFinal !== true) return null
  return <Badge tone={offerFinalTone()}>{offerFinalLabel()}</Badge>
}
