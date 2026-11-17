import { useEffect, useRef } from 'react'
import { getSocket, subscribeSocket } from '../socket/socketClient.js'

export function useSocketEvent(eventName, handler) {
  const handlerRef = useRef(handler)

  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    if (!eventName) return undefined

    let attached = null

    function listener(...args) {
      handlerRef.current?.(...args)
    }

    function attach(next) {
      if (attached === next) return
      if (attached) {
        attached.off(eventName, listener)
        attached = null
      }
      if (!next) return
      next.on(eventName, listener)
      attached = next
    }

    attach(getSocket())
    const unsubscribe = subscribeSocket(attach)

    return () => {
      unsubscribe()
      if (attached) {
        attached.off(eventName, listener)
        attached = null
      }
    }
  }, [eventName])
}
