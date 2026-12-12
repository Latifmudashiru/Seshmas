import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { QUEST_DEFAULTS } from './questLogic'
import { makeDriverId, releaseLease, runDriverTick } from './questDriver'

const FIRST_TICK_MS = 3000 // the first tick, shortly after mount
const WAIT_MS = 2000 // retry while the clock or the game/quiz state is not loaded yet
const SLOW_MS = 60000 // quest tables missing (PART 14 not run): one try per minute
const TICK_TIMEOUT_MS = 30000 // a request that hangs must not stop the driver for good
const STALE_REPORT_MS = 60000 // lastTickAt is refreshed at least this often, even when nothing else changed

const IDLE = Object.freeze({ leading: false, available: false, lastTickAt: null, stats: null, paused: false, leaseOwner: null })

function withTimeout(promise, ms) {
  let timer = null
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Runs the quest scheduler every 15 s on the TV (isTv) and on admin phones. `game` is useGame's
// result, `quiz` is useQuiz's. Several drivers at once is safe: a lease on the quest_driver row lets
// only one of them act. Does nothing at all (no queries, no timers) while `enabled` is false.
// -> { leading, available, lastTickAt, stats, paused, leaseOwner }
export function useQuestDriver({ enabled, isTv = false, game, quiz }) {
  const [info, setInfo] = useState(IDLE)
  const gameRef = useRef(game)
  const quizRef = useRef(quiz)
  useEffect(() => {
    gameRef.current = game
    quizRef.current = quiz
  })

  useEffect(() => {
    if (!enabled) return undefined
    const me = makeDriverId(isTv)
    const memo = { awarded: new Set() }
    let stopped = false
    let running = false
    let timer = null

    const schedule = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(tick, ms)
    }

    // Only touch state when something the host shows actually changed.
    const publish = (res) => {
      if (!res || res.transient) return // a network blip: keep what we showed
      const at = Date.now()
      const next = {
        leading: !!res.leading,
        available: res.available !== false,
        paused: !!res.paused,
        leaseOwner: res.leaseOwner ?? null,
        stats: res.stats ?? null,
      }
      setInfo((prev) => {
        const same =
          prev.leading === next.leading &&
          prev.available === next.available &&
          prev.paused === next.paused &&
          prev.leaseOwner === next.leaseOwner &&
          JSON.stringify(prev.stats) === JSON.stringify(next.stats)
        if (same && prev.lastTickAt !== null && at - prev.lastTickAt < STALE_REPORT_MS) return prev
        return { ...next, lastTickAt: at }
      })
    }

    async function tick() {
      timer = null
      if (stopped || running) return
      const g = gameRef.current
      const qz = quizRef.current
      // wait for the server clock and for the game/quiz state: planning on a guess could offer a quest in a live round
      if (!g || !g.clockReady || g.loaded === false || (qz && qz.loaded === false)) {
        schedule(WAIT_MS)
        return
      }
      // admin phones sleep in pockets: skip while hidden (the TV never skips)
      if (!isTv && typeof document !== 'undefined' && document.hidden) {
        schedule(QUEST_DEFAULTS.tickMs)
        return
      }
      running = true
      let res = null
      try {
        res = await withTimeout(
          runDriverTick(
            supabase,
            {
              me,
              isTv,
              nowMs: Date.now() + (Number(g.serverOffsetMs) || 0),
              gameStatus: g.status,
              quizStatus: qz?.status,
              nextGameAtMs: g.nextGameAt,
              rand: Math.random,
              tickMs: QUEST_DEFAULTS.tickMs,
              memo,
            },
            {},
          ),
          TICK_TIMEOUT_MS,
        )
      } catch {
        res = null
      }
      running = false
      if (stopped) return
      publish(res)
      schedule(res && res.available === false && !res.transient ? SLOW_MS : QUEST_DEFAULTS.tickMs)
    }

    // an admin phone that wakes up should not wait out the rest of its interval
    const onVisible = () => {
      if (stopped || running || document.hidden || isTv) return
      schedule(1000)
    }
    document.addEventListener('visibilitychange', onVisible)

    schedule(FIRST_TICK_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      releaseLease(supabase, me)
    }
  }, [enabled, isTv])

  return enabled ? info : IDLE
}
