import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { getSocket, getStatus, subscribeSocket, subscribeStatus } from '../socket/socketClient.js'

// Module-level reference counts so multiple screens can share a room join.
const roomEntries = new Map()
const roomListeners = new Set()

function notifyRooms() {
  for (const listener of roomListeners) listener()
}

function subscribeRooms(listener) {
  roomListeners.add(listener)
  return () => roomListeners.delete(listener)
}

function getRefusedSnapshot() {
  const refused = []
  for (const [room, entry] of roomEntries) {
    if (entry.refused) refused.push(room)
  }
  refused.sort()
  return refused.join('|')
}

function tryJoin(room) {
  const entry = roomEntries.get(room)
  const socket = getSocket()
  if (!entry || entry.refused || !socket?.connected) return
  if (entry.pending) return
  entry.pending = true
  socket.emit('join', { room }, (ack) => {
    entry.pending = false
    if (ack && ack.ok === false) {
      entry.refused = true
      notifyRooms()
    }
  })
}

function rejoinAll() {
  for (const room of roomEntries.keys()) {
    tryJoin(room)
  }
}

function acquireRoom(room) {
  let entry = roomEntries.get(room)
  if (!entry) {
    entry = { count: 0, refused: false, pending: false }
    roomEntries.set(room, entry)
  }
  entry.count += 1
  if (entry.count === 1 && !entry.refused) {
    tryJoin(room)
  }
  notifyRooms()
}

function releaseRoom(room) {
  const entry = roomEntries.get(room)
  if (!entry) return
  entry.count -= 1
  if (entry.count > 0) {
    notifyRooms()
    return
  }
  roomEntries.delete(room)
  const socket = getSocket()
  if (socket?.connected) {
    socket.emit('leave', { room }, () => {})
  }
  notifyRooms()
}

let connectSocketRef = null

function bindConnect(socket) {
  if (connectSocketRef === socket) return
  if (connectSocketRef) {
    connectSocketRef.off('connect', rejoinAll)
    connectSocketRef = null
  }
  if (!socket) return
  socket.on('connect', rejoinAll)
  connectSocketRef = socket
  if (socket.connected) rejoinAll()
}

subscribeSocket(bindConnect)
bindConnect(getSocket())

function normalizeRooms(rooms) {
  if (!Array.isArray(rooms)) return []
  const seen = new Set()
  const list = []
  for (const value of rooms) {
    if (typeof value !== 'string') continue
    const room = value.trim().toLowerCase()
    if (!room || seen.has(room)) continue
    seen.add(room)
    list.push(room)
  }
  list.sort()
  return list
}

export function useSocketRooms(rooms) {
  const roomKey = Array.isArray(rooms)
    ? normalizeRooms(rooms).join('|')
    : ''
  const normalized = useMemo(
    () => (roomKey ? roomKey.split('|') : []),
    [roomKey]
  )
  const status = useSyncExternalStore(subscribeStatus, getStatus, getStatus)
  const refusedKey = useSyncExternalStore(subscribeRooms, getRefusedSnapshot, getRefusedSnapshot)

  useEffect(() => {
    for (const room of normalized) acquireRoom(room)
    return () => {
      for (const room of normalized) releaseRoom(room)
    }
  }, [normalized])

  const refusedRooms = useMemo(() => {
    void refusedKey
    const refused = []
    for (const room of normalized) {
      const entry = roomEntries.get(room)
      if (entry?.refused) refused.push(room)
    }
    return refused
  }, [normalized, refusedKey])

  return {
    connected: status === 'connected',
    refusedRooms,
  }
}
