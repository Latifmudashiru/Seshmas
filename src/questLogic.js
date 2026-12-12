// Pure decision logic for the adaptive quest scheduler (no React, no network, no clock, no storage).
// The driver loads the tables, calls planTick(), and applies what comes back. Time is always passed in.

const MINUTE_MS = 60000

export const QUEST_DEFAULTS = {
  tickMs: 15000, // how often the driver runs
  onlineWindowMs: 75000, // "online" = heartbeat this recent
  presentWindowMs: 2700000, // "present" = heartbeat within 45 min
  firstWindowMs: 3600000, // first quest lands within 60 min (active time) of the base time
  intervalsMin: { high: [12, 18], normal: [20, 30], low: [35, 60], cooloff: [50, 80] },
  gamePhaseScale: 0.6, // intervals shrink in the game phase
  partnerMinGapMs: 180000, // a duo partner must be at least this far past their last quest
  offerGraceMs: 3000,
  deadlineGraceMs: 5000,
  leaseMs: 40000,
  adminClaimDelayMs: 20000,
  preGameQuietMs: 120000, // quiet time before a scheduled game
  staleNextGameMs: 900000, // a next-game time this long past is ignored
  minOfferLeadMs: 120000, // no new pop-ups when a busy period (nextBusyAtMs) starts sooner than this
  maxPauses: 200,
  // How overdue a guest counts as (ms added to the "how overdue" sort key).
  overdueBonusMs: { high: 120000, new: 60000, cooloff: -120000 },
  // Kind weights by tier. 'duo' multiplies the weight of duo quests. 'new' uses the normal row.
  kindWeights: {
    high: { photo: 1.6, video: 1.2, pick: 1, done: 0.8, shot: 0.8, duo: 1.4 },
    normal: { photo: 1, video: 1, pick: 1, done: 1, shot: 1, duo: 1 },
    low: { photo: 0.4, video: 0.7, pick: 1, done: 1.3, shot: 1.3, duo: 0.5 },
  },
  cooloffKinds: ['shot', 'done'],
  // Photo budget: [fill below this, weight]; then photoFillLast.
  photoFill: [[0.5, 1], [0.75, 0.6], [0.9, 0.3]],
  photoFillLast: 0.12,
  guestCapOverWeight: 0.15,
  guestCapNearFrac: 0.75,
  guestCapNearWeight: 0.5,
  noveltyWeights: [1, 0.25, 0.08], // by number of earlier offers of the same quest
  // Duo partner score.
  pairNever: 3,
  pairRepeat: -1.5, // per previous pairing
  pairOtherTeam: 2,
  pairNoTeam: 1,
  pairTier: { high: 2, normal: 1, new: 1, low: -1 },
  pairJitter: 1,
  // Sneaky-pic target score.
  targetNever: 3,
  targetOtherTeam: 1,
  targetJitter: 1,
}

const ACTIVE = new Set(['offered', 'accepted'])
const RESOLVED = new Set(['completed', 'skipped', 'expired'])

// ---------- small helpers ----------

const asArray = (v) => (Array.isArray(v) ? v : [])

const num = (v, fallback) => {
  if (v === null || v === undefined || v === '') return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

// ISO string / Date / ms number -> ms, or null when missing or invalid.
const parseTime = (v) => {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null
  const t = Date.parse(v)
  return Number.isFinite(t) ? t : null
}

const iso = (ms) => new Date(ms).toISOString()

const cfgOf = (config) => (config && config !== QUEST_DEFAULTS ? { ...QUEST_DEFAULTS, ...config } : QUEST_DEFAULTS)

// Deterministic string -> [0, 1). FNV-1a plus a final mix so similar ids spread out. Same on every driver.
export function hash01(str) {
  const s = String(str ?? '')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

// quest_settings row -> clean numbers. Missing or unknown phase means 'off'.
export function normalizeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  return {
    phase: s.phase === 'free' || s.phase === 'game' ? s.phase : 'off',
    started_at: parseTime(s.started_at),
    photo_budget: Math.max(0, num(s.photo_budget, 300)),
    player_photo_cap: Math.max(0, num(s.player_photo_cap, 8)),
    max_offers_per_min: Math.max(0, num(s.max_offers_per_min, 4)),
    accept_window_s: Math.max(1, num(s.accept_window_s, 300)),
    complete_window_s: Math.max(1, num(s.complete_window_s, 600)),
    pace: Math.max(0.1, num(s.pace, 1)),
  }
}

// ---------- pauses (active time) ----------

// Any shape of the stored pause log -> [[startMs, endMs | null], ...] sorted by start. Bad entries dropped.
export function normalizePauses(pauses) {
  let list = pauses
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list)
    } catch {
      return []
    }
  }
  const out = []
  for (const p of asArray(list)) {
    if (!Array.isArray(p)) continue
    const start = parseTime(p[0])
    if (start === null) continue
    const end = parseTime(p[1])
    out.push([start, end === null ? null : Math.max(end, start)])
  }
  return out.sort((a, b) => a[0] - b[0])
}

// Milliseconds inside [fromMs, toMs] covered by pauses. Overlapping pauses count once; an open one runs to toMs.
export function pausedMsBetween(pauses, fromMs, toMs) {
  if (!(toMs > fromMs)) return 0
  let total = 0
  let cursor = fromMs
  for (const [start, end] of normalizePauses(pauses)) {
    const a = Math.max(start, cursor)
    const b = Math.min(end === null ? toMs : end, toMs)
    if (b > a) {
      total += b - a
      cursor = b
    }
  }
  return total
}

// Active time since fromMs: wall-clock time minus the paused part.
export function activeElapsedMs(pauses, fromMs, nowMs) {
  if (!Number.isFinite(fromMs) || !Number.isFinite(nowMs)) return 0
  return Math.max(0, nowMs - fromMs - pausedMsBetween(pauses, fromMs, nowMs))
}

// New pause log to store (ISO strings), or null when nothing changes.
export function nextPauses(pauses, paused, nowMs, config) {
  const cfg = cfgOf(config)
  if (!Number.isFinite(nowMs)) return null
  const list = normalizePauses(pauses)
  const hasOpen = list.some((p) => p[1] === null)
  if (paused && !hasOpen) {
    list.push([nowMs, null])
  } else if (!paused && hasOpen) {
    for (const p of list) if (p[1] === null) p[1] = Math.max(nowMs, p[0])
  } else {
    return null
  }
  list.sort((a, b) => a[0] - b[0])
  return list.slice(-Math.max(1, cfg.maxPauses)).map(([s, e]) => [iso(s), e === null ? null : iso(e)])
}

// ---------- busy detection and lease ----------

// True while quests must stay quiet: a game round, the quiz, the awards show, or just around a scheduled game.
export function isPartyBusy({ gameStatus, quizStatus, awardsOpen, nextGameAtMs, nowMs } = {}, config) {
  const cfg = cfgOf(config)
  if (gameStatus && gameStatus !== 'idle') return true
  if (quizStatus === 'question' || quizStatus === 'reveal') return true
  if (awardsOpen) return true
  const next = parseTime(nextGameAtMs)
  if (next !== null && Number.isFinite(nowMs)) {
    if (nowMs >= next - cfg.preGameQuietMs && nowMs <= next + cfg.staleNextGameMs) return true
  }
  return false
}

// Who drives this tick? 'renew' (mine), 'claim' (take it), or 'wait'. Owner ids look like 'tv:<x>' or 'admin:<x>'.
export function leaseDecision({ driver, nowMs, me, isTv } = {}, config) {
  const cfg = cfgOf(config)
  const owner = driver?.lease_owner || null
  const until = parseTime(driver?.lease_until)
  if (owner && owner === me) return 'renew'
  const valid = owner !== null && until !== null && until > nowMs
  if (!valid) {
    if (isTv) return 'claim'
    if (owner === null && until === null) return 'claim' // never had an owner
    if (until === null || nowMs - until > cfg.adminClaimDelayMs) return 'claim'
    return 'wait'
  }
  if (isTv && !String(owner).startsWith('tv:')) return 'claim' // the TV takes over from an admin phone any time
  return 'wait'
}

// ---------- engagement ----------

const emptyStats = () => ({
  pings: [],
  owned: 0,
  completed: 0,
  score: 0,
  streak: 0,
  tier: 'new',
  lastPing: null,
  timerStartMs: null,
  active: null,
  photos: 0,
  questCounts: new Map(),
  lastQuestId: null,
  paired: new Map(),
})

// Everything the scheduler needs to know about one guest, from the rows that involve them.
function statsFor(playerId, rows) {
  const st = emptyStats()
  const pings = []
  for (const r of rows) {
    const isOwner = r.player_id === playerId
    const isPartner = r.partner_id === playerId
    if (!isOwner && !isPartner) continue
    if (isOwner) st.photos += num(r.photo_count, 0)
    if (r.status === 'cancelled') continue // a withdrawn quest never happened
    if (isOwner) st.owned += 1
    if (r.partner_id != null && r.player_id != null) {
      const other = isOwner ? r.partner_id : r.player_id
      st.paired.set(other, (st.paired.get(other) || 0) + 1)
    }
    if (isOwner || r.partner_notified) pings.push(r)
  }
  const key = (r) => parseTime(r.offered_at) ?? 0
  pings.sort((a, b) => key(a) - key(b) || num(a.seq, 0) - num(b.seq, 0) || String(a.id).localeCompare(String(b.id)))
  st.pings = pings

  let score = 0
  let streak = 0
  const clamp = (v) => Math.min(2, Math.max(-2, v))
  const resolved = pings.filter((p) => RESOLVED.has(p.status))
  for (const p of resolved.slice(1)) { // the first quest's outcome does not count
    const owner = p.player_id === playerId
    if (p.status === 'completed') {
      score += 1
      streak = 0
    } else if (p.status === 'skipped') {
      const by = p.skipped_by ?? (owner ? playerId : null)
      if (by === playerId) {
        score -= 0.5
        streak = 0
      }
    } else if (p.accepted_at) {
      const by = p.accepted_by ?? (owner ? playerId : null)
      if (by === playerId) {
        score -= 0.5
        streak = 0
      }
    } else {
      score -= owner ? 1 : 0.5
      streak += 1
    }
    score = clamp(score)
  }
  st.score = score
  st.streak = streak
  st.completed = pings.filter((p) => p.status === 'completed').length
  for (const p of pings) st.questCounts.set(p.quest_id, (st.questCounts.get(p.quest_id) || 0) + 1)
  st.lastPing = pings.length ? pings[pings.length - 1] : null
  st.lastQuestId = st.lastPing ? st.lastPing.quest_id : null
  st.active = [...pings].reverse().find((p) => ACTIVE.has(p.status)) || null
  if (st.lastPing) {
    const l = st.lastPing
    st.timerStartMs = parseTime(l.resolved_at) ?? parseTime(l.expires_at) ?? parseTime(l.offered_at)
  }
  st.tier = !pings.length ? 'new' : streak >= 2 ? 'cooloff' : score >= 1 ? 'high' : score <= -1 ? 'low' : 'normal'
  return st
}

export function playerStats(playerId, assignments) {
  const rows = asArray(assignments).filter((r) => r && (r.player_id === playerId || r.partner_id === playerId))
  return statsFor(playerId, rows)
}

// ---------- when is a guest due? ----------

export function dueInfo(player, stats, settings, pauses, nowMs, config) {
  const cfg = cfgOf(config)
  const s = normalizeSettings(settings)
  const st = stats || emptyStats()
  const pz = normalizePauses(pauses)
  const id = player?.id
  if (!st.pings.length) {
    const created = parseTime(player?.created_at)
    const base = Math.max(created ?? -Infinity, s.started_at ?? -Infinity)
    const baseMs = Number.isFinite(base) ? base : nowMs
    const requiredMs = hash01('first:' + id) * cfg.firstWindowMs
    const elapsedMs = activeElapsedMs(pz, baseMs, nowMs)
    const bonus = cfg.overdueBonusMs.new || 0
    return { due: elapsedMs >= requiredMs, first: true, requiredMs, elapsedMs, overdueMs: elapsedMs - requiredMs + bonus }
  }
  const range = cfg.intervalsMin[st.tier] || cfg.intervalsMin.normal
  const pos = hash01(id + ':' + st.pings.length)
  const scale = s.pace * (s.phase === 'game' ? cfg.gamePhaseScale : 1)
  const requiredMs = (range[0] + pos * (range[1] - range[0])) * MINUTE_MS * scale
  const elapsedMs = st.timerStartMs === null ? 0 : activeElapsedMs(pz, st.timerStartMs, nowMs)
  const bonus = cfg.overdueBonusMs[st.tier] || 0
  return { due: elapsedMs >= requiredMs, first: false, requiredMs, elapsedMs, overdueMs: elapsedMs - requiredMs + bonus }
}

// ---------- sweep ----------

// What to tidy up: offers nobody answered, accepted quests past their deadline, and withdrawals.
export function planSweep({ assignments, nowMs, busy, phase } = {}, config) {
  const cfg = cfgOf(config)
  const out = { expire: [], cancel: [], finalize: [] }
  const off = phase !== 'free' && phase !== 'game'
  for (const a of asArray(assignments)) {
    if (!a) continue
    if (a.status === 'offered') {
      if (busy || (off && a.source !== 'manual')) {
        out.cancel.push({ id: a.id })
        continue
      }
      const exp = parseTime(a.expires_at)
      if (exp !== null && nowMs >= exp + cfg.offerGraceMs) out.expire.push({ id: a.id, resolved_at: iso(exp) })
    } else if (a.status === 'accepted') {
      const dl = parseTime(a.deadline_at)
      if (dl === null || nowMs < dl + cfg.deadlineGraceMs) continue
      if (a.kind === 'photo' && num(a.photo_count, 0) > 0) out.finalize.push({ id: a.id })
      else if (busy || off) out.cancel.push({ id: a.id })
      else out.expire.push({ id: a.id, resolved_at: iso(dl) })
    }
  }
  return out
}

// The assignments as they will look once this tick's sweep has been applied.
function applySweep(assignments, sweep, nowMs) {
  const expire = new Map(sweep.expire.map((e) => [e.id, e.resolved_at]))
  const cancel = new Set(sweep.cancel.map((c) => c.id))
  const finalize = new Set(sweep.finalize.map((f) => f.id))
  return asArray(assignments).map((a) => {
    if (!a) return a
    if (expire.has(a.id)) return { ...a, status: 'expired', resolved_at: expire.get(a.id) }
    if (cancel.has(a.id)) return { ...a, status: 'cancelled' }
    if (finalize.has(a.id)) return { ...a, status: 'completed', resolved_at: iso(nowMs), completed_by: a.completed_by ?? a.accepted_by ?? a.player_id }
    return a
  })
}

// ---------- the shared view of the party ----------

function prepare(input, cfg) {
  const now = num(input.nowMs, 0)
  const settings = normalizeSettings(input.settings)
  const pauses = normalizePauses(input.pauses)
  const roster = asArray(input.players).filter((p) => p && p.id != null)
  const rows = asArray(input.assignments).filter((r) => r && typeof r === 'object')

  const lastSeen = new Map()
  for (const p of asArray(input.presence)) {
    const t = p ? parseTime(p.last_seen) : null
    if (t !== null && (!lastSeen.has(p.player_id) || t > lastSeen.get(p.player_id))) lastSeen.set(p.player_id, t)
  }

  const involved = new Map()
  const add = (id, r) => {
    if (id == null) return
    if (!involved.has(id)) involved.set(id, [])
    involved.get(id).push(r)
  }
  let stored = 0
  let inFlight = 0
  let pingsLastMinute = 0
  for (const r of rows) {
    add(r.player_id, r)
    if (r.partner_id != null && r.partner_id !== r.player_id) add(r.partner_id, r)
    stored += num(r.photo_count, 0)
    // photos an active photo quest may still add: keeps the stored total under the budget
    if (ACTIVE.has(r.status) && r.kind === 'photo') inFlight += Math.max(0, num(r.max_photos, 1) - num(r.photo_count, 0))
    const offeredAt = parseTime(r.offered_at)
    if (offeredAt !== null && offeredAt > now - MINUTE_MS) pingsLastMinute += 1 + (r.partner_id != null && r.partner_notified ? 1 : 0)
  }

  const stats = new Map()
  const due = new Map()
  const online = new Set()
  const present = new Set()
  for (const p of roster) {
    const st = statsFor(p.id, involved.get(p.id) || [])
    stats.set(p.id, st)
    due.set(p.id, dueInfo(p, st, settings, pauses, now, cfg))
    const seen = lastSeen.get(p.id)
    if (seen !== undefined && now - seen <= cfg.onlineWindowMs) online.add(p.id)
    if (seen !== undefined && now - seen <= cfg.presentWindowMs) present.add(p.id)
  }

  const quests = asArray(input.quests).filter((q) => q && q.active !== false && q.phase === settings.phase)
  return {
    cfg, now, settings, pauses, roster, stats, due, online, present, quests,
    tickMs: num(input.tickMs, cfg.tickMs), stored, inFlight, pingsLastMinute,
    nextBusyAtMs: parseTime(input.nextBusyAtMs),
  }
}

// Guests who could get a quest right now (before the smoothing limit), most overdue first.
function candidatesOf(ctx) {
  if (ctx.settings.phase === 'off') return { due: [], eligible: [] }
  const dueList = ctx.roster.filter((p) => ctx.online.has(p.id) && !ctx.stats.get(p.id).active && ctx.due.get(p.id).due)
  const eligible = dueList
    .filter((p) => ctx.settings.phase !== 'game' || p.team_id != null)
    .sort((a, b) => ctx.due.get(b.id).overdueMs - ctx.due.get(a.id).overdueMs || String(a.id).localeCompare(String(b.id)))
  return { due: dueList, eligible }
}

const maxPhotosOf = (q) => Math.max(1, Math.floor(num(q.max_photos, 1)))

// Weight of a quest for a guest, ignoring partner/target availability.
function questWeight(q, st, ctx, tableTier, plannedPhotos) {
  const cfg = ctx.cfg
  const settings = ctx.settings
  let w
  if (tableTier === 'cooloff-easy') {
    w = !q.duo && cfg.cooloffKinds.includes(q.kind) ? 1 : 0
  } else {
    if (tableTier === 'low-noduo' && q.duo) return 0
    const table = cfg.kindWeights[tableTier === 'low-noduo' ? 'low' : tableTier] || cfg.kindWeights.normal
    w = table[q.kind] ?? 1
    if (q.duo) w *= table.duo ?? 1
  }
  if (w === 0) return 0
  if (q.kind === 'photo') {
    const budget = settings.photo_budget
    if (budget <= 0) return 0
    const remaining = budget - ctx.stored - ctx.inFlight - plannedPhotos
    if (remaining < maxPhotosOf(q)) return 0
    const fill = ctx.stored / budget
    const step = cfg.photoFill.find(([limit]) => fill < limit)
    w *= step ? step[1] : cfg.photoFillLast
    const cap = settings.player_photo_cap
    if (st.photos >= cap) w *= cfg.guestCapOverWeight
    else if (st.photos >= cap * cfg.guestCapNearFrac) w *= cfg.guestCapNearWeight
  }
  const seen = st.questCounts.get(q.id) || 0
  w *= cfg.noveltyWeights[Math.min(seen, cfg.noveltyWeights.length - 1)]
  return w
}

// Weighted pick over [item, weight] pairs; null when nothing has weight.
function weightedPick(items, rand) {
  const total = items.reduce((sum, [, w]) => sum + w, 0)
  if (!(total > 0)) return null
  let r = Math.min(0.999999999, Math.max(0, rand())) * total
  for (const [item, w] of items) {
    if (w <= 0) continue
    if (r < w) return item
    r -= w
  }
  return items.filter(([, w]) => w > 0).pop()[0]
}

function selectOffers(ctx, candidates, rand) {
  const { cfg, now, settings, roster, stats } = ctx
  const max = settings.max_offers_per_min
  const perTick = Math.max(1, Math.round((max * ctx.tickMs) / MINUTE_MS))
  let allowance = Math.min(perTick, max - ctx.pingsLastMinute)
  const offers = []
  if (allowance <= 0 || !ctx.quests.length) return offers
  // a pop-up that a game would cancel within moments is not worth showing
  if (ctx.nextBusyAtMs !== null && ctx.nextBusyAtMs >= now && ctx.nextBusyAtMs - now < cfg.minOfferLeadMs) return offers
  const taken = new Set() // owners and partners already planned this tick
  let plannedPhotos = 0

  const partnerPool = (g) =>
    roster.filter((c) => {
      if (c.id === g.id || taken.has(c.id) || !ctx.online.has(c.id)) return false
      const cs = stats.get(c.id)
      if (cs.active || cs.tier === 'cooloff') return false
      return cs.timerStartMs === null || activeElapsedMs(ctx.pauses, cs.timerStartMs, now) >= cfg.partnerMinGapMs
    })

  for (const g of candidates.eligible) {
    if (allowance <= 0) break
    if (taken.has(g.id)) continue
    const st = stats.get(g.id)

    // which kind table applies
    let tableTier = st.tier === 'new' ? 'normal' : st.tier
    if (st.tier === 'cooloff') {
      const easy = ctx.quests.some((q) => !q.duo && cfg.cooloffKinds.includes(q.kind))
      tableTier = easy ? 'cooloff-easy' : 'low-noduo'
    }

    const pool = partnerPool(g)
    const othersExist = roster.some((p) => p.id !== g.id)
    const weigh = (q) => {
      let w = questWeight(q, st, ctx, tableTier, plannedPhotos)
      if (w > 0 && q.duo && !pool.length) w = 0
      if (w > 0 && q.needs_target && !q.duo && !othersExist) w = 0
      return w
    }
    const weights = ctx.quests.map((q) => [q, weigh(q)])
    // never the same quest twice in a row, unless that leaves nothing
    const noRepeat = weights.map(([q, w]) => [q, q.id === st.lastQuestId ? 0 : w])
    const quest = weightedPick(noRepeat, rand) || weightedPick(weights, rand)
    if (!quest) continue

    let partner = null
    let notified = false
    if (quest.duo) {
      partner = bestBy(pool, (c) => pairScore(g, c, st, stats.get(c.id), cfg, rand))
      notified = true
    } else if (quest.needs_target) {
      const others = roster.filter((p) => p.id !== g.id)
      const near = others.filter((p) => ctx.present.has(p.id))
      partner = bestBy(near.length ? near : others, (c) => targetScore(g, c, st, cfg, rand))
    }
    if (quest.duo && !partner) continue

    const cost = quest.duo ? 2 : 1 // a duo uses 2, and is still allowed with only 1 left
    allowance -= cost
    taken.add(g.id)
    if (quest.duo) taken.add(partner.id)
    if (quest.kind === 'photo') plannedPhotos += maxPhotosOf(quest)
    offers.push({
      player_id: g.id,
      quest_id: quest.id,
      partner_id: partner ? partner.id : null,
      partner_notified: notified,
      seq: st.owned + 1,
    })
  }
  return offers
}

// Highest score wins; ties go to the lowest id so the result is stable.
function bestBy(list, score) {
  let best = null
  let bestScore = -Infinity
  for (const c of list) {
    const s = score(c)
    if (s > bestScore || (s === bestScore && best && String(c.id) < String(best.id))) {
      best = c
      bestScore = s
    }
  }
  return best
}

function pairScore(g, c, gst, cst, cfg, rand) {
  const n = gst.paired.get(c.id) || 0
  let s = n === 0 ? cfg.pairNever : cfg.pairRepeat * n
  if (g.team_id != null && c.team_id != null) {
    if (g.team_id !== c.team_id) s += cfg.pairOtherTeam
  } else {
    s += cfg.pairNoTeam
  }
  return s + (cfg.pairTier[cst.tier] || 0) + rand() * cfg.pairJitter
}

function targetScore(g, c, gst, cfg, rand) {
  let s = (gst.paired.get(c.id) || 0) === 0 ? cfg.targetNever : 0
  if (g.team_id != null && c.team_id != null && g.team_id !== c.team_id) s += cfg.targetOtherTeam
  return s + rand() * cfg.targetJitter
}

// Who gets which quest this tick. Assumes the party is not paused.
export function planOffers(input, config) {
  const cfg = cfgOf(config)
  const inp = input || {}
  const ctx = prepare(inp, cfg)
  return selectOffers(ctx, candidatesOf(ctx), inp.rand || Math.random)
}

// One full driver tick: pause log, sweep and new offers (offers already see the sweep).
export function planTick(input, config) {
  const cfg = cfgOf(config)
  const inp = input || {}
  const now = num(inp.nowMs, 0)
  const settings = normalizeSettings(inp.settings)
  const busy = !!inp.busy
  const paused = settings.phase === 'off' || busy
  const pauses = nextPauses(inp.pauses, paused, now, cfg)
  const sweep = planSweep({ assignments: inp.assignments, nowMs: now, busy, phase: settings.phase }, cfg)
  const swept = applySweep(inp.assignments, sweep, now)
  const ctx = prepare({ ...inp, nowMs: now, pauses: pauses || inp.pauses, assignments: swept }, cfg)
  const candidates = candidatesOf(ctx)
  const offers = paused ? [] : selectOffers(ctx, candidates, inp.rand || Math.random)
  const tiers = { new: 0, high: 0, normal: 0, low: 0, cooloff: 0 }
  for (const st of ctx.stats.values()) tiers[st.tier] += 1
  return {
    paused,
    pauses,
    expire: sweep.expire,
    cancel: sweep.cancel,
    finalize: sweep.finalize,
    offers,
    stats: {
      online: ctx.online.size,
      due: candidates.due.length,
      eligible: paused ? 0 : candidates.eligible.length,
      offered: offers.length,
      pingsLastMinute: ctx.pingsLastMinute,
      photoCount: ctx.stored,
      photoBudgetLeft: Math.max(0, ctx.settings.photo_budget - ctx.stored),
      tiers,
    },
  }
}

// One row per guest for the admin status table.
export function describePlayers(input, config) {
  const cfg = cfgOf(config)
  const ctx = prepare(input || {}, cfg)
  return ctx.roster.map((p) => {
    const st = ctx.stats.get(p.id)
    const info = ctx.due.get(p.id)
    const applicable = ctx.settings.phase !== 'off' && !st.active && (ctx.settings.phase !== 'game' || p.team_id != null)
    return {
      id: p.id,
      name: p.name,
      online: ctx.online.has(p.id),
      present: ctx.present.has(p.id),
      tier: st.tier,
      score: st.score,
      streak: st.streak,
      offered: st.pings.length,
      completed: st.completed,
      photos: st.photos,
      active: !!st.active,
      first: info.first,
      dueInMs: applicable ? (info.due ? 0 : Math.max(0, Math.round(info.requiredMs - info.elapsedMs))) : null,
    }
  })
}
