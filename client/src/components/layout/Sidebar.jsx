import { NavLink } from 'react-router-dom'
import { sidebarRoutes } from '../../config/routes.js'

function linkClasses({ isActive }) {
  return isActive ? 'sidebar-link sidebar-link-active' : 'sidebar-link'
}

/** Path order inside each group (D309). Labels match the sidebar titles. */
const STUDENT_GROUPS = [
  { label: 'Overview', paths: ['/dashboard', '/notifications'] },
  { label: 'My profile', paths: ['/profile', '/declaration', '/resume'] },
  { label: 'Placement', paths: ['/drives', '/applications', '/offers', '/interview-status'] },
  { label: 'Prepare', paths: ['/experiences', '/training'] },
]

const STAFF_GROUPS = [
  { label: 'Overview', paths: ['/dashboard', '/analytics'] },
  { label: 'People and companies', paths: ['/students', '/companies'] },
  { label: 'Drives and results', paths: ['/drives', '/results', '/reviews', '/debarments', '/queue'] },
  { label: 'Learn', paths: ['/experiences', '/training'] },
  { label: 'Administration', paths: ['/audit', '/org', '/policy', '/accounts'] },
]

function groupDefsFor(role) {
  return role === 'student' ? STUDENT_GROUPS : STAFF_GROUPS
}

/**
 * Same links as sidebarRoutes(role), laid out under groups.
 * Few-link roles (volunteer, training) get a flat list with no headings.
 */
function groupedSidebarRoutes(role) {
  const links = sidebarRoutes(role)
  const byPath = new Map(links.map((route) => [route.path, route]))
  const used = new Set()
  const groups = []

  for (const def of groupDefsFor(role)) {
    const routes = []
    for (const path of def.paths) {
      const route = byPath.get(path)
      if (!route || used.has(path)) continue
      used.add(path)
      routes.push(route)
    }
    if (routes.length > 0) groups.push({ label: def.label, routes })
  }

  // Any leftover stays visible in the last group (or its own untitled group).
  const leftovers = links.filter((route) => !used.has(route.path))
  if (leftovers.length > 0) {
    if (groups.length > 0) {
      groups[groups.length - 1].routes.push(...leftovers)
    } else {
      groups.push({ label: null, routes: leftovers })
    }
  }

  const total = links.length
  if (total <= 3 && groups.length !== 1) {
    return [{ label: null, routes: links }]
  }
  if (groups.length === 1) {
    return [{ label: null, routes: groups[0].routes }]
  }
  return groups
}

function SidebarLinkList({ routes, onNavigate }) {
  return (
    <ul className="flex flex-col gap-1">
      {routes.map((route) => (
        <li key={route.path}>
          <NavLink to={route.path} onClick={onNavigate} className={linkClasses}>
            <span className="sidebar-link-label">{route.title}</span>
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

export default function Sidebar({ role, onNavigate }) {
  const groups = groupedSidebarRoutes(role)

  return (
    <nav aria-label="Main" className="p-3">
      <div className="flex flex-col">
        {groups.map((group, index) => {
          const key = group.label || `links-${index}`
          if (!group.label) {
            return (
              <div key={key} className={index > 0 ? 'mt-4' : undefined}>
                <SidebarLinkList routes={group.routes} onNavigate={onNavigate} />
              </div>
            )
          }
          return (
            <div
              key={key}
              role="group"
              aria-label={group.label}
              className={index > 0 ? 'mt-4' : undefined}
            >
              <div
                aria-hidden="true"
                className="px-3 pb-1 text-xs font-medium tracking-wider text-primary-300 uppercase"
              >
                {group.label}
              </div>
              <SidebarLinkList routes={group.routes} onNavigate={onNavigate} />
            </div>
          )
        })}
      </div>
    </nav>
  )
}
