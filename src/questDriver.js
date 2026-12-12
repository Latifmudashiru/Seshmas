// The quest scheduler's driver (no React): runs the pure decision logic in questLogic.js against the
// database. One tick = take (or keep) the lease, load the party, plan, then apply the plan with
// guarded writes. It runs on the always-open TV tab and on admin phones (see useQuestDriver.js);
// the lease on the single quest_driver row makes sure only one of them acts at a time.
//
// Every function takes the client first and NEVER throws: failures come back as `error: '<message>'`.
import { ASSIGNMENT_COLUMNS, awardQuestTeamPoints, finalizeQuest, offerQuest } from './questActions.js'
import {
  QUEST_DEFAULTS,
  describePlayers,
  isPartyBusy,
  leaseDecision,
  normalizePauses,
  normalizeSettings,
  planTick,
} from './questLogic.js'

export const QUEST_DRIVER_ID = 1

// Phones get 15 s of grace after a deadline to finish an upload; the driver must not expire sooner.
const DRIVER_CONFIG = { ...QUEST_DEFAULTS, deadlineGraceMs: 20000 }
const RECONCILE_WINDOW_MS = 10 * 60000 // completed game quests resolved this recently get their team points checked
const RECONCILE_MAX_PER_TICK = 20
const SWEEP_CONCURRENCY = 4
const MISSING_CODES = new Set(['PGRST205', 'PGRST204', 'PGRST106', '42P01', '42703'])

const msg = (e) => (e ? e.message || String(e) : null)
const iso = (ms) => new Date(ms).toISOString()
const num = (v, fallback = 0) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// ISO string / ms number -> ms, or null.
function parseMs(v) {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const t = Date.parse(v)
  return Number.isFinite(t) ? t : null
}

// True when the error means the quest tables are not there (PART 14 not run yet), not a network blip.
export function isMissingTable(error) {
  if (!error) return false
  if (MISSING_CODES.has(error.code)) return true
  return /could not find the table|schema cache|does not exist/i.test(msg(error) || '')
}

// 'tv:<random>' or 'admin:<random>'. The lease logic relies on the prefix.
export function makeDriverId(isTv) {
  const rnd = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
  return (isTv ? 'tv:' : 'admin:') + rnd
}

// Runs one query without ever throwing. `error` is the raw error object (its code is used above).
async function q(build) {
  try {
    const { data, error } = await build()
    return { data: data ?? null, error: error || null }
  } catch (e) {
    return { data: null, error: e instanceof Error ? e : { message: String(e) } }
  }
}

const readDriver = (client) => q(() => client.from('quest_driver').select('*').eq('id', QUEST_DRIVER_ID).maybeSingle())
const readSettings = (client) => q(() => client.from('quest_settings').select('*').eq('id', 1).maybeSingle())

// Everything the planner needs besides the two single rows. Any read error means "do not plan":
// planning on a missing assignment list would offer quests to everybody.
async function loadWorld(client, nowMs, { awards }) {
  const since = iso(nowMs - DRIVER_CONFIG.presentWindowMs)
  const [quests, players, presence, assignments, award] = await Promise.all([
    q(() => client.from('quests').select('*').eq('active', true).order('position', { ascending: true })),
    q(() => client.from('players').select('id,name,team_id,no_drink,created_at')),
    q(() => client.from('quest_presence').select('player_id,last_seen').gte('last_seen', since)),
    q(() => client.from('quest_assignments').select(ASSIGNMENT_COLUMNS).order('offered_at', { ascending: true })),
    awards ? q(() => client.from('award_state').select('status').eq('id', 1).maybeSingle()) : Promise.resolve({ data: null, error: null }),
  ])
  const failed = quests.error || players.error || presence.error || assignments.error
  return {
    error: failed ? msg(failed) : null,
    missing: !!failed && isMissingTable(failed),
    quests: Array.isArray(quests.data) ? quests.data : [],
    players: Array.isArray(players.data) ? players.data : [],
    presence: Array.isArray(presence.data) ? presence.data : [],
    assignments: Array.isArray(assignments.data) ? assignments.data : [],
    awardsOpen: !award.error && award.data?.status === 'open', // any error = the awards show is not open
  }
}

// Runs fn over items with at most `limit` in flight. fn must not throw.
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

// Guarded update of one assignment: only applies while the row still looks like it did when we
// loaded it, so a guest who tapped in the meantime wins.
async function guardedUpdate(client, row, patch) {
  const res = await q(() => {
    let qy = client.from('quest_assignments').update(patch).eq('id', row.id).eq('status', row.status)
    // an accepted photo quest that just got its first photo must not be expired under the guest's feet
    if (row.status === 'accepted') qy = qy.eq('photo_count', num(row.photo_count))
    return qy.select('id')
  })
  if (res.error) return { applied: false, error: msg(res.error) }
  return { applied: Array.isArray(res.data) && res.data.length > 0, error: null }
}

const emptyApplied = () => ({ expired: 0, cancelled: 0, finalized: 0, offered: 0, busy: 0, offerErrors: 0 })

// One scheduler tick.
// ctx = { me, isTv, nowMs, gameStatus, quizStatus, nextGameAtMs, rand, tickMs, memo }
// deps = { offerQuest, finalizeQuest, awardQuestTeamPoints } (the real ones by default)
// -> { available: false, error, transient }                  quest tables unreadable (transient = just a network error)
// -> { available: true, leading: false, leaseOwner }         another driver is in charge (or we lost the race)
// -> { available: true, leading: true, leaseOwner, paused, stats, applied, error }
export async function runDriverTick(client, ctx = {}, deps = {}) {
  const me = ctx.me
  try {
    const nowMs = Number.isFinite(ctx.nowMs) ? ctx.nowMs : Date.now()
    if (!me) return { available: true, leading: false, leaseOwner: null, error: 'No driver id.' }

    // 1) the two single rows
    const [dr, st] = await Promise.all([readDriver(client), readSettings(client)])
    const unreadable = dr.error || st.error
    if (unreadable) return { available: false, transient: !isMissingTable(unreadable), error: msg(unreadable) }
    if (!dr.data || !st.data) return { available: false, transient: false, error: 'The quest scheduler rows are missing.' }
    const driver = dr.data
    const settingsRow = st.data

    // 2) the lease
    const decision = leaseDecision({ driver, nowMs, me, isTv: !!ctx.isTv }, DRIVER_CONFIG)
    const owner = driver.lease_owner || null
    if (decision === 'wait') return { available: true, leading: false, leaseOwner: owner }
    const version = Number(driver.version)
    if (!Number.isFinite(version)) return { available: true, leading: false, leaseOwner: owner, error: 'The quest driver row has no version.' }
    const claim = await q(() =>
      client
        .from('quest_driver')
        .update({ lease_owner: me, lease_until: iso(nowMs + DRIVER_CONFIG.leaseMs), version: version + 1, updated_at: iso(nowMs) })
        .eq('id', QUEST_DRIVER_ID)
        .eq('version', version)
        .select(),
    )
    if (claim.error) return { available: !isMissingTable(claim.error), transient: !isMissingTable(claim.error), leading: false, leaseOwner: owner, error: msg(claim.error) }
    if (!Array.isArray(claim.data) || claim.data.length === 0) return { available: true, leading: false, leaseOwner: owner } // somebody else won

    // From here on we are the driver.
    const errors = []
    const applied = emptyApplied()
    const done = (extra) => ({
      available: true,
      leading: true,
      leaseOwner: me,
      paused: null,
      stats: null,
      applied,
      error: errors[0] || null,
      ...extra,
    })

    try {
      // 3) load the party
      const world = await loadWorld(client, nowMs, { awards: true })
      if (world.error) {
        errors.push(world.error)
        return done()
      }

      // 4) busy?
      const nextGameAtMs = parseMs(ctx.nextGameAtMs)
      const busy = isPartyBusy(
        { gameStatus: ctx.gameStatus, quizStatus: ctx.quizStatus, awardsOpen: world.awardsOpen, nextGameAtMs, nowMs },
        DRIVER_CONFIG,
      )
      const nextBusyAtMs = nextGameAtMs !== null ? nextGameAtMs - DRIVER_CONFIG.preGameQuietMs : null

      // 5) decide
      const plan = planTick(
        {
          nowMs,
          settings: settingsRow,
          pauses: driver.pauses,
          quests: world.quests,
          players: world.players,
          presence: world.presence,
          assignments: world.assignments,
          busy,
          tickMs: num(ctx.tickMs, DRIVER_CONFIG.tickMs),
          rand: typeof ctx.rand === 'function' ? ctx.rand : Math.random,
          nextBusyAtMs,
        },
        DRIVER_CONFIG,
      )

      // 6) the pause log (only the lease holder may write it)
      if (plan.pauses) {
        const res = await q(() =>
          client
            .from('quest_driver')
            .update({ pauses: plan.pauses, updated_at: iso(nowMs) })
            .eq('id', QUEST_DRIVER_ID)
            .eq('lease_owner', me)
            .select('id'),
        )
        if (res.error) errors.push(msg(res.error))
        else if (!Array.isArray(res.data) || res.data.length === 0) return { available: true, leading: false, leaseOwner: null } // the lease moved on
      }

      // 7) the sweep
      const rowById = new Map(world.assignments.map((a) => [a.id, a]))
      const nowIso = iso(nowMs)
      const guarded = (list, patchOf, key) =>
        mapLimit(list, SWEEP_CONCURRENCY, async (item) => {
          const row = rowById.get(item.id)
          if (!row) return
          let res
          try {
            res = await guardedUpdate(client, row, patchOf(item))
          } catch (e) {
            res = { applied: false, error: msg(e) }
          }
          if (res.error) errors.push(res.error)
          else if (res.applied) applied[key] += 1
        })
      await guarded(plan.expire, (e) => ({ status: 'expired', resolved_at: e.resolved_at }), 'expired')
      await guarded(plan.cancel, () => ({ status: 'cancelled', resolved_at: nowIso }), 'cancelled')
      const finalizeFn = deps.finalizeQuest || finalizeQuest
      await mapLimit(plan.finalize, SWEEP_CONCURRENCY, async (f) => {
        const row = rowById.get(f.id)
        if (!row) return
        let res
        try {
          res = await finalizeFn(client, row, { nowMs })
        } catch (e) {
          res = { error: msg(e) }
        }
        if (res?.error) errors.push(res.error)
        else if (res?.applied) applied.finalized += 1
      })

      // 8) the offers, one after another
      const offerFn = deps.offerQuest || offerQuest
      const questById = new Map(world.quests.map((x) => [x.id, x]))
      const playerById = new Map(world.players.map((p) => [p.id, p]))
      const acceptWindowS = normalizeSettings(settingsRow).accept_window_s
      for (const o of plan.offers) {
        const quest = questById.get(o.quest_id)
        const player = playerById.get(o.player_id)
        if (!quest || !player) {
          applied.offerErrors += 1
          continue
        }
        let res
        try {
          res = await offerFn(client, {
            quest,
            playerId: o.player_id,
            partnerId: o.partner_id ?? null,
            partnerNotified: !!o.partner_notified,
            teamId: player.team_id ?? null,
            seq: o.seq,
            source: 'auto',
            nowMs,
            acceptWindowS,
          })
        } catch (e) {
          res = { error: msg(e) }
        }
        if (res?.busy) applied.busy += 1 // the guest already has a quest on the go: not an error
        else if (res?.error) {
          applied.offerErrors += 1
          errors.push(res.error)
        } else applied.offered += 1
      }

      // 9) team points a phone may have failed to write: once per assignment per driver session
      const awardFn = deps.awardQuestTeamPoints || awardQuestTeamPoints
      const awarded = ctx.memo && ctx.memo.awarded instanceof Set ? ctx.memo.awarded : new Set()
      let budget = RECONCILE_MAX_PER_TICK
      for (const a of world.assignments) {
        if (budget <= 0) break
        if (a.status !== 'completed' || a.phase !== 'game' || !a.team_id || awarded.has(a.id)) continue
        if (!(num(a.team_points) > 0 || (num(a.team_points_per_photo) > 0 && num(a.photo_count) > 0))) continue
        const resolvedMs = parseMs(a.resolved_at)
        if (resolvedMs === null || nowMs - resolvedMs > RECONCILE_WINDOW_MS) continue
        budget -= 1
        let res
        try {
          res = await awardFn(client, a)
        } catch (e) {
          res = { error: msg(e) }
        }
        if (res?.error) errors.push(res.error)
        else awarded.add(a.id)
      }

      // 10) report
      return done({ paused: plan.paused, stats: plan.stats })
    } catch (e) {
      errors.push(msg(e))
      return done()
    }
  } catch (e) {
    return { available: true, transient: true, leading: false, leaseOwner: null, error: msg(e) }
  }
}

// Read-only view for the admin status table (call it every 15 s while the screen is open).
// -> { available, error, driver, settings, quests, players, presence, assignments, leaseOwner, leaseValid, paused,
//      rows: describePlayers(...), totals: { online, offered, completed, photos, photoBudget } }
export async function fetchSchedulerSnapshot(client, { nowMs = Date.now() } = {}) {
  const empty = {
    available: false,
    error: null,
    driver: null,
    settings: null,
    quests: [],
    players: [],
    presence: [],
    assignments: [],
    leaseOwner: null,
    leaseValid: false,
    paused: false,
    rows: [],
    totals: { online: 0, offered: 0, completed: 0, photos: 0, photoBudget: 0 },
  }
  try {
    const [dr, st] = await Promise.all([readDriver(client), readSettings(client)])
    const unreadable = dr.error || st.error
    if (unreadable) return { ...empty, error: msg(unreadable) }
    if (!dr.data || !st.data) return { ...empty, error: 'The quest scheduler rows are missing.' }
    const driver = dr.data
    const settings = st.data
    const until = parseMs(driver.lease_until)
    const base = {
      ...empty,
      available: true,
      driver,
      settings,
      leaseOwner: driver.lease_owner || null,
      leaseValid: !!driver.lease_owner && until !== null && until > nowMs,
      paused: normalizePauses(driver.pauses).some((p) => p[1] === null),
      totals: { ...empty.totals, photoBudget: normalizeSettings(settings).photo_budget },
    }
    const world = await loadWorld(client, nowMs, { awards: false })
    if (world.error) return { ...base, error: world.error }
    const rows = describePlayers(
      {
        nowMs,
        settings,
        pauses: driver.pauses,
        players: world.players,
        presence: world.presence,
        assignments: world.assignments,
        quests: world.quests,
      },
      DRIVER_CONFIG,
    )
    const real = world.assignments.filter((a) => a.status !== 'cancelled')
    return {
      ...base,
      quests: world.quests,
      players: world.players,
      presence: world.presence,
      assignments: world.assignments,
      rows,
      totals: {
        online: rows.filter((r) => r.online).length,
        offered: real.length,
        completed: real.filter((a) => a.status === 'completed').length,
        photos: world.assignments.reduce((sum, a) => sum + num(a.photo_count), 0),
        photoBudget: base.totals.photoBudget,
      },
    }
  } catch (e) {
    return { ...empty, error: msg(e) }
  }
}

// Best effort when a driver goes away: hand the lease back so another driver takes over at once.
export async function releaseLease(client, me) {
  if (!me) return { error: null }
  const res = await q(() =>
    client
      .from('quest_driver')
      .update({ lease_owner: null, lease_until: null, updated_at: new Date().toISOString() })
      .eq('id', QUEST_DRIVER_ID)
      .eq('lease_owner', me),
  )
  return { error: msg(res.error) }
}
