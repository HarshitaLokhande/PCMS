import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_POLL_MS = 15000
const REFRESH_SOON_MS = 300

const tabVisible = () => document.visibilityState === 'visible'

// D196: load once, every intervalMs while visible, and on focus / becoming visible again.
// Interval ticks never start a second load while one is running. An explicit refresh
// aborts the in-flight request and starts again. Cancels on unmount or when deps change.
export function useVisiblePolling(loadFn, deps = [], { enabled = true, intervalMs = DEFAULT_POLL_MS } = {}) {
  const [lastLoadedAt, setLastLoadedAt] = useState(null)
  const loadFnRef = useRef(loadFn)
  const runningRef = useRef(false)
  const controllerRef = useRef(null)
  const timerRef = useRef(null)
  const soonTimerRef = useRef(null)
  const pollMs = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : DEFAULT_POLL_MS

  useEffect(() => {
    loadFnRef.current = loadFn
  })

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const clearSoonTimer = useCallback(() => {
    if (soonTimerRef.current != null) {
      clearTimeout(soonTimerRef.current)
      soonTimerRef.current = null
    }
  }, [])

  const runLoad = useCallback(
    async ({ force = false } = {}) => {
      if (!enabled || !tabVisible()) return
      if (runningRef.current && !force) return

      if (force && controllerRef.current) {
        controllerRef.current.abort()
      }

      const controller = new AbortController()
      controllerRef.current = controller
      runningRef.current = true

      try {
        await loadFnRef.current(controller.signal)
        if (!controller.signal.aborted) setLastLoadedAt(new Date())
      } catch (error) {
        if (error?.name === 'AbortError' || controller.signal.aborted) return
        // The load function owns user-facing errors; keep polling alive.
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null
          runningRef.current = false
        }
      }
    },
    [enabled]
  )

  const refresh = useCallback(() => runLoad({ force: true }), [runLoad])

  const refreshSoon = useCallback(() => {
    clearSoonTimer()
    soonTimerRef.current = setTimeout(() => {
      soonTimerRef.current = null
      void runLoad({ force: false })
    }, REFRESH_SOON_MS)
  }, [clearSoonTimer, runLoad])

  useEffect(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    runningRef.current = false
    clearTimer()
    clearSoonTimer()

    if (!enabled) {
      setLastLoadedAt(null)
      return undefined
    }

    function startPolling() {
      clearTimer()
      if (!tabVisible()) return
      timerRef.current = setInterval(() => {
        void runLoad()
      }, pollMs)
    }

    function onVisibleOrFocus() {
      if (!tabVisible()) {
        clearTimer()
        return
      }
      void runLoad({ force: true })
      startPolling()
    }

    void runLoad({ force: true })
    startPolling()

    window.addEventListener('focus', onVisibleOrFocus)
    document.addEventListener('visibilitychange', onVisibleOrFocus)

    return () => {
      clearTimer()
      clearSoonTimer()
      controllerRef.current?.abort()
      controllerRef.current = null
      runningRef.current = false
      window.removeEventListener('focus', onVisibleOrFocus)
      document.removeEventListener('visibilitychange', onVisibleOrFocus)
    }
    // Caller passes the input list (for example the chosen drive id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, pollMs, clearTimer, clearSoonTimer, runLoad, ...deps])

  return { refresh, refreshSoon, lastLoadedAt }
}
