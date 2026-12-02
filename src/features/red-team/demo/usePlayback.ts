import { useCallback, useEffect, useRef, useState } from 'react'

const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Reveals `total` steps one at a time. It only controls WHEN steps appear: which steps exist, and every outcome,
 * come from the data. Reduced motion shows everything at once. Remount (change `key`) to replay.
 */
export function usePlayback(total: number, intervalMs = 1100) {
  const [revealed, setRevealed] = useState(() => (prefersReducedMotion() ? total : 0))
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const stop = useCallback(() => {
    if (timer.current !== null) clearInterval(timer.current)
    timer.current = null
  }, [])

  useEffect(() => {
    if (prefersReducedMotion()) return
    timer.current = setInterval(() => {
      setRevealed((n) => {
        if (n + 1 >= total) stop()
        return Math.min(n + 1, total)
      })
    }, intervalMs)
    return stop
  }, [total, intervalMs, stop])

  const skip = useCallback(() => {
    stop()
    setRevealed(total)
  }, [stop, total])

  return { revealed, done: revealed >= total, skip }
}
