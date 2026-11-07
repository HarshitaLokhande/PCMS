import { useEffect, useState } from 'react'

// True once `active` has stayed true for delayMs (e.g. a request waiting on a sleeping server).
export function useSlowHint(active, delayMs = 4000) {
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!active) return undefined
    const timer = setTimeout(() => setSlow(true), delayMs)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [active, delayMs])

  return active && slow
}
