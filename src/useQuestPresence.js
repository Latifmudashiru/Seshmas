import { useEffect, useRef } from 'react'
import { supabase } from './supabase'
import { isMissingTable } from './questDriver'

const BEAT_MS = 25000
const BACKOFF_MS = 120000 // quest tables missing (PART 14 not run): leave them alone for a while

// "This phone has the app open": while `enabled` and the page is visible, writes a heartbeat to
// quest_presence right away, every 25 s, and again whenever the page becomes visible. The
// scheduler treats a guest as online for ~75 s after the last beat. `offsetMs` is useGame's
// serverOffsetMs, so last_seen is server time. Writes nothing while the page is hidden.
export function useQuestPresence({ playerId, enabled, offsetMs = 0 }) {
  const offsetRef = useRef(offsetMs)
  useEffect(() => {
    offsetRef.current = offsetMs
  })

  useEffect(() => {
    if (!enabled || !playerId) return undefined
    let stopped = false
    let busyUntil = 0 // a request that hangs must not stop the heartbeat for good
    let pausedUntil = 0

    const beat = async () => {
      if (stopped || document.hidden || Date.now() < busyUntil || Date.now() < pausedUntil) return
      busyUntil = Date.now() + 20000
      try {
        const { error } = await supabase
          .from('quest_presence')
          .upsert({ player_id: playerId, last_seen: new Date(Date.now() + (Number(offsetRef.current) || 0)).toISOString() }, { onConflict: 'player_id' })
        if (error && isMissingTable(error)) pausedUntil = Date.now() + BACKOFF_MS
      } catch {
        // offline: the next beat tries again
      }
      busyUntil = 0
    }

    const onVisible = () => {
      if (!document.hidden) beat()
    }
    document.addEventListener('visibilitychange', onVisible)
    beat()
    const id = setInterval(beat, BEAT_MS)
    return () => {
      stopped = true
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, playerId])
}
