import { use } from 'react'
import { AuthContext } from '../context/authContextObject.js'

export function useAuth() {
  const value = use(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
