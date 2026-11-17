import { io } from 'socket.io-client'

let socket = null
let currentToken = null
let status = 'disconnected'
let visibilityBound = false

const statusListeners = new Set()
const socketListeners = new Set()

function notifyStatus() {
  for (const listener of statusListeners) listener(status)
}

function notifySocket() {
  for (const listener of socketListeners) listener(socket)
}

function setStatus(next) {
  if (status === next) return
  status = next
  notifyStatus()
}

export function socketUrl() {
  const explicit = String(import.meta.env.VITE_SOCKET_URL || '').trim()
  if (explicit) return explicit.replace(/\/+$/, '')

  let base = String(import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '')
  if (base.toLowerCase().endsWith('/api')) {
    base = base.slice(0, -4).replace(/\/+$/, '')
  }
  return base
}

export function getStatus() {
  return status
}

export function subscribeStatus(callback) {
  statusListeners.add(callback)
  return () => statusListeners.delete(callback)
}

export function getSocket() {
  return socket
}

export function subscribeSocket(callback) {
  socketListeners.add(callback)
  return () => socketListeners.delete(callback)
}

function onVisibilityChange() {
  if (!socket || status === 'refused') return
  if (document.visibilityState === 'hidden') {
    socket.disconnect()
    if (status !== 'refused') setStatus('disconnected')
    return
  }
  if (document.visibilityState === 'visible' && !socket.connected) {
    setStatus('connecting')
    socket.connect()
  }
}

function bindVisibility() {
  if (visibilityBound) return
  document.addEventListener('visibilitychange', onVisibilityChange)
  visibilityBound = true
}

function unbindVisibility() {
  if (!visibilityBound) return
  document.removeEventListener('visibilitychange', onVisibilityChange)
  visibilityBound = false
}

function clearSocketInstance() {
  if (!socket) return
  socket.removeAllListeners()
  socket.disconnect()
  socket = null
  notifySocket()
}

export function connectSocket(token) {
  if (typeof token !== 'string' || token.length === 0) return
  if (socket && currentToken === token) return

  clearSocketInstance()
  currentToken = token
  setStatus('connecting')

  const next = io(socketUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  })

  next.on('connect', () => {
    setStatus('connected')
  })

  next.on('disconnect', () => {
    if (status !== 'refused') setStatus('disconnected')
  })

  next.on('connect_error', (error) => {
    if (error?.message === 'Unauthorized') {
      setStatus('refused')
      next.disconnect()
      return
    }
    if (status !== 'refused') setStatus('connecting')
  })

  socket = next
  notifySocket()
  bindVisibility()

  if (document.visibilityState === 'hidden') {
    next.disconnect()
    if (status !== 'refused') setStatus('disconnected')
  }
}

export function disconnectSocket() {
  unbindVisibility()
  currentToken = null
  clearSocketInstance()
  setStatus('disconnected')
}
