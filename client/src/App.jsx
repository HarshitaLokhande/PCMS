import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Badge, Button, Card, LoadingState, PageHeader } from './components/ui'
import { AuthProvider } from './context/AuthContext.jsx'
import { useAuth } from './hooks/useAuth.js'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import { roleLabel } from './utils/roles.js'

// Temporary until prompt 4 adds the real layout and dashboard.
function TemporaryDashboard() {
  const { user, status, logout } = useAuth()

  if (status === 'loading') return <LoadingState text="Checking your session..." />
  if (status !== 'authenticated') return <Navigate to="/login" replace />

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl px-4 py-8">
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome, ${user.name}`}
        actions={
          <Button variant="secondary" onClick={logout}>
            Log out
          </Button>
        }
      />
      <Card title="Your account">
        <div className="flex flex-wrap items-center gap-2 text-base break-words text-gray-700">
          <span className="min-w-0">{user.name}</span>
          <Badge tone="blue">{roleLabel(user.role)}</Badge>
        </div>
      </Card>
    </main>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/dashboard" element={<TemporaryDashboard />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
