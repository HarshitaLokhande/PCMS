import { matchPath } from 'react-router-dom'
import { ROLES } from '../utils/roles.js'

// Single source of truth for app routes and the sidebar (D45). Sidebar order follows this list.
// inSidebar: false keeps a guarded route out of the sidebar (D71); sidebarRoles limits the sidebar link to those roles.
// Hiding a link is only a convenience: the server checks every request.
const LATER = 'a later day (the API is ready)'

export const CHANGE_PASSWORD_PATH = '/change-password'

export const routes = [
  { path: '/dashboard', title: 'Dashboard', roles: ROLES, builtOn: 'Day 2' },
  { path: '/profile', title: 'My profile', roles: ['student'], builtOn: 'Day 3' },
  { path: '/declaration', title: 'Declaration', roles: ['student'], builtOn: 'Day 3' },
  { path: '/students', title: 'Students', roles: ['admin', 'po', 'coordinator'], builtOn: 'Day 3' },
  {
    path: '/students/import',
    title: 'Import students',
    roles: ['admin', 'po', 'coordinator'],
    builtOn: 'Day 3',
    inSidebar: false,
  },
  { path: '/companies', title: 'Companies', roles: ['admin', 'po'], builtOn: 'Day 4' },
  {
    path: '/drives',
    title: 'Drives',
    roles: ['admin', 'po', 'coordinator', 'student'],
    builtOn: 'Day 4 (staff) and Day 5 (students)',
  },
  { path: '/drives/new', title: 'New drive', roles: ['admin', 'po'], builtOn: 'Day 4', inSidebar: false },
  {
    path: '/drives/:id',
    title: 'Drive',
    roles: ['admin', 'po', 'coordinator', 'student'],
    builtOn: 'Day 4',
    inSidebar: false,
  },
  { path: '/drives/:id/edit', title: 'Edit drive', roles: ['admin', 'po'], builtOn: 'Day 4', inSidebar: false },
  { path: '/applications', title: 'My applications', roles: ['student'], builtOn: 'Day 5' },
  { path: '/offers', title: 'Offers', roles: ['student'], builtOn: 'Day 6' },
  { path: '/results', title: 'Results and offers', roles: ['admin', 'po', 'coordinator'], builtOn: 'Day 6' },
  { path: '/reviews', title: 'Review cases', roles: ['admin', 'po'], builtOn: 'Day 5' },
  { path: '/debarments', title: 'Debarments', roles: ['admin', 'po'], builtOn: 'Day 6' },
  { path: '/queue', title: 'Queue', roles: ['admin', 'po', 'coordinator', 'volunteer'], builtOn: 'Day 7' },
  { path: '/interview-status', title: 'Interview status', roles: ['student'], builtOn: 'Day 7' },
  // D130: every role has the page (staff reach it from the bell); only students see it in the sidebar.
  {
    path: '/notifications',
    title: 'Notifications',
    roles: ROLES,
    builtOn: 'Day 5',
    sidebarRoles: ['student'],
  },
  { path: '/resume', title: 'Resume', roles: ['student'], builtOn: 'Day 10' },
  {
    path: '/experiences',
    title: 'Interview experiences',
    roles: ['student', 'admin', 'po', 'training'],
    builtOn: 'Day 10',
  },
  {
    path: '/training',
    title: 'Training',
    roles: ['student', 'admin', 'po', 'training'],
    builtOn: 'Day 10',
  },
  { path: '/analytics', title: 'Analytics', roles: ['admin', 'po', 'coordinator'], builtOn: 'Day 9' },
  { path: '/audit', title: 'Audit log', roles: ['admin', 'po', 'coordinator'], builtOn: 'Day 9' },
  { path: '/org', title: 'Organization', roles: ['admin', 'po'], builtOn: 'Admin A1' },
  { path: '/policy', title: 'Policy', roles: ['admin', 'po'], builtOn: 'Admin A2' },
  { path: '/accounts', title: 'Accounts', roles: ['admin', 'po'], builtOn: LATER },
  { path: CHANGE_PASSWORD_PATH, title: 'Change password', roles: ROLES, builtOn: 'Day 2', inSidebar: false },
]

// An exact path wins over a pattern, so a fixed path such as /drives/new never resolves to /drives/:id.
export function findRoute(pathname) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return (
    routes.find((route) => route.path === path) ??
    routes.find((route) => matchPath(route.path, path)) ??
    null
  )
}

export function canAccess(route, role) {
  return Boolean(route && role && route.roles.includes(role))
}

export function sidebarRoutes(role) {
  return routes.filter(
    (route) =>
      route.inSidebar !== false &&
      canAccess(route, role) &&
      (!route.sidebarRoles || route.sidebarRoles.includes(role))
  )
}
