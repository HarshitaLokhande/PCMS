import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { errorMessage } from '../../api/client.js'
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/notifications.js'
import { useSocketEvent } from '../../hooks/useSocketEvent.js'
import { useSocketStatus } from '../../hooks/useSocketStatus.js'
import {
  announceNotificationsChanged,
  notificationTarget,
  onNotificationsChanged,
  unreadCountText,
} from '../../utils/notifications.js'
import NotificationItem from '../notifications/NotificationItem.jsx'
import { Alert, Button, ButtonLink, EmptyState, LoadingState } from '../ui'

const POLL_CONNECTED_MS = 60000
const POLL_FALLBACK_MS = 15000
const SOCKET_DEBOUNCE_MS = 300
const LATEST_COUNT = 5
const SOURCE = 'bell'

const tabVisible = () => document.visibilityState === 'visible'

// D130 / D227: 60s while connected, 15s otherwise; visible tab and focus only. A failed poll keeps the last count.
function useUnreadCount() {
  const [count, setCount] = useState(0)
  const controllerRef = useRef(null)
  const { connected } = useSocketStatus()
  const pollMs = connected ? POLL_CONNECTED_MS : POLL_FALLBACK_MS

  const refresh = useCallback(() => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    getUnreadCount({ signal: controller.signal })
      .then((next) => {
        if (!controller.signal.aborted) setCount(next)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    refresh()
    const refreshIfVisible = () => {
      if (tabVisible()) refresh()
    }
    const timer = setInterval(refreshIfVisible, pollMs)
    window.addEventListener('focus', refreshIfVisible)
    document.addEventListener('visibilitychange', refreshIfVisible)
    const stopListening = onNotificationsChanged((source) => {
      if (source !== SOURCE) refresh()
    })
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refreshIfVisible)
      document.removeEventListener('visibilitychange', refreshIfVisible)
      stopListening()
      controllerRef.current?.abort()
    }
  }, [refresh, pollMs])

  return { count, refresh }
}

function BellIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-6"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  )
}

export default function NotificationBell({ role }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { count, refresh } = useUnreadCount()
  const panelId = useId()
  const containerRef = useRef(null)
  const buttonRef = useRef(null)
  const openRef = useRef(false)
  const socketTimerRef = useRef(null)

  // The dropdown remembers the page it was opened on, so any navigation closes it.
  const [openPath, setOpenPath] = useState(null)
  const open = openPath === location.pathname
  const [loadKey, setLoadKey] = useState(0)
  const [latest, setLatest] = useState({ key: null, items: [], error: '' })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  const close = useCallback(() => setOpenPath(null), [])

  useEffect(() => {
    openRef.current = open
  }, [open])

  useEffect(() => () => {
    if (socketTimerRef.current != null) clearTimeout(socketTimerRef.current)
  }, [])

  useSocketEvent('notification:new', () => {
    if (socketTimerRef.current != null) clearTimeout(socketTimerRef.current)
    socketTimerRef.current = setTimeout(() => {
      socketTimerRef.current = null
      refresh()
      if (openRef.current) setLoadKey((key) => key + 1)
    }, SOCKET_DEBOUNCE_MS)
  })

  useSocketEvent('connect', () => {
    refresh()
    if (openRef.current) setLoadKey((key) => key + 1)
  })

  useEffect(() => {
    if (!open) return undefined
    const controller = new AbortController()
    listNotifications({ page: 1, limit: LATEST_COUNT }, { signal: controller.signal })
      .then(({ items }) => setLatest({ key: loadKey, items, error: '' }))
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setLatest({ key: loadKey, items: [], error: errorMessage(error) })
      })
    return () => controller.abort()
  }, [open, loadKey])

  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return
      close()
      buttonRef.current?.focus()
    }
    function handlePointerDown(event) {
      if (!containerRef.current?.contains(event.target)) close()
    }
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [open, close])

  function toggle() {
    if (open) {
      close()
      return
    }
    setActionError('')
    setLoadKey((key) => key + 1)
    setOpenPath(location.pathname)
    refresh()
  }

  function markLocally(predicate) {
    setLatest((current) => ({
      ...current,
      items: current.items.map((item) => (predicate(item) ? { ...item, read: true } : item)),
    }))
  }

  async function select(notification) {
    if (busy) return
    const target = notificationTarget(notification, role)
    setActionError('')
    if (notification.read !== true) {
      setBusy(true)
      try {
        await markNotificationRead(notification.id)
        markLocally((item) => item.id === notification.id)
        announceNotificationsChanged(SOURCE)
        refresh()
      } catch (error) {
        if (!target) setActionError(errorMessage(error))
      } finally {
        setBusy(false)
      }
    }
    if (target) {
      close()
      navigate(target)
    }
  }

  async function markAll() {
    if (busy) return
    setBusy(true)
    setActionError('')
    try {
      await markAllNotificationsRead()
      markLocally(() => true)
      announceNotificationsChanged(SOURCE)
      refresh()
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const countText = unreadCountText(count)
  const label = count > 0 ? `Notifications, ${count} unread` : 'Notifications, none unread'
  const loading = latest.key !== loadKey
  const hasUnread = count > 0 || latest.items.some((item) => item.read !== true)

  let body
  if (loading) body = <LoadingState text="Loading notifications..." />
  else if (latest.error) {
    body = (
      <div className="p-3">
        <Alert tone="error" title="Could not load notifications">
          <p>{latest.error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3 w-full"
            onClick={() => setLoadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </Alert>
      </div>
    )
  } else if (latest.items.length === 0) body = <EmptyState />
  else {
    body = (
      <ul className="divide-y divide-primary-100">
        {latest.items.map((notification) => (
          <li key={notification.id}>
            <NotificationItem notification={notification} onSelect={select} disabled={busy} />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
      >
        <BellIcon />
        {countText && (
          <span
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-xs leading-5 font-semibold text-white"
          >
            {countText}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Latest notifications"
          className="menu-in absolute top-full right-0 z-40 mt-2 flex max-h-[calc(100dvh-8rem)] w-[min(24rem,calc(100vw-2rem))] flex-col rounded-lg border border-sand-border bg-surface shadow-popover"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sand-border px-3 py-2">
            <h2 className="text-base font-semibold text-ink">Notifications</h2>
            <Button variant="ghost" size="sm" onClick={markAll} disabled={busy || !hasUnread}>
              Mark all as read
            </Button>
          </div>
          {actionError && (
            <div className="border-b border-sand-border p-3">
              <Alert tone="error">{actionError}</Alert>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
          <div className="border-t border-sand-border p-2">
            <ButtonLink to="/notifications" variant="secondary" size="sm" fullWidth onClick={close}>
              See all
            </ButtonLink>
          </div>
        </div>
      )}
    </div>
  )
}
