import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'
import Sidebar from './Sidebar.jsx'
import TopBar, { DRAWER_ID } from './TopBar.jsx'

export default function AppLayout() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const menuButtonRef = useRef(null)
  const closeButtonRef = useRef(null)

  // The drawer remembers the page it was opened on, so any navigation closes it.
  const [drawerPath, setDrawerPath] = useState(null)
  const drawerOpen = drawerPath === location.pathname
  const closeDrawer = useCallback(() => setDrawerPath(null), [])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const menuButton = menuButtonRef.current
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape') closeDrawer()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      menuButton?.focus()
    }
  }, [drawerOpen, closeDrawer])

  // The router navigates inside a transition; logging out in the same transition stops
  // ProtectedRoute from rendering first and remembering this page for the next login.
  function handleLogout() {
    startTransition(() => {
      logout()
      navigate('/login', { replace: true })
    })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-sand md:h-dvh">
      <div inert={drawerOpen} className="flex min-h-0 flex-1 flex-col">
        <TopBar
          user={user}
          menuOpen={drawerOpen}
          onMenuClick={() => setDrawerPath(location.pathname)}
          menuButtonRef={menuButtonRef}
          onLogout={handleLogout}
        />
        <div className="flex min-h-0 flex-1">
          <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-sand-border bg-surface md:block">
            <Sidebar role={user.role} />
          </aside>
          <main className="min-w-0 flex-1 px-4 py-6 md:overflow-y-auto md:px-6 lg:px-8">
            <div className="mx-auto w-full max-w-6xl min-w-0">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      <div
        inert={!drawerOpen}
        className={`fixed inset-0 z-40 md:hidden ${drawerOpen ? '' : 'pointer-events-none'}`}
      >
        <div
          aria-hidden="true"
          onClick={closeDrawer}
          className={`absolute inset-0 bg-primary-900/50 transition-opacity ${drawerOpen ? 'opacity-100' : 'opacity-0'}`}
        />
        <div
          id={DRAWER_ID}
          role="dialog"
          aria-modal="true"
          aria-label="Main menu"
          className={`absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-sand-border bg-surface shadow-popover transition-transform ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex items-center justify-between gap-3 border-b border-sand-border px-4 py-2">
            <Link
              to="/dashboard"
              onClick={closeDrawer}
              className="type-heading inline-flex min-h-11 items-center rounded-md font-bold text-primary-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              <span className="border-b-2 border-accent-400 pb-0.5">PCMS</span>
            </Link>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeDrawer}
              aria-label="Close menu"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="size-5" aria-hidden="true" focusable="false">
                <path d="M5.28 4.22a.75.75 0 0 0-1.06 1.06L8.94 10l-4.72 4.72a.75.75 0 1 0 1.06 1.06L10 11.06l4.72 4.72a.75.75 0 1 0 1.06-1.06L11.06 10l4.72-4.72a.75.75 0 0 0-1.06-1.06L10 8.94 5.28 4.22Z" />
              </svg>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Sidebar role={user.role} onNavigate={closeDrawer} />
          </div>
        </div>
      </div>
    </div>
  )
}
