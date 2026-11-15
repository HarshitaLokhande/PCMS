import { Badge } from '../ui'
import { debarmentStatusLabel, debarmentStatusTone } from '../../utils/statusTones.js'

export default function DebarmentStatusBadge({ status }) {
  return <Badge tone={debarmentStatusTone(status)}>{debarmentStatusLabel(status)}</Badge>
}
