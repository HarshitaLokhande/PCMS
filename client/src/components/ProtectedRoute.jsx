import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { NETWORK_ERROR_MESSAGE } from '../api/client.js'
import { useAuth } from '../hooks/useAuth.js'
import CenteredLayout from './layout/CenteredLayout.jsx'
import { Alert, Button, LoadingState } from './ui'

// Hides screens only; the server enforces authentication and roles on every request (AUTH-5).
export default function ProtectedRoute({ roles, children }) {
  const { user, status, retry } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <LoadingState text="Checking your session..." />

  // The token is kept so Retry can resume the session (D48).
  if (status === 'unreachable') {
    return (
      <CenteredLayout title="PCMS">
        <div className="flex flex-col gap-4">
          <Alert tone="error">{NETWORK_ERROR_MESSAGE}</Alert>
          <Button fullWidth onClick={retry}>
            Retry
          </Button>
        </div>
      </CenteredLayout>
    )
  }

  if (status !== 'authenticated' || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (roles && !roles.includes(user.role)) return <Navigate to="/forbidden" replace />

  return children ?? <Outlet />
}
