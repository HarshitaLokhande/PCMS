import { NavLink } from 'react-router-dom'
import { sidebarRoutes } from '../../config/routes.js'

const linkBase =
  'flex min-h-11 items-center rounded-md px-3 text-base break-words ' +
  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600'

function linkClasses({ isActive }) {
  return isActive
    ? `${linkBase} bg-blue-50 font-semibold text-blue-700`
    : `${linkBase} text-gray-700 hover:bg-gray-100 hover:text-gray-900`
}

export default function Sidebar({ role, onNavigate }) {
  return (
    <nav aria-label="Main" className="p-3">
      <ul className="flex flex-col gap-1">
        {sidebarRoutes(role).map((route) => (
          <li key={route.path}>
            <NavLink to={route.path} onClick={onNavigate} className={linkClasses}>
              {route.title}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
