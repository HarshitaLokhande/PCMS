import { useCallback, useEffect, useRef, useState } from 'react'

const POLL_MS = 15000

const tabVisible = () => document.visibilityState === 'visible'

// D196: load once, every 15s while visible, and on focus / becoming visible again.
// Interval ticks never start a second load while one is running. An explicit refresh
// aborts the in-flight request and starts again. Cancels on unmount or when deps change.
export function useVisiblePolling(loadFn, deps = [], { enabled = true } = {}) {
  const [lastLoadedAt, setLastLoadedAt] = useState(null)
  const loadFnRef = useRef(loadFn)
  const runningRef = useRef(false)
  const controllerRef = useRef(null)
  const timerRef = useRef(null)

  useEffect(() => {
    loadFnRef.current = loadFn
  })

  const clearTimer = useCallback(() => {
    if (timerRef.current != null) {
      clearInterval(timerRef.current)
      timerRef.current = null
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

  useEffect(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    runningRef.current = false
    clearTimer()

    if (!enabled) {
      setLastLoadedAt(null)
      return undefined
    }

    function startPolling() {
      clearTimer()
      if (!tabVisible()) return
      timerRef.current = setInterval(() => {
        void runLoad()
      }, POLL_MS)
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
      controllerRef.current?.abort()
      controllerRef.current = null
      runningRef.current = false
      window.removeEventListener('focus', onVisibleOrFocus)
      document.removeEventListener('visibilitychange', onVisibleOrFocus)
    }
    // Caller passes the input list (for example the chosen drive id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, clearTimer, runLoad, ...deps])

  return { refresh, lastLoadedAt }
}
