import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { login as apiLogin, me as apiMe, register as apiRegister } from '../api/auth.js'
import { ApiError, setUnauthorizedHandler } from '../api/client.js'
import { connectSocket, disconnectSocket } from '../socket/socketClient.js'
import { clearToken, getToken, setToken } from '../utils/tokenStorage.js'
import { AuthContext } from './authContextObject.js'

const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again.'

// status: 'loading' | 'authenticated' | 'anonymous' | 'unreachable' (D48)
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState(() => (getToken() ? 'loading' : 'anonymous'))
  const [sessionMessage, setSessionMessage] = useState('')
  const checkRef = useRef(null)

  // Registered before the session check below so a 401 from me() is handled too.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearToken()
      disconnectSocket()
      setUser(null)
      setStatus('anonymous')
      setSessionMessage(SESSION_EXPIRED_MESSAGE)
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  const cancelCheck = useCallback(() => {
    checkRef.current?.abort()
    checkRef.current = null
  }, [])

  // Only a 401 clears the token; a network error or 5xx keeps it so the user can retry (D48).
  const runCheck = useCallback(() => {
    cancelCheck()
    const controller = new AbortController()
    checkRef.current = controller
    apiMe({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return
        setUser(data.user)
        setStatus('authenticated')
        const token = getToken()
        if (token) connectSocket(token)
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setUser(null)
        if (error instanceof ApiError && error.status === 401) {
          clearToken()
          disconnectSocket()
          setStatus('anonymous')
        } else {
          setStatus('unreachable')
        }
      })
      .finally(() => {
        if (checkRef.current === controller) checkRef.current = null
      })
  }, [cancelCheck])

  useEffect(() => {
    if (getToken()) runCheck()
    return cancelCheck
  }, [runCheck, cancelCheck])

  const retry = useCallback(() => {
    if (!getToken()) {
      cancelCheck()
      disconnectSocket()
      setUser(null)
      setStatus('anonymous')
      return
    }
    setStatus('loading')
    runCheck()
  }, [runCheck, cancelCheck])

  const startSession = useCallback(
    ({ token, user: nextUser }) => {
      cancelCheck()
      setToken(token)
      setUser(nextUser)
      setStatus('authenticated')
      setSessionMessage('')
      connectSocket(getToken())
      return nextUser
    },
    [cancelCheck]
  )

  const login = useCallback(
    async (email, password) => startSession(await apiLogin(email, password)),
    [startSession]
  )

  const register = useCallback(
    async (name, email, password) => startSession(await apiRegister(name, email, password)),
    [startSession]
  )

  const logout = useCallback(() => {
    cancelCheck()
    clearToken()
    disconnectSocket()
    setUser(null)
    setStatus('anonymous')
    setSessionMessage('')
  }, [cancelCheck])

  const value = useMemo(
    () => ({ user, status, sessionMessage, login, register, logout, retry }),
    [user, status, sessionMessage, login, register, logout, retry]
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
