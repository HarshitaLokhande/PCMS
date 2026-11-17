import { useSyncExternalStore } from 'react'
import { getStatus, subscribeStatus } from '../socket/socketClient.js'

export function useSocketStatus() {
  const status = useSyncExternalStore(subscribeStatus, getStatus, getStatus)
  return { status, connected: status === 'connected' }
}
