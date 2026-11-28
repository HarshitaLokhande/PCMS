import { NavLink } from 'react-router-dom'
import { sidebarRoutes } from '../../config/routes.js'

function linkClasses({ isActive }) {
  return isActive ? 'sidebar-link sidebar-link-active' : 'sidebar-link'
}

export default function Sidebar({ role, onNavigate }) {
  return (
    <nav aria-label="Main" className="p-3">
      <ul className="flex flex-col gap-1">
        {sidebarRoutes(role).map((route) => (
          <li key={route.path}>
            <NavLink to={route.path} onClick={onNavigate} className={linkClasses}>
              <span className="sidebar-link-label">{route.title}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
