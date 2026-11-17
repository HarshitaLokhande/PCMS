import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/client.js'
import { listNotifications, markAllNotificationsRead, markNotificationRead } from '../api/notifications.js'
import NotificationItem from '../components/notifications/NotificationItem.jsx'
import { Alert, Button, Card, Checkbox, EmptyState, LoadingState, Pagination, PageHeader } from '../components/ui'
import { useAuth } from '../hooks/useAuth.js'
import { useSocketEvent } from '../hooks/useSocketEvent.js'
import {
  announceNotificationsChanged,
  notificationTarget,
  onNotificationsChanged,
} from '../utils/notifications.js'

const TITLE = 'Notifications'
const PAGE_SIZE = 20
const SOURCE = 'page'
const SOCKET_DEBOUNCE_MS = 300

export default function NotificationsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [pageState, setPageState] = useState({ filterKey: null, page: 1 })
  const [reloadKey, setReloadKey] = useState(0)
  const [result, setResult] = useState({ key: null, items: [], meta: null, error: '' })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState({ tone: 'success', text: '' })
  const socketTimerRef = useRef(null)

  // Turning the filter on or off starts again at page 1.
  const filterKey = unreadOnly ? 'unread' : 'all'
  if (pageState.filterKey !== filterKey) setPageState({ filterKey, page: 1 })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const requestKey = `${filterKey}|${page}|${reloadKey}`

  useEffect(() => {
    const controller = new AbortController()
    const params = { page, limit: PAGE_SIZE, unread: unreadOnly ? 'true' : undefined }
    listNotifications(params, { signal: controller.signal })
      .then(({ items, meta }) => setResult({ key: requestKey, items, meta, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setResult({ key: requestKey, items: [], meta: null, error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [page, unreadOnly, requestKey])

  // A change made from the bell reloads this page.
  useEffect(
    () =>
      onNotificationsChanged((source) => {
        if (source !== SOURCE) setReloadKey((key) => key + 1)
      }),
    []
  )

  useEffect(() => () => {
    if (socketTimerRef.current != null) clearTimeout(socketTimerRef.current)
  }, [])

  useSocketEvent('notification:new', () => {
    if (socketTimerRef.current != null) clearTimeout(socketTimerRef.current)
    socketTimerRef.current = setTimeout(() => {
      socketTimerRef.current = null
      setReloadKey((key) => key + 1)
    }, SOCKET_DEBOUNCE_MS)
  })

  useSocketEvent('connect', () => {
    setReloadKey((key) => key + 1)
  })

  const loading = result.key !== requestKey

  function markLocally(predicate) {
    setResult((current) => ({
      ...current,
      items: current.items.map((item) => (predicate(item) ? { ...item, read: true } : item)),
    }))
  }

  async function select(notification) {
    if (busy) return
    const target = notificationTarget(notification, user.role)
    setNotice({ tone: 'success', text: '' })
    if (notification.read !== true) {
      setBusy(true)
      try {
        await markNotificationRead(notification.id)
        markLocally((item) => item.id === notification.id)
        announceNotificationsChanged(SOURCE)
      } catch (error) {
        if (!target) setNotice({ tone: 'error', text: errorMessage(error) })
      } finally {
        setBusy(false)
      }
    }
    if (target) navigate(target)
  }

  async function markAll() {
    if (busy) return
    setBusy(true)
    setNotice({ tone: 'success', text: '' })
    try {
      const updated = await markAllNotificationsRead()
      markLocally(() => true)
      announceNotificationsChanged(SOURCE)
      let text = `${updated} notifications marked as read.`
      if (updated === 0) text = 'Everything was already read.'
      else if (updated === 1) text = '1 notification marked as read.'
      setNotice({ tone: 'success', text })
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error) })
    } finally {
      setBusy(false)
    }
  }

  let body
  if (loading) {
    body = (
      <Card>
        <LoadingState text="Loading notifications..." />
      </Card>
    )
  } else if (result.error) {
    body = (
      <Alert tone="error" title="Could not load notifications">
        <p>{result.error}</p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3 w-full md:w-auto"
          onClick={() => setReloadKey((key) => key + 1)}
        >
          Retry
        </Button>
      </Alert>
    )
  } else if (result.items.length === 0) {
    body = (
      <Card>
        <EmptyState title={unreadOnly ? 'No unread notifications.' : 'Nothing here yet'} />
      </Card>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <ul
          aria-label="Notifications"
          className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200 bg-white"
        >
          {result.items.map((notification) => (
            <li key={notification.id}>
              <NotificationItem notification={notification} onSelect={select} disabled={busy} />
            </li>
          ))}
        </ul>
        {result.meta && (
          <Pagination
            label="Notifications pages"
            page={result.meta.page}
            limit={result.meta.limit}
            total={result.meta.total}
            onPageChange={(next) => setPageState({ filterKey, page: next })}
          />
        )}
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title={TITLE}
        subtitle="Messages about your drives and applications. Select one to open it."
        actions={
          <Button
            variant="secondary"
            onClick={markAll}
            loading={busy}
            disabled={loading}
            className="w-full md:w-auto"
          >
            Mark all as read
          </Button>
        }
      />

      <div className="mb-4 md:max-w-sm">
        <Checkbox label="Unread only" checked={unreadOnly} onChange={setUnreadOnly} disabled={busy} />
      </div>

      {notice.text && (
        <Alert tone={notice.tone} className="mb-4">
          {notice.text}
        </Alert>
      )}

      {body}
    </>
  )
}
