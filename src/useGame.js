import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { PRE_COUNT_MS, useNextGameClock } from './useNextGameClock'
import {
  addGame,
  advanceToLive,
  backToLobby,
  clearRounds,
  deleteGame,
  setNextGame,
  drawRound,
  fetchGameState,
  fetchGames,
  fetchRound,
  setTvView,
  setNextGameAt,
  moveGame,
  reorderGames,
  measureClockOffset,
  startCountdown,
  updateGame,
} from './gameActions'
import { COUNTDOWN_DEFAULT_S, countdownRemainingMs } from './gameLogic'

const ACTIVE_POLL_MS = 4000 // game_state while a round is running (safety net if realtime drops)
const IDLE_POLL_MS = 15000
const CLOCK_RESYNC_MS = 5 * 60 * 1000
const TICK_MS = 200

// Runs ONCE in Shell. Owns game_state (the single shared row every phone watches), the games
// catalogue and the current round, plus a server-corrected clock so the countdown reads the
// same on every phone. Admin clients also advance countdown -> live when the timer hits 0
// (compare-and-set, so several admins doing it at once is fine).
// autoRun: this client also drives the automatic steps (start the scheduled game, countdown -> live).
// Admin phones and the TV do; it's compare-and-set, so several clients doing it at once is safe.
export function useGame({ isAdmin, autoRun = false }) {
  const drives = isAdmin || autoRun
  const [state, setState] = useState(null)
  const [games, setGames] = useState([])
  const [round, setRound] = useState(null)
  const [playedIds, setPlayedIds] = useState([])
  const [available, setAvailable] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [offsetMs, setOffsetMs] = useState(0)
  const [clockReady, setClockReady] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState(null)

  const stateRef = useRef(null)
  const gamesRef = useRef([])
  const roundIdRef = useRef(null)
  const busyRef = useRef(false)
  const stateSeq = useRef({ issued: 0, applied: 0 })

  // ---------- fetchers ----------

  const loadRound = useCallback(async () => {
    const id = roundIdRef.current
    if (!id) {
      setRound(null)
      return
    }
    const res = await fetchRound(supabase, id)
    if (res.error || roundIdRef.current !== id) return
    setRound(res.data)
  }, [])

  const loadState = useCallback(async () => {
    const seq = stateSeq.current
    const mine = ++seq.issued
    const res = await fetchGameState(supabase)
    if (mine < seq.applied) return null // a newer response already landed
    seq.applied = mine
    if (res.error || !res.data) {
      setLoaded(true)
      // network blip after we already had a row: keep showing it, the next poll recovers
      if (res.error && stateRef.current) return null
      // tables missing (PART 5 not run) or the row is gone: behave like a plain lobby
      setAvailable(false)
      return null
    }
    const row = res.data
    stateRef.current = row
    setState(row)
    setAvailable(true)
    setLoaded(true)
    const nextRound = row.round_id || null
    if (nextRound !== roundIdRef.current) {
      roundIdRef.current = nextRound
      if (!nextRound) setRound(null)
      else loadRound()
    }
    return row
  }, [loadRound])

  const loadGames = useCallback(async () => {
    const res = await fetchGames(supabase)
    if (res.error) return
    gamesRef.current = res.data
    setGames(res.data)
  }, [])

  // Which games already had a finished round, so guests only see what's next.
  const loadPlayed = useCallback(async () => {
    try {
      const { data, error } = await supabase.from('game_rounds').select('game_id,ended_at')
      if (error) return
      setPlayedIds([...new Set((data || []).filter((r) => r.ended_at && r.game_id).map((r) => r.game_id))])
    } catch {
      // keep the last known list
    }
  }, [])

  const syncClock = useCallback(async () => {
    const off = await measureClockOffset(supabase)
    if (off != null) setOffsetMs(off)
    setClockReady(true) // even without a server clock we carry on with the device clock
  }, [])

  useLive(['game_state'], loadState)
  useLive(['games'], loadGames)
  useLive(['game_rounds'], () => {
    loadRound()
    loadPlayed()
  })

  useEffect(() => {
    syncClock()
    const id = setInterval(syncClock, CLOCK_RESYNC_MS)
    return () => clearInterval(id)
  }, [syncClock])

  // phones drop realtime when the screen locks: catch up when they wake
  useEffect(() => {
    const refetchAll = () => {
      loadState()
      loadGames()
      loadRound()
      loadPlayed()
      syncClock()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refetchAll()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refetchAll)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', refetchAll)
    }
  }, [loadState, loadGames, loadRound, loadPlayed, syncClock])

  const status = state?.status || 'idle'

  useEffect(() => {
    const id = setInterval(loadState, status === 'idle' ? IDLE_POLL_MS : ACTIVE_POLL_MS)
    return () => clearInterval(id)
  }, [status, loadState])

  // tick only while a countdown is on screen
  useEffect(() => {
    if (status !== 'countdown') return undefined
    const tick = () => setNow(Date.now())
    tick()
    const id = setInterval(tick, TICK_MS)
    return () => clearInterval(id)
  }, [status])

  // ---------- derived ----------

  const game = useMemo(() => (state?.game_id ? games.find((g) => g.id === state.game_id) || null : null), [games, state])
  const title = game?.title || round?.game_title || null
  const kind = game?.kind || null
  // which quiz set a quiz game plays ('sesh' for older rows without one); null for party games
  const quizSet = kind === 'quiz' ? game?.quiz_set || 'sesh' : null
  const countdownS = Number(state?.countdown_s) || COUNTDOWN_DEFAULT_S
  const remainingMs = status === 'countdown' ? countdownRemainingMs(state, now + offsetMs) : 0
  const secondsLeft = Math.ceil(remainingMs / 1000)
  const expired = status === 'countdown' && clockReady && remainingMs <= 0

  // ---------- actions ----------

  // One action at a time; always refetch what it touched so the acting device updates instantly.
  const exec = useCallback(async (fn) => {
    if (busyRef.current) return { error: null, applied: false, skipped: true }
    busyRef.current = true
    setBusy(true)
    setLastError(null)
    let res
    try {
      res = await fn()
    } catch (e) {
      res = { error: e?.message || String(e) }
    }
    try {
      await loadState()
      await loadRound()
    } catch {
      // the next poll will catch up
    }
    busyRef.current = false
    setBusy(false)
    if (res?.error) setLastError(res.error)
    return res
  }, [loadState, loadRound])

  const actions = useMemo(() => {
    // catalogue edits: refetch the games list and surface any error
    const afterEdit = async (pending) => {
      setLastError(null)
      const res = await pending
      await loadGames()
      if (res?.error) setLastError(res.error)
      return res
    }
    return {
      start: (g, seconds) => exec(() => startCountdown(supabase, stateRef.current, g, seconds)),
      // not through exec(): the auto-advance must never be blocked by (or block) an admin click
      advance: async () => {
        const res = await advanceToLive(supabase, stateRef.current)
        await loadState()
        return res
      },
      draw: (opts) => exec(() => drawRound(supabase, stateRef.current, opts)),
      lobby: () => exec(() => backToLobby(supabase, stateRef.current)),
      refresh: async () => {
        await Promise.all([loadState(), loadGames(), loadRound()])
      },
      addGame: (input) => afterEdit(addGame(supabase, input, gamesRef.current)),
      updateGame: (id, input) => afterEdit(updateGame(supabase, id, input)),
      deleteGame: (id) => afterEdit(deleteGame(supabase, id)),
      moveGame: (id, dir) => afterEdit(moveGame(supabase, id, dir, gamesRef.current)),
      reorderGames: (ids) => afterEdit(reorderGames(supabase, ids, gamesRef.current)),
      setNext: (id) => afterEdit(setNextGame(supabase, id, gamesRef.current)),
      setTvView: async (view) => {
        const res = await setTvView(supabase, view)
        await loadState()
        return res
      },
      setNextAt: async (iso) => {
        const res = await setNextGameAt(supabase, iso)
        await loadState()
        return res
      },
      clearRounds: () => clearRounds(supabase),
      clearError: () => setLastError(null),
    }
  }, [exec, loadState, loadGames, loadRound])

  // Admin clients move countdown -> live once the timer has run out. Compare-and-set makes it
  // safe for several admins to do this at once; it keeps retrying until the state has moved on.
  useEffect(() => {
    if (!drives || !expired) return undefined
    actions.advance()
    const id = setInterval(() => actions.advance(), 2500)
    return () => clearInterval(id)
  }, [drives, expired, actions])

  // Games an admin has switched off (active = false) are left out everywhere: the Next game card,
  // guests, the TV and the auto-start. The admin's list order is the running order.
  const activeGames = useMemo(() => games.filter((g) => g.active !== false), [games])

  // The one game guests get to see: the first active game (catalogue order) not played yet and
  // not the one running right now. Admins still see the whole list.
  const nextGame = useMemo(() => {
    const currentId = status !== 'idle' ? state?.game_id : null
    const played = new Set(playedIds)
    return activeGames.find((g) => g.id !== currentId && !played.has(g.id)) || null
  }, [activeGames, playedIds, status, state])

  // Scheduled next game: 5 seconds before its time the round starts by itself with a countdown
  // that ends exactly on time (phones 5..1, then "Look at the TV"; TV countdown, then the game reveal).
  const scheduledAt = state?.next_game_at || null
  const autoLeft = useNextGameClock(scheduledAt, offsetMs, drives && status === 'idle' && !!nextGame)
  const autoFired = useRef(null)
  useEffect(() => {
    if (!drives || status !== 'idle' || !nextGame || autoLeft == null) return
    if (autoLeft > PRE_COUNT_MS || autoLeft < -10000) return
    if (autoFired.current === scheduledAt) return
    autoFired.current = scheduledAt
    const secs = Math.max(3, Math.ceil(autoLeft / 1000))
    startCountdown(supabase, stateRef.current, nextGame, secs).then(() => loadState())
  }, [drives, status, nextGame, autoLeft, scheduledAt, loadState])

  return {
    loaded,
    available,
    state,
    status,
    games,
    activeGames,
    nextGame,
    playedIds,
    game,
    kind,
    quizSet,
    title,
    round,
    countdownS,
    tvView: state?.tv_view || 'auto',
    nextGameAt: state?.next_game_at || null,
    remainingMs,
    secondsLeft,
    serverOffsetMs: offsetMs,
    clockReady,
    busy,
    lastError,
    actions,
  }
}
