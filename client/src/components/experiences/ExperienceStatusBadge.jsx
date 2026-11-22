import { Badge } from '../ui'
import { experienceStatusLabel, experienceStatusTone } from '../../utils/statusTones.js'

export default function ExperienceStatusBadge({ status }) {
  return <Badge tone={experienceStatusTone(status)}>{experienceStatusLabel(status)}</Badge>
}
