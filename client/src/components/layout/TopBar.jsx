import { Link } from 'react-router-dom'
import { CHANGE_PASSWORD_PATH } from '../../config/routes.js'
import { roleLabel } from '../../utils/roles.js'
import { Badge, Button, ButtonLink } from '../ui'
import NotificationBell from './NotificationBell.jsx'

export const DRAWER_ID = 'app-drawer'

export default function TopBar({ user, menuOpen, onMenuClick, menuButtonRef, onLogout }) {
  return (
    <header className="sticky top-0 z-30 border-b border-sand-border bg-surface">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 md:flex-nowrap md:gap-3 md:px-6">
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
          className="inline-flex min-h-11 shrink-0 items-center rounded-md text-lg font-bold text-primary-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
        >
          <span className="border-b-2 border-accent-400 pb-0.5">PCMS</span>
        </Link>
        <div className="order-last flex w-full min-w-0 items-center gap-2 pb-1 md:order-none md:ml-auto md:w-auto md:pb-0">
          <span className="min-w-0 truncate text-base text-ink" title={user.name}>
            {user.name}
          </span>
          <Badge tone="blue">{roleLabel(user.role)}</Badge>
          <div className="ml-auto shrink-0 md:ml-0">
            <NotificationBell role={user.role} />
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
          <ButtonLink to={CHANGE_PASSWORD_PATH} variant="ghost" size="sm">
            Change password
          </ButtonLink>
          <Button variant="secondary" size="sm" onClick={onLogout}>
            Log out
          </Button>
        </div>
      </div>
    </header>
  )
}
