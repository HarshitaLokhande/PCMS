import CenteredLayout from '../components/layout/CenteredLayout.jsx'
import { ButtonLink } from '../components/ui'

export default function ForbiddenPage() {
  return (
    <CenteredLayout title="403: Access denied" subtitle="Your role does not have access to this page.">
      <ButtonLink to="/dashboard" fullWidth>
        Go to dashboard
      </ButtonLink>
    </CenteredLayout>
  )
}
