import { useEffect, useState } from 'react'

// Last few seconds before the admin-set next-game time: phones and the TV count down,
// then show "look at the TV" / the game's name until an admin actually starts the round.
export const PRE_COUNT_MS = 5000
// A next-game time this far in the past is treated as stale (the admin forgot to clear it).
export const PRE_STALE_MS = 15 * 60 * 1000

// Ms until `nextGameAt` on the server clock (negative once passed), or null with no time set.
// Ticks fast near the moment so the 5..1 count is smooth, slowly otherwise.
export function useNextGameClock(nextGameAt, offsetMs = 0, enabled = true) {
  const at = nextGameAt ? Date.parse(nextGameAt) : null
  const [now, setNow] = useState(() => Date.now())
  const left = at != null && Number.isFinite(at) ? at - (now + offsetMs) : null
  const near = left != null && left < 15000 && left > -PRE_STALE_MS

  useEffect(() => {
    if (!enabled || at == null) return undefined
    const id = setInterval(() => setNow(Date.now()), near ? 200 : 1000)
    return () => clearInterval(id)
  }, [enabled, at, near])

  return enabled ? left : null
}

// 'count' (5..1), 'tv' (time reached, waiting for the round) or null.
export function preGamePhase(left) {
  if (left == null) return null
  if (left > PRE_COUNT_MS) return null
  if (left > 0) return 'count'
  if (left > -PRE_STALE_MS) return 'tv'
  return null
}
