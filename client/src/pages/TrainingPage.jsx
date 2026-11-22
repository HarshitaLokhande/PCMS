import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.js'
import { listSessions } from '../api/training.js'
import PoSessionsView from '../components/training/PoSessionsView.jsx'
import StaffSessionsView from '../components/training/StaffSessionsView.jsx'
import StudentSessionCard from '../components/training/StudentSessionCard.jsx'
import {
  Alert,
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  Pagination,
  Select,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'

const TITLE = 'Training sessions'
const PAGE_SIZE = 20
const EMPTY_MESSAGE = 'Nothing here yet'

const STUDENT_WHEN = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
]

const STAFF_WHEN = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'all', label: 'All' },
]

// TRN-1 to TRN-3 / UC-51 to UC-53 / D258 to D261, D265.
export default function TrainingPage() {
  const { user } = useAuth()
  const role = user?.role
  const isStudent = role === 'student'
  const isPo = role === 'po'
  const isStaff = role === 'admin' || role === 'training'
  const whenOptions = isStudent ? STUDENT_WHEN : STAFF_WHEN

  const [when, setWhen] = useState('upcoming')
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [notice, setNotice] = useState('')

  const filterKey = when
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    listSessions({ when, page, limit: PAGE_SIZE }, { signal: controller.signal })
      .then(({ items, meta }) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, items, meta, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [when, page, reloadKey, requestKey])

  const loading = result.key !== requestKey
  const items = loading ? [] : result.items
  const meta = loading ? null : result.meta
  const error = loading ? '' : result.error

  function refresh() {
    setNotice('')
    setReloadKey((key) => key + 1)
  }

  let body = null
  if (isStudent) {
    body = (
      <div className="flex flex-col gap-4">
        {items.map((session) => (
          <StudentSessionCard key={session.id} session={session} onChanged={refresh} />
        ))}
      </div>
    )
  } else if (isStaff) {
    body = (
      <StaffSessionsView
        items={items}
        onChanged={refresh}
        onNotice={(message) => setNotice(message)}
      />
    )
  } else if (isPo) {
    body = <PoSessionsView items={items} />
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        actions={
          <Button variant="secondary" onClick={refresh} className="min-h-10">
            Refresh
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Select
          label="When"
          value={when}
          onChange={(event) => setWhen(event.target.value)}
          options={whenOptions}
          className="w-full sm:max-w-xs"
        />
      </div>
      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {loading && <LoadingState label="Loading sessions..." />}
      {!loading && error && (
        <Alert tone="error" title="Could not load sessions">
          {error}
        </Alert>
      )}
      {!loading && !error && isStudent && items.length === 0 && (
        <EmptyState message={EMPTY_MESSAGE} />
      )}
      {!loading && !error && (isStaff || isPo) && body}
      {!loading && !error && isStudent && items.length > 0 && body}
      {!loading && !error && meta && (
        <div className="mt-4">
          <Pagination
            page={meta.page ?? page}
            limit={meta.limit ?? PAGE_SIZE}
            total={meta.total ?? 0}
            onPageChange={(next) => setPageState({ filterKey, page: next })}
            label="Training sessions pages"
          />
        </div>
      )}
    </>
  )
}
