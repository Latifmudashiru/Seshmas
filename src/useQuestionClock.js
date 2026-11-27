import { useCallback, useEffect, useMemo, useState } from 'react'

// Per-question countdown, measured on THIS device.
//
// Party-grade timing: we do not sync clocks with the server. `shownAt` is the moment this tab
// first showed the question, and everything (countdown, answer time, expiry) is relative to it.
// It is kept in sessionStorage so a reload or a StrictMode double render does not restart the
// timer, and falls back to memory if storage is blocked.

const DEFAULT_LIMIT_S = 20
const memory = new Map()

const keyOf = (runId, questionId) => `seshmas_quiz_seen_${runId}_${questionId}`

// Returns the stored timestamp, writing it only if missing (idempotent).
function readShownAt(runId, questionId) {
  const key = keyOf(runId, questionId)
  try {
    const raw = sessionStorage.getItem(key)
    const n = raw === null ? NaN : Number(raw)
    if (Number.isFinite(n) && n > 0) return n
  } catch {
    // storage blocked: use memory below
  }
  if (memory.has(key)) return memory.get(key)
  const now = Date.now()
  memory.set(key, now)
  try {
    sessionStorage.setItem(key, String(now))
  } catch {
    // ignore
  }
  return now
}

export function useQuestionClock(runId, questionId, limitS, active) {
  const limitMs = (limitS || DEFAULT_LIMIT_S) * 1000
  const live = !!(active && runId && questionId)

  const shownAt = useMemo(() => (live ? readShownAt(runId, questionId) : null), [live, runId, questionId])

  const [now, setNow] = useState(() => Date.now())

  const elapsedRaw = shownAt === null ? 0 : Math.max(0, now - shownAt)
  const expired = shownAt !== null && elapsedRaw >= limitMs

  // Tick only while the question is live and not yet out of time.
  useEffect(() => {
    if (!live || expired) return undefined
    const tick = () => setNow(Date.now())
    const first = setTimeout(tick, 0) // catch up straight away after a long pause
    const id = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [live, expired, shownAt])

  // Exact elapsed time at the moment of a tap (the 250ms tick can be slightly behind).
  const getElapsedMs = useCallback(() => (shownAt === null ? 0 : Math.max(0, Date.now() - shownAt)), [shownAt])

  const elapsedMs = Math.min(elapsedRaw, limitMs)
  const remainingMs = Math.max(0, limitMs - elapsedMs)

  return {
    shownAt,
    elapsedMs,
    remainingMs,
    expired,
    fraction: limitMs > 0 ? remainingMs / limitMs : 0,
    getElapsedMs,
  }
}
