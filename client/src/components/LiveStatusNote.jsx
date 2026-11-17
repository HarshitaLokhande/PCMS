import { useEffect, useState } from 'react'
import { Alert } from './ui'
import { useSocketStatus } from '../hooks/useSocketStatus.js'

const SHOW_AFTER_MS = 3000

// Amber note when live updates have been off for more than 3 seconds (D221, D227).
export default function LiveStatusNote() {
  const { connected } = useSocketStatus()
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (connected) {
      const clear = window.setTimeout(() => setShow(false), 0)
      return () => window.clearTimeout(clear)
    }
    const reset = window.setTimeout(() => setShow(false), 0)
    const timer = window.setTimeout(() => setShow(true), SHOW_AFTER_MS)
    return () => {
      window.clearTimeout(reset)
      window.clearTimeout(timer)
    }
  }, [connected])

  if (connected || !show) return null

  return (
    <Alert tone="warning" className="mb-4">
      <p className="break-words">
        Live updates are off. This page refreshes every 15 seconds.
      </p>
    </Alert>
  )
}
