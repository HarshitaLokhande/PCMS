import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { findRoute } from '../config/routes.js'

const OTHER_TITLES = {
  '/login': 'Log in',
  '/register': 'Create account',
  '/forgot-password': 'Forgot password',
  '/reset-password': 'Reset password',
  '/forbidden': 'Access denied',
  '/dev/components': 'UI components',
}

export default function DocumentTitle() {
  const { pathname } = useLocation()

  useEffect(() => {
    const title = findRoute(pathname)?.title ?? OTHER_TITLES[pathname] ?? 'Page not found'
    document.title = `${title} - PCMS`
  }, [pathname])

  return null
}
