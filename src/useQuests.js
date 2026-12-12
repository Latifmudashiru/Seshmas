import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import {
  acceptQuest,
  addQuestPhoto,
  completeQuest,
  fetchMyAssignments,
  fetchMyQuestPhotos,
  fetchQuestSettings,
  skipQuest,
} from './questActions'
import { completedCount, isActiveStatus, questPoints, questView } from './questCatalogue'

const POLL_MS = 20000 // safety net while visible: phones lose the realtime socket when they sleep
const RETRY_MS = 30000 // while the quest tables are missing (PART 14 not run yet)
const TICK_MS = 1000
const OFFER_GRACE_MS = 2000 // an offer stays on screen this long past expires_at
const ACCEPTED_GRACE_MS = 15000 // an accepted quest stays this long past deadline_at (photos in flight)
const SNAPS_KEY = 'seshmas_snaps_seen_'
const LIVE_TABLES = ['quest_assignments', 'quest_settings']

const NO_PLAYERS = []
const EMPTY = { pid: null, settings: null, assignments: [], photos: [], available: false, loaded: false }

// "You got snapped by X" notices already shown on this phone (localStorage may be blocked).
function readSeen(pid) {
  if (!pid) return []
  try {
    const list = JSON.parse(localStorage.getItem(SNAPS_KEY + pid) || '[]')
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

function writeSeen(pid, ids) {
  try {
    localStorage.setItem(SNAPS_KEY + pid, JSON.stringify(ids.slice(-200)))
  } catch {
    // the notice just shows again next time
  }
}

// Has this offered / accepted row not run out by the server clock? (No scheduler needed.)
function isRunning(a, nowMs, clockReady) {
  if (!clockReady) return true // without a synced clock the device clock cannot be trusted either way
  if (a.status === 'offered') {
    const end = Date.parse(a.expires_at)
    return !Number.isFinite(end) || nowMs < end + OFFER_GRACE_MS
  }
  const end = a.deadline_at ? Date.parse(a.deadline_at) : NaN
  return !Number.isFinite(end) || nowMs < end + ACCEPTED_GRACE_MS
}

// The quest pop-up on a guest's phone: loads this guest's own quest rows (and nobody else's),
// works out which one is on screen, and offers the actions on it. The quest tables missing means
// `available: false` and the feature stays hidden.
//
// offsetMs / clockReady: the server clock offset from useGame (serverOffsetMs / clockReady).
export function useQuests({ playerId = null, players = NO_PLAYERS, offsetMs = 0, clockReady = true } = {}) {
  const [store, setStore] = useState(EMPTY) // everything loaded, tagged with the guest it belongs to
  const [nowMs, setNowMs] = useState(() => Date.now() + offsetMs)
  const [lastResult, setLastResult] = useState(null)
  const [seenIds, setSeenIds] = useState(() => readSeen(playerId))
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState(null)

  // latest values for callbacks that useLive and timers captured earlier
  const playerIdRef = useRef(playerId)
  const playersRef = useRef(players)
  const offsetRef = useRef(offsetMs)
  const settingsRef = useRef(null)
  const activeRef = useRef(null)
  const seenRef = useRef(seenIds)
  const seenForRef = useRef(playerId)
  const prevActiveRef = useRef(null)
  const mountedRef = useRef(true)
  const busyRef = useRef(false)
  const inflightRef = useRef(null)
  const againRef = useRef(false)
  const lastLoadRef = useRef(0)
  const loadedForRef = useRef(null)
  const photosSeq = useRef({ issued: 0, applied: 0 })

  // keep the refs fresh. Declared before useLive so they are set before its first refetch.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  useEffect(() => {
    playerIdRef.current = playerId
    playersRef.current = players
  }, [playerId, players])
  useEffect(() => {
    offsetRef.current = offsetMs
  }, [offsetMs])

  const patchStore = useCallback((id, patch) => {
    if (!mountedRef.current) return
    setStore((s) => ({ ...(s.pid === id ? s : { ...EMPTY, pid: id }), ...patch }))
  }, [])

  // ---------- loading ----------

  // One load at a time; a request that arrives meanwhile makes it go round once more, and every
  // caller gets a promise that resolves when the data is in.
  const load = useCallback(() => {
    if (inflightRef.current) {
      againRef.current = true
      return inflightRef.current
    }
    const run = async () => {
      do {
        againRef.current = false
        const id = playerIdRef.current
        if (!id) return
        loadedForRef.current = id
        lastLoadRef.current = Date.now()
        const [s, a] = await Promise.all([fetchQuestSettings(supabase), fetchMyAssignments(supabase, id)])
        if (!mountedRef.current) return
        if (playerIdRef.current !== id) {
          againRef.current = true // the guest changed meanwhile: go round again for the new one
        } else if (s.missing || a.missing) {
          patchStore(id, { settings: null, assignments: [], photos: [], available: false, loaded: true })
        } else if (s.error || a.error) {
          patchStore(id, { loaded: true }) // a network blip: keep showing what we had
        } else {
          patchStore(id, { settings: s.settings, assignments: a.assignments, available: true, loaded: true })
          setNowMs(Date.now() + offsetRef.current)
        }
      } while (againRef.current)
    }
    const p = run()
      .catch(() => {})
      .finally(() => {
        inflightRef.current = null
      })
    inflightRef.current = p
    return p
  }, [patchStore])

  // quest_photos is never subscribed to: it is read on mount, after an upload, and whenever the
  // number of completed quests changes.
  const loadPhotos = useCallback(async () => {
    const id = playerIdRef.current
    if (!id) return
    const seq = photosSeq.current
    const mine = ++seq.issued
    const res = await fetchMyQuestPhotos(supabase, id)
    if (res.error || mine < seq.applied || playerIdRef.current !== id) return
    seq.applied = mine
    patchStore(id, { photos: res.photos })
  }, [patchStore])

  const liveRefetch = useCallback(() => {
    load()
  }, [load])
  // A phone only refetches when a changed quest row involves this guest. A delete (no row), the demo
  // client (no payload) and the settings table always refetch; the 20 s poll is the safety net.
  const liveAccept = useCallback((table, payload) => {
    if (table !== 'quest_assignments') return true
    const row = payload?.new
    if (!row || typeof row !== 'object' || !('player_id' in row)) return true
    const me = playerIdRef.current
    return !!me && (row.player_id === me || row.partner_id === me)
  }, [])
  const live = useLive(LIVE_TABLES, liveRefetch, liveAccept)

  // a guest signed in (or switched) after mount
  useEffect(() => {
    if (playerId && loadedForRef.current !== playerId) load()
  }, [playerId, load])

  // every 20 s while visible (every 30 s while the tables are missing), and when the page wakes up
  const cur = store.pid === playerId ? store : EMPTY
  const on = !!playerId
  const available = on && cur.available
  useEffect(() => {
    if (!playerId) return undefined
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, available ? POLL_MS : RETRY_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadRef.current > 2000) load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [playerId, available, load])

  const { assignments, settings } = cur
  const completedTotal = useMemo(() => assignments.filter((a) => a.status === 'completed').length, [assignments])
  useEffect(() => {
    if (playerId && available) loadPhotos()
  }, [playerId, available, completedTotal, loadPhotos])

  // ---------- derived ----------

  const phase = available ? settings?.phase || 'off' : 'off'

  // The quest on screen: my oldest offered / accepted row where I am the owner or the notified
  // partner (a sneaky-pic target never sees a pop-up) that has not run out by the server clock.
  const active = useMemo(() => {
    if (!playerId) return null
    let best = null
    for (const a of assignments) {
      if (!isActiveStatus(a.status)) continue
      if (a.player_id !== playerId && !(a.partner_id === playerId && a.partner_notified)) continue
      if (!isRunning(a, nowMs, clockReady)) continue
      if (!best || String(a.offered_at) < String(best.offered_at)) best = a
    }
    return best
  }, [assignments, playerId, nowMs, clockReady])

  const view = useMemo(() => questView(active, playerId, players), [active, playerId, players])

  const secondsLeft = useMemo(() => {
    if (!active) return null
    const end = Date.parse(active.status === 'offered' ? active.expires_at : active.deadline_at)
    return Number.isFinite(end) ? Math.max(0, Math.ceil((end - nowMs) / 1000)) : null
  }, [active, nowMs])

  const points = useMemo(() => questPoints(playerId, assignments), [playerId, assignments])
  const completed = useMemo(() => completedCount(playerId, assignments), [playerId, assignments])

  // the sneaky-pic photos stay hidden from the target until the quest is completed
  const photos = useMemo(() => {
    const hide = new Set(
      assignments.filter((a) => a.partner_id === playerId && !a.partner_notified && a.status !== 'completed').map((a) => a.id),
    )
    return hide.size ? cur.photos.filter((p) => !hide.has(p.assignment_id)) : cur.photos
  }, [assignments, cur.photos, playerId])

  const snaps = useMemo(() => {
    if (!playerId) return []
    const seen = new Set(seenIds)
    return assignments
      .filter((a) => a.status === 'completed' && a.partner_id === playerId && !a.partner_notified && !seen.has(a.id))
      .map((a) => {
        const by = players.find((p) => p.id === a.player_id) || null
        return { id: a.id, by, byName: by?.name || 'someone' }
      })
  }, [assignments, playerId, players, seenIds])

  const hasActive = !!active
  useEffect(() => {
    activeRef.current = active
    settingsRef.current = settings
  }, [active, settings])

  // tick once a second, but only while a quest is on screen
  useEffect(() => {
    if (!hasActive) return undefined
    setNowMs(Date.now() + offsetRef.current)
    const id = setInterval(() => setNowMs(Date.now() + offsetRef.current), TICK_MS)
    return () => clearInterval(id)
  }, [hasActive])

  // the quest that was on screen is gone: tell the UI how it ended
  useEffect(() => {
    const prev = prevActiveRef.current
    prevActiveRef.current = active
    if (!prev || (active && active.id === prev.id)) return
    const row = assignments.find((a) => a.id === prev.id)
    if (!row) return
    let status = row.status
    let assignment = row
    if (isActiveStatus(row.status)) {
      // still open on the server, but out of time here. A photo quest with a photo in already counts as done.
      status = row.status === 'accepted' && row.kind === 'photo' && Number(row.photo_count) > 0 ? 'completed' : 'expired'
      assignment = { ...row, status }
    }
    if (status === 'cancelled') return // the party got busy: nothing to tell the guest
    setLastResult({ assignment, status, at: Date.now() })
  }, [active, assignments])

  // another guest's "snapped" notices are remembered per guest
  useEffect(() => {
    if (seenForRef.current === playerId) return
    seenForRef.current = playerId
    const ids = readSeen(playerId)
    seenRef.current = ids
    setSeenIds(ids)
  }, [playerId])

  // ---------- actions ----------

  // One action at a time; always refetch afterwards so this phone updates at once.
  const exec = useCallback(
    async (fn, { quiet = false } = {}) => {
      if (!playerIdRef.current) return { error: 'Join the party first.', applied: false }
      if (busyRef.current) return { error: null, applied: false, skipped: true }
      busyRef.current = true
      setBusy(true)
      setLastError(null)
      let res
      try {
        res = await fn()
      } catch (e) {
        res = { error: e?.message || String(e), applied: false }
      }
      await load()
      busyRef.current = false
      if (mountedRef.current) {
        setBusy(false)
        if (res?.error && !quiet) setLastError(res.error)
      }
      return res
    },
    [load],
  )

  const actions = useMemo(() => {
    const NO_QUEST = { error: 'There is no quest on right now.', applied: false }
    const nowNow = () => Date.now() + offsetRef.current // the server clock, not the phone's
    return {
      accept: () =>
        exec(() => {
          const a = activeRef.current
          if (!a) return NO_QUEST
          return acceptQuest(supabase, a, playerIdRef.current, {
            nowMs: nowNow(),
            completeWindowS: Number(settingsRef.current?.complete_window_s) || 600,
          })
        }),
      skip: () =>
        exec(() => {
          const a = activeRef.current
          if (!a) return NO_QUEST
          return skipQuest(supabase, a, playerIdRef.current, { nowMs: nowNow() })
        }),
      complete: ({ pickedPlayerId = null } = {}) =>
        exec(() => {
          const a = activeRef.current
          if (!a) return NO_QUEST
          if (a.kind === 'pick' && !pickedPlayerId) return { error: 'Pick a guest from the list first.', applied: false }
          if (a.kind === 'photo' && !(Number(a.photo_count) > 0)) return { error: 'Add a photo first.', applied: false }
          return completeQuest(supabase, a, playerIdRef.current, { nowMs: nowNow(), pickedPlayerId })
        }),
      addPhoto: (file) =>
        exec(async () => {
          const a = activeRef.current
          if (!a) return NO_QUEST
          const res = await addQuestPhoto(supabase, {
            assignment: a,
            uploaderId: playerIdRef.current,
            file,
            players: playersRef.current,
            nowMs: nowNow(),
          })
          await loadPhotos()
          return res
        }),
      refresh: async () => {
        await Promise.all([load(), loadPhotos()])
      },
    }
  }, [exec, load, loadPhotos])

  // A photo quest that ran out of time with a photo stored counts as done: finish it from this phone
  // (the scheduler does the same later; the team points are idempotent, so whoever is first wins).
  const selfDoneRef = useRef(new Set())
  const activeId = active?.id
  const wantsSelfDone =
    !!active && active.status === 'accepted' && active.kind === 'photo' && Number(active.photo_count) > 0 && secondsLeft === 0
  useEffect(() => {
    if (!wantsSelfDone || !clockReady || busy || busyRef.current) return
    if (selfDoneRef.current.has(activeId)) return
    selfDoneRef.current.add(activeId)
    exec(
      () => {
        const a = activeRef.current
        if (!a || a.id !== activeId) return { error: null, applied: false }
        return completeQuest(supabase, a, playerIdRef.current, { nowMs: Date.now() + offsetRef.current, allowExpired: true })
      },
      { quiet: true },
    )
  }, [wantsSelfDone, activeId, clockReady, busy, exec])

  const clearResult = useCallback(() => setLastResult(null), [])
  const clearError = useCallback(() => setLastError(null), [])

  const dismissSnap = useCallback((id) => {
    const pid = playerIdRef.current
    if (!pid || !id) return
    const next = [...new Set([...seenRef.current, id])]
    seenRef.current = next
    writeSeen(pid, next)
    setSeenIds(next)
  }, [])

  return {
    available,
    loaded: on ? cur.loaded : true,
    live,
    settings: available ? settings : null,
    phase,
    assignments: on ? assignments : EMPTY.assignments,
    active,
    view,
    nowMs,
    secondsLeft,
    points,
    completedCount: completed,
    photos: on ? photos : EMPTY.photos,
    lastResult: on ? lastResult : null,
    clearResult,
    snaps,
    dismissSnap,
    busy,
    lastError,
    clearError,
    actions,
  }
}
