import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import {
  castVote,
  endAwards,
  fetchAllVotes,
  fetchAwardState,
  fetchMyVotes,
  fetchQuestPointRows,
  resetAwardVotes,
  setAwardSlide,
  startAwards,
} from './awardsActions'
import { AWARD_SLIDES, clampSlide, nextSlide, normalizeStep, prevSlide, sameAwardState } from './awardsData'

const OPEN_POLL_MS = 6000 // award_state while the show is open (safety net if realtime drops)
const IDLE_POLL_MS = 20000 // also how soon a missing table is noticed once the SQL has been run
const QUEST_POLL_MS = 15000 // quest points while the Quest Master slide is on screen

const NO_VOTES = {}

// The awards show. Uses its OWN useLive channel so a missing table can never disturb the realtime
// of the rest of the app.
//
// Phones (watchVotes false): watch award_state only, plus the guest's own answers (loaded once, again
// whenever the show opens and whenever the award_state row changes, which is also how "Reset all
// votes" reaches them). They never download everybody's votes.
// TV (watchVotes true): also watches award_votes, reloads all votes on every change, and keeps the
// quest points fresh for the Quest Master slide.
// `watchVotes` must not change during the life of the component (the realtime channel is made once).
export function useAwards({ playerId = null, watchVotes = false } = {}) {
  const [state, setState] = useState(null)
  const [available, setAvailable] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [myVotes, setMyVotes] = useState(NO_VOTES)
  const [votes, setVotes] = useState([])
  const [questRows, setQuestRows] = useState([])
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState(null)

  // latest values for callbacks that useLive captured at mount
  const stateRef = useRef(null)
  const playerIdRef = useRef(playerId)
  const watchVotesRef = useRef(watchVotes)
  const statusSeenRef = useRef(null) // status at the previous state load (null before the first)
  const myVotesRef = useRef(NO_VOTES)
  const pendingRef = useRef(0) // votes in flight: a reload must not overwrite them
  // Counts every local change to the guest's answers (a vote starting, a vote finishing, a rollback,
  // a reset). A reload remembers the number it started at and is dropped if it moved: what it read
  // may predate the change.
  const epochRef = useRef(0)
  const staleReloadRef = useRef(false) // a reload was dropped: read again once the votes have settled
  const chainRef = useRef({}) // question key -> promise, so answers to one question are saved in order
  const busyRef = useRef(false)
  const stateSeq = useRef({ issued: 0, applied: 0 })
  const votesSeq = useRef({ issued: 0, applied: 0 })

  // keep the refs fresh. Declared before useLive so they are set before its first refetch.
  useEffect(() => {
    playerIdRef.current = playerId
    watchVotesRef.current = watchVotes
  }, [playerId, watchVotes])

  // ---------- fetchers ----------

  const loadMine = useCallback(async () => {
    // A read that began before the latest local vote (or while a vote is being saved) may predate it,
    // so it is dropped. If the votes are already saved, read again right away (at most 3 tries);
    // if one is still being saved, vote() reads again when the last one is done.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const id = playerIdRef.current
      if (!id) return
      const epoch = epochRef.current
      const res = await fetchMyVotes(supabase, id)
      if (res.error || playerIdRef.current !== id) return
      if (epoch === epochRef.current && pendingRef.current === 0) {
        const next = {}
        for (const v of res.data) next[v.question] = { target_id: v.target_id ?? null, value: v.value ?? null }
        myVotesRef.current = next
        setMyVotes(next)
        return
      }
      if (pendingRef.current > 0) {
        staleReloadRef.current = true
        return
      }
    }
  }, [])

  const loadAll = useCallback(async () => {
    const seq = votesSeq.current
    const mine = ++seq.issued
    const res = await fetchAllVotes(supabase)
    if (res.error || mine < seq.applied) return
    seq.applied = mine
    setVotes(res.data)
  }, [])

  const loadQuest = useCallback(async () => {
    const res = await fetchQuestPointRows(supabase)
    setQuestRows(res.data)
  }, [])

  // Any error on a load means "not available yet": the next poll / realtime event / wake-up tries
  // again, so the feature appears as soon as the tables exist.
  const refetch = useCallback(async () => {
    const seq = stateSeq.current
    const mine = ++seq.issued
    const res = await fetchAwardState(supabase)
    if (mine < seq.applied) return null // a newer response already landed
    seq.applied = mine
    if (res.error || !res.state) {
      setLoaded(true)
      // a network blip after we already had a row: keep showing it, the next poll recovers
      if (res.error && stateRef.current) return null
      setAvailable(false)
      return null
    }
    const prev = statusSeenRef.current
    const before = stateRef.current
    // the same row as last time: keep the old object, so a poll that finds nothing new re-renders nothing
    const row = sameAwardState(before, res.state) ? before : res.state
    const changed = !!before && row !== before
    const status = row.status || 'idle'
    statusSeenRef.current = status
    stateRef.current = row
    setState(row)
    setAvailable(true)
    setLoaded(true)

    const justOpened = status === 'open' && prev !== 'open'
    // Own answers: once at the start, whenever the show opens, and whenever the row changes (a slide
    // move, the end, and "Reset all votes", which touches updated_at to tell every phone)
    if (prev === null || justOpened || changed) loadMine()
    if (watchVotesRef.current) {
      if (status !== 'idle') loadAll()
      if (status !== 'idle' && (prev === null || prev === 'idle' || justOpened)) loadQuest()
    }
    return row
  }, [loadMine, loadAll, loadQuest])

  const live = useLive(watchVotes ? ['award_state', 'award_votes'] : ['award_state'], refetch)

  // a guest who signs in after the hook mounted
  useEffect(() => {
    if (playerId && stateRef.current) loadMine()
  }, [playerId, loadMine])

  const status = state?.status || 'idle'
  const slide = clampSlide(state?.slide)
  const step = normalizeStep(slide, state?.step)
  const onQuestSlide = AWARD_SLIDES[slide]?.key === 'questmaster'

  useEffect(() => {
    const id = setInterval(refetch, status === 'open' ? OPEN_POLL_MS : IDLE_POLL_MS)
    return () => clearInterval(id)
  }, [status, refetch])

  // TV: quest points change while guests finish quests, so refresh them on the Quest Master slide
  useEffect(() => {
    if (!watchVotes || status !== 'open' || !onQuestSlide) return undefined
    const first = setTimeout(loadQuest, 0)
    const id = setInterval(loadQuest, QUEST_POLL_MS)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [watchVotes, status, onQuestSlide, loadQuest])

  // ---------- admin actions ----------

  // One admin action at a time (a second tap while one is running is ignored). A lost
  // compare-and-set is retried once on the freshly loaded state.
  const run = useCallback(
    async (build) => {
      if (busyRef.current) return { error: null, applied: false, skipped: true }
      busyRef.current = true
      setBusy(true)
      setLastError(null)
      let res
      try {
        res = await build(stateRef.current)
        if (res && !res.error && !res.applied) {
          await refetch()
          res = await build(stateRef.current)
        }
      } catch (e) {
        res = { error: e?.message || String(e), applied: false }
      }
      try {
        await refetch()
      } catch {
        // the next poll will catch up
      }
      busyRef.current = false
      setBusy(false)
      if (res?.error) setLastError(res.error)
      return res
    },
    [refetch],
  )

  // ---------- votes ----------

  const setMine = useCallback((next) => {
    epochRef.current += 1
    myVotesRef.current = next
    setMyVotes(next)
  }, [])

  const vote = useCallback(
    async ({ question, targetId = null, value = null } = {}) => {
      const voterId = playerIdRef.current
      const st = stateRef.current
      if (!voterId) return { error: 'You are not signed in.' }
      if (!st || st.status !== 'open') {
        const error = 'Voting is closed.'
        setLastError(error)
        return { error }
      }
      setLastError(null)
      const before = myVotesRef.current[question]
      const mine = { target_id: targetId ?? null, value: value ?? null }
      // show the answer straight away
      setMine({ ...myVotesRef.current, [question]: mine })
      pendingRef.current += 1
      const prevCall = chainRef.current[question] || Promise.resolve()
      const call = prevCall.then(() => castVote(supabase, { voterId, question, targetId, value }))
      chainRef.current[question] = call.catch(() => null)
      let res
      try {
        res = await call
      } catch (e) {
        res = { error: e?.message || String(e) }
      }
      pendingRef.current -= 1
      epochRef.current += 1 // a reload that started while this vote was in flight may have missed it
      if (res?.error) {
        // roll back, unless a newer answer to the same question has replaced this one meanwhile
        if (myVotesRef.current[question] === mine) {
          const rolled = { ...myVotesRef.current }
          if (before === undefined) delete rolled[question]
          else rolled[question] = before
          setMine(rolled)
        }
        setLastError(res.error)
      }
      if (pendingRef.current === 0 && staleReloadRef.current) {
        staleReloadRef.current = false
        loadMine()
      }
      return res
    },
    [setMine, loadMine],
  )

  const actions = useMemo(
    () => ({
      start: () => run((st) => startAwards(supabase, st)),
      end: () => run((st) => endAwards(supabase, st)),
      // The target is worked out once from the slide the admin saw, so a retry after a lost race
      // sets that same slide instead of skipping one further.
      next: () => {
        const target = nextSlide({ slide: stateRef.current?.slide, step: stateRef.current?.step })
        if (!target) return Promise.resolve({ error: null, applied: false, noop: true })
        return run((st) => setAwardSlide(supabase, st, target.slide, target.step))
      },
      prev: () => {
        const target = prevSlide({ slide: stateRef.current?.slide, step: stateRef.current?.step })
        if (!target) return Promise.resolve({ error: null, applied: false, noop: true })
        return run((st) => setAwardSlide(supabase, st, target.slide, target.step))
      },
      goTo: (toSlide, toStep = 'bars') => run((st) => setAwardSlide(supabase, st, toSlide, toStep)),
      vote,
      resetVotes: async () => {
        if (busyRef.current) return { error: null, applied: false, skipped: true }
        busyRef.current = true
        setBusy(true)
        setLastError(null)
        const res = await resetAwardVotes(supabase)
        if (!res.error || res.deleted) {
          setMine(NO_VOTES)
          setVotes([])
        }
        try {
          await refetch()
          if (watchVotesRef.current) await loadAll()
        } catch {
          // the next poll will catch up
        }
        busyRef.current = false
        setBusy(false)
        if (res.error) setLastError(res.error)
        return res
      },
      refresh: () => refetch(),
      clearError: () => setLastError(null),
    }),
    [run, vote, setMine, refetch, loadAll],
  )

  return {
    available,
    loaded,
    state,
    status,
    isOpen: available && status === 'open',
    slide,
    step,
    myVotes,
    votes,
    questRows,
    live,
    busy,
    lastError,
    actions,
  }
}
