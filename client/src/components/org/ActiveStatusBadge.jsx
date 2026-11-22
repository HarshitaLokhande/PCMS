import { Badge } from '../ui'
import { assignmentActiveLabel, assignmentActiveTone } from '../../utils/statusTones.js'

export default function ActiveStatusBadge({ active }) {
  return <Badge tone={assignmentActiveTone(active)}>{assignmentActiveLabel(active)}</Badge>
}
