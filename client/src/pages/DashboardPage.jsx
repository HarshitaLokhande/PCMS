import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.js'
import StudentChecklist from '../components/students/StudentChecklist.jsx'
import { Alert, Badge, Card, LoadingState, PageHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { firstName } from '../utils/names.js'
import { roleLabel } from '../utils/roles.js'

function ServerStatus() {
  const [health, setHealth] = useState({ status: 'loading', error: '' })

  useEffect(() => {
    const controller = new AbortController()
    api
      .get('/health', { auth: false, signal: controller.signal })
      .then(() => setHealth({ status: 'connected', error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setHealth({ status: 'error', error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [])

  if (health.status === 'loading') return <LoadingState text="Checking the server..." />
  if (health.status === 'error') return <Alert tone="error">{health.error}</Alert>
  return <Badge tone="green">Connected</Badge>
}

export default function DashboardPage() {
  const { user } = useAuth()

  return (
    <>
      <PageHeader title={`Welcome, ${firstName(user.name)}`} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
        {user.role === 'student' && <StudentChecklist className="md:col-span-2" />}
        <Card title="Your role">
          <Badge tone="blue">{roleLabel(user.role)}</Badge>
        </Card>
        <Card title="Server status">
          <ServerStatus />
        </Card>
      </div>
    </>
  )
}
