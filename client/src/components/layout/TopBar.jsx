import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CHANGE_PASSWORD_PATH } from '../../config/routes.js'
import { firstName, userInitials } from '../../utils/names.js'
import { roleLabel } from '../../utils/roles.js'
import { Button, ButtonLink } from '../ui'
import NotificationBell from './NotificationBell.jsx'

export const DRAWER_ID = 'app-drawer'

export default function TopBar({ user, menuOpen, onMenuClick, menuButtonRef, onLogout }) {
  const panelId = useId()
  const containerRef = useRef(null)
  const buttonRef = useRef(null)
  const [open, setOpen] = useState(false)

  const close = useCallback(() => setOpen(false), [])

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
    setOpen((current) => !current)
  }

  function handleLogout() {
    close()
    onLogout()
  }

  const initials = userInitials(user.name)
  const givenName = firstName(user.name)

  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-b-accent-400 bg-surface">
      <div className="flex min-w-0 items-center gap-2 px-4 py-2 md:gap-3 md:px-6">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={onMenuClick}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls={DRAWER_ID}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 md:hidden"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-6" aria-hidden="true" focusable="false">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <Link
          to="/dashboard"
          className="type-heading inline-flex min-h-11 shrink-0 items-center rounded-md font-bold text-primary-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        >
          <span className="border-b-2 border-accent-400 pb-0.5">PCMS</span>
        </Link>
        <div className="ml-auto flex min-w-0 shrink-0 items-center gap-1 sm:gap-2">
          <NotificationBell role={user.role} />
          <div ref={containerRef} className="relative min-w-0">
            <button
              ref={buttonRef}
              type="button"
              onClick={toggle}
              aria-label={`Account menu for ${user.name}`}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-md px-1.5 py-1 text-ink hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              <span
                aria-hidden="true"
                className="type-label inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-600 font-semibold text-white"
              >
                {initials}
              </span>
              <span className="type-body hidden min-w-0 truncate font-medium md:inline">{givenName}</span>
            </button>

            {open && (
              <div
                id={panelId}
                role="menu"
                aria-label="Account menu"
                className="menu-in absolute top-full right-0 z-40 mt-2 w-[min(16rem,calc(100vw-2rem))] rounded-lg border border-sand-border bg-surface shadow-popover"
              >
                <div className="border-b border-sand-border px-3 py-3">
                  <p className="type-heading truncate text-ink" title={user.name}>
                    {user.name}
                  </p>
                  <p className="type-caption mt-0.5 text-muted">{roleLabel(user.role)}</p>
                </div>
                <div className="flex flex-col gap-1 p-2">
                  <ButtonLink
                    to={CHANGE_PASSWORD_PATH}
                    variant="ghost"
                    size="sm"
                    fullWidth
                    role="menuitem"
                    className="justify-start"
                    onClick={close}
                  >
                    Change password
                  </ButtonLink>
                  <Button
                    variant="ghost"
                    size="sm"
                    fullWidth
                    role="menuitem"
                    className="justify-start"
                    onClick={handleLogout}
                  >
                    Log out
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
