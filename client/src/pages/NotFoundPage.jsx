import CenteredLayout from '../components/layout/CenteredLayout.jsx'
import { ButtonLink } from '../components/ui'

export default function NotFoundPage() {
  return (
    <CenteredLayout title="404: Page not found" subtitle="The page you asked for does not exist.">
      <ButtonLink to="/dashboard" fullWidth>
        Go to dashboard
      </ButtonLink>
    </CenteredLayout>
  )
}
