// Quest data actions. Every function takes the client first (real supabase client or the offline
// demo client) and NEVER throws: failures come back as `error: '<message>'`.
//
// A quest offer is one quest_assignments row; the quest's wording and points are copied into it
// when it is offered. Status: offered -> accepted -> completed | skipped | expired | cancelled.
// Every status change is a guarded update (`.eq('status', ...)`), so two phones (a duo) or a phone
// and the scheduler can never both win: the loser gets `applied: false`.
//
// Time: every timestamp written here comes from a `nowMs` the caller passes in (the phone hook
// computes Date.now() + the server offset) or from the server_now() RPC. Personal quest points live
// on the assignment rows; nothing here ever writes to `scores`.
import { uuid } from './uuid.js'
import { fetchServerNow } from './gameActions.js'
import { MEDIA_BUCKET, PHOTO_LIMITS, THUMB_LIMITS, compressImage, uploadMedia } from './media.js'
import { ACTIVE_STATUSES, photoCaption, teamPointsFor } from './questCatalogue.js'

export const QUEST_SETTINGS_ID = 1

const msg = (e) => (e ? e.message || String(e) : null)

// Every quest_assignments column except created_at (explicit columns: egress matters).
export const ASSIGNMENT_COLUMNS = [
  'id',
  'quest_id',
  'quest_code',
  'phase',
  'kind',
  'title',
  'title_lemon',
  'label',
  'instructions',
  'player_id',
  'partner_id',
  'partner_notified',
  'team_id',
  'status',
  'source',
  'seq',
  'offered_at',
  'expires_at',
  'accepted_at',
  'accepted_by',
  'deadline_at',
  'resolved_at',
  'completed_by',
  'skipped_by',
  'picked_player_id',
  'points',
  'partner_points',
  'team_points',
  'team_points_per_photo',
  'max_photos',
  'time_limit_s',
  'photo_count',
].join(',')

const SETTINGS_COLUMNS =
  'id,phase,started_at,photo_budget,player_photo_cap,max_offers_per_min,accept_window_s,complete_window_s,pace,updated_at'

const QUEST_COLUMNS =
  'id,code,phase,kind,title,title_lemon,label,instructions,needs_target,duo,points,partner_points,team_points,team_points_per_photo,max_photos,time_limit_s,active,position'

const PHOTO_LIST_COLUMNS = 'id,assignment_id,url,thumb_url,caption,created_at'

const PHASES = ['off', 'free', 'game']

// A table that has not been created yet (the owner has not pasted PART 14): Postgres 42P01,
// PostgREST PGRST205 / PGRST200-ish "schema cache" errors, or a plain 404.
export function isMissingTable(error) {
  if (!error) return false
  const code = String(error.code || '')
  if (code === '42P01' || code === 'PGRST205' || code === 'PGRST204' || code === '42703') return true
  const text = String(error.message || error || '').toLowerCase()
  return (
    text.includes('schema cache') ||
    text.includes('does not exist') ||
    text.includes('could not find the table') ||
    text.includes('unknown table')
  )
}

const serverNowMs = async (client) => (await fetchServerNow(client)) ?? Date.now()
const isoAt = (ms) => new Date(ms).toISOString()
const finite = (n) => typeof n === 'number' && Number.isFinite(n)
const timeOf = (iso) => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : null
}

// Merge several row lists by id (first copy wins), newest `col` first.
function mergeById(lists, col) {
  const seen = new Map()
  for (const list of lists) for (const r of list || []) if (!seen.has(r.id)) seen.set(r.id, r)
  const out = [...seen.values()]
  out.sort((a, b) => (timeOf(b[col]) ?? 0) - (timeOf(a[col]) ?? 0))
  return out
}

// ---------- settings ----------

export async function fetchQuestSettings(client) {
  try {
    const { data, error } = await client
      .from('quest_settings')
      .select(SETTINGS_COLUMNS)
      .eq('id', QUEST_SETTINGS_ID)
      .maybeSingle()
    const missing = isMissingTable(error) || (!error && !data)
    return { settings: data ?? null, error: msg(error), missing }
  } catch (e) {
    return { settings: null, error: msg(e), missing: isMissingTable(e) }
  }
}

// phase: 'off' | 'free' | 'game'. started_at is set the first time quests go on (server time) and
// is never reset after that.
export async function setQuestPhase(client, phase) {
  try {
    if (!PHASES.includes(phase)) return { error: 'Unknown quest phase.' }
    const nowIso = isoAt(await serverNowMs(client))
    const { error } = await client
      .from('quest_settings')
      .update({ phase, updated_at: nowIso })
      .eq('id', QUEST_SETTINGS_ID)
    if (error) return { error: msg(error) }
    if (phase !== 'off') {
      const first = await client
        .from('quest_settings')
        .update({ started_at: nowIso })
        .eq('id', QUEST_SETTINGS_ID)
        .is('started_at', null)
      if (first.error) return { error: msg(first.error) }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}

const clampInt = (n, min, max) => Math.min(max, Math.max(min, Math.round(n)))

// The scheduler's limits. Values are coerced and clamped; anything else in `patch` is ignored.
const SETTING_RULES = {
  photo_budget: { label: 'Photo budget', fix: (n) => clampInt(n, 0, 100000) },
  player_photo_cap: { label: 'Photos per guest', fix: (n) => clampInt(n, 0, 1000) },
  max_offers_per_min: { label: 'Pop-ups per minute', fix: (n) => clampInt(n, 1, 30) },
  accept_window_s: { label: 'Accept window', fix: (n) => clampInt(n, 30, 3600) },
  complete_window_s: { label: 'Time to finish', fix: (n) => clampInt(n, 30, 3600) },
  pace: { label: 'Pace', fix: (n) => Math.round(Math.min(3, Math.max(0.3, n)) * 100) / 100 },
}

export async function updateQuestSettings(client, patch) {
  try {
    const row = {}
    for (const [col, rule] of Object.entries(SETTING_RULES)) {
      if (!patch || patch[col] === undefined) continue
      const n = typeof patch[col] === 'string' && !patch[col].trim() ? NaN : Number(patch[col])
      if (!Number.isFinite(n)) return { error: `${rule.label} needs a number.` }
      row[col] = rule.fix(n)
    }
    if (!Object.keys(row).length) return { error: null }
    row.updated_at = isoAt(await serverNowMs(client))
    const { error } = await client.from('quest_settings').update(row).eq('id', QUEST_SETTINGS_ID)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// ---------- catalogue ----------

export async function fetchQuests(client) {
  try {
    const { data, error } = await client
      .from('quests')
      .select(QUEST_COLUMNS)
      .order('position', { ascending: true })
    return { quests: data || [], error: msg(error) }
  } catch (e) {
    return { quests: [], error: msg(e) }
  }
}

export async function setQuestActive(client, questId, active) {
  try {
    if (!questId) return { error: 'Missing quest.' }
    const { error } = await client.from('quests').update({ active: !!active }).eq('id', questId)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// ---------- offers ----------

// Inserts one offer with the quest's wording and points copied in. A unique violation (23505: the
// guest already has a quest on the go) comes back as { error: 'busy', busy: true }.
export async function offerQuest(
  client,
  { quest, playerId, partnerId = null, partnerNotified = false, teamId = null, seq = 1, source = 'auto', nowMs, acceptWindowS = 300 },
) {
  try {
    if (!quest || !playerId) return { error: 'Missing quest or guest.', assignment: null, busy: false }
    if (!finite(nowMs)) return { error: 'Missing time.', assignment: null, busy: false }
    const windowS = finite(Number(acceptWindowS)) && Number(acceptWindowS) > 0 ? Number(acceptWindowS) : 300
    const row = {
      quest_id: quest.id ?? null,
      quest_code: quest.code ?? null,
      phase: quest.phase,
      kind: quest.kind,
      title: quest.title,
      title_lemon: quest.title_lemon ?? null,
      label: quest.label ?? '',
      instructions: quest.instructions ?? '',
      player_id: playerId,
      partner_id: partnerId || null,
      partner_notified: !!partnerNotified && !!partnerId,
      team_id: teamId || null,
      status: 'offered',
      source: source === 'manual' ? 'manual' : 'auto',
      seq: Math.max(1, Math.round(Number(seq) || 1)),
      offered_at: isoAt(nowMs),
      expires_at: isoAt(nowMs + windowS * 1000),
      points: Number(quest.points) || 0,
      partner_points: Number(quest.partner_points) || 0,
      team_points: Number(quest.team_points) || 0,
      team_points_per_photo: Number(quest.team_points_per_photo) || 0,
      max_photos: Math.max(1, Math.round(Number(quest.max_photos) || 1)),
      time_limit_s: quest.time_limit_s ?? null,
    }
    const { data, error } = await client.from('quest_assignments').insert(row).select(ASSIGNMENT_COLUMNS).single()
    if (error) {
      if (error.code === '23505') return { error: 'busy', busy: true, assignment: null }
      return { error: msg(error), assignment: null, busy: false }
    }
    return { error: null, assignment: data ?? null, busy: false }
  } catch (e) {
    return { error: msg(e), assignment: null, busy: false }
  }
}

const NOT_ACTIVE_COLUMNS = 'id,player_id,partner_id,partner_notified,status,expires_at,deadline_at'

// Rows (offered / accepted) that tie a guest up: as the owner, or as the notified duo partner.
async function activeRowsFor(client, ids) {
  const own = await client
    .from('quest_assignments')
    .select(NOT_ACTIVE_COLUMNS)
    .in('player_id', ids)
    .in('status', ACTIVE_STATUSES)
  if (own.error) return { rows: [], error: msg(own.error) }
  const asPartner = await client
    .from('quest_assignments')
    .select(NOT_ACTIVE_COLUMNS)
    .in('partner_id', ids)
    .eq('partner_notified', true)
    .in('status', ACTIVE_STATUSES)
  if (asPartner.error) return { rows: [], error: msg(asPartner.error) }
  return { rows: mergeById([own.data, asPartner.data], 'id'), error: null }
}

const isStale = (r, nowMs) => {
  if (r.status === 'offered') {
    const t = timeOf(r.expires_at)
    return t != null && t < nowMs
  }
  if (r.status === 'accepted') {
    const t = timeOf(r.deadline_at)
    return t != null && t < nowMs
  }
  return false
}

// The admin "send a quest" button. Tidies stale rows of the guests involved first, then refuses
// (with a message fit for the screen) anything that would break a rule.
export async function sendManualQuest(client, { quest, playerId, partnerId = null, players, settings } = {}) {
  try {
    if (!quest) return { error: 'Pick a quest first.', assignment: null }
    const list = Array.isArray(players) ? players : []
    const owner = list.find((p) => p.id === playerId)
    if (!owner) return { error: 'Pick a guest first.', assignment: null }

    const wantsPartner = !!quest.needs_target
    const partner = wantsPartner && partnerId ? list.find((p) => p.id === partnerId) || null : null
    if (wantsPartner && !partnerId) return { error: 'This quest needs a second guest. Pick one.', assignment: null }
    if (wantsPartner && partnerId === playerId) return { error: 'Pick a different guest as the partner.', assignment: null }
    if (wantsPartner && !partner) return { error: 'That partner is no longer here.', assignment: null }
    if (quest.phase === 'game' && !owner.team_id) {
      return { error: `${owner.name} is not on a team yet, so a game-time quest cannot go to them.`, assignment: null }
    }

    const nowMs = await serverNowMs(client)
    const duo = !!quest.duo && !!partner
    const involved = duo ? [owner.id, partner.id] : [owner.id]

    const found = await activeRowsFor(client, involved)
    if (found.error) return { error: found.error, assignment: null }
    const live = []
    for (const r of found.rows) {
      if (isStale(r, nowMs)) {
        // swept here so the unique "one active quest per guest" rule does not trip on dead rows
        const { error } = await client
          .from('quest_assignments')
          .update({ status: 'expired', resolved_at: isoAt(nowMs) })
          .eq('id', r.id)
          .in('status', ACTIVE_STATUSES)
        if (error) return { error: msg(error), assignment: null }
      } else {
        live.push(r)
      }
    }
    for (const p of duo ? [owner, partner] : [owner]) {
      if (live.some((r) => r.player_id === p.id || (r.partner_id === p.id && r.partner_notified))) {
        return { error: `${p.name} already has a quest on the go.`, assignment: null }
      }
    }

    const owned = await client.from('quest_assignments').select('id').eq('player_id', owner.id).neq('status', 'cancelled')
    if (owned.error) return { error: msg(owned.error), assignment: null }

    const acceptWindowS = finite(Number(settings?.accept_window_s)) && Number(settings?.accept_window_s) > 0 ? Number(settings.accept_window_s) : 300
    const res = await offerQuest(client, {
      quest,
      playerId: owner.id,
      partnerId: partner ? partner.id : null,
      partnerNotified: duo,
      teamId: owner.team_id || null,
      seq: (owned.data || []).length + 1,
      source: 'manual',
      nowMs,
      acceptWindowS,
    })
    if (res.busy) return { error: `${owner.name} already has a quest on the go.`, assignment: null }
    return { error: res.error, assignment: res.assignment }
  } catch (e) {
    return { error: msg(e), assignment: null }
  }
}

// ---------- team points ----------

// Game-time quests also give the guest's team points: ONE team_scores row per quest, award_key
// 'quest:<assignment id>', so calling this twice (two phones, the scheduler) writes it once.
export async function awardQuestTeamPoints(client, assignment) {
  try {
    const points = teamPointsFor(assignment)
    if (!assignment || points <= 0) return { error: null, awarded: 0 }
    const row = {
      team_id: assignment.team_id,
      points,
      note: `Quest: ${assignment.label || 'quest'}`,
      award_key: `quest:${assignment.id}`,
    }
    const { data, error } = await client
      .from('team_scores')
      .upsert(row, { onConflict: 'award_key', ignoreDuplicates: true })
      .select('id')
    if (error) return { error: msg(error), awarded: 0 }
    return { error: null, awarded: Array.isArray(data) ? data.length : 1 }
  } catch (e) {
    return { error: msg(e), awarded: 0 }
  }
}

// ---------- status changes (guarded) ----------

export async function acceptQuest(client, assignment, playerId, { nowMs, completeWindowS = 600 } = {}) {
  try {
    if (!assignment?.id || !playerId) return { error: 'Missing quest.', applied: false, assignment: null }
    if (!finite(nowMs)) return { error: 'Missing time.', applied: false, assignment: null }
    const limit = Number(assignment.time_limit_s) > 0 ? Number(assignment.time_limit_s) : Number(completeWindowS) > 0 ? Number(completeWindowS) : 600
    const { data, error } = await client
      .from('quest_assignments')
      .update({
        status: 'accepted',
        accepted_at: isoAt(nowMs),
        accepted_by: playerId,
        deadline_at: isoAt(nowMs + limit * 1000),
      })
      .eq('id', assignment.id)
      .eq('status', 'offered')
      .select(ASSIGNMENT_COLUMNS)
    if (error) return { error: msg(error), applied: false, assignment: null }
    const row = Array.isArray(data) && data.length ? data[0] : null
    return { error: null, applied: !!row, assignment: row }
  } catch (e) {
    return { error: msg(e), applied: false, assignment: null }
  }
}

export async function skipQuest(client, assignment, playerId, { nowMs } = {}) {
  try {
    if (!assignment?.id || !playerId) return { error: 'Missing quest.', applied: false }
    if (!finite(nowMs)) return { error: 'Missing time.', applied: false }
    const { data, error } = await client
      .from('quest_assignments')
      .update({ status: 'skipped', skipped_by: playerId, resolved_at: isoAt(nowMs) })
      .eq('id', assignment.id)
      .in('status', ACTIVE_STATUSES)
      .select('id')
    if (error) return { error: msg(error), applied: false }
    return { error: null, applied: Array.isArray(data) && data.length > 0 }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

export async function completeQuest(client, assignment, playerId, { nowMs, pickedPlayerId = null, allowExpired = false } = {}) {
  try {
    if (!assignment?.id || !playerId) return { error: 'Missing quest.', applied: false, assignment: null }
    if (!finite(nowMs)) return { error: 'Missing time.', applied: false, assignment: null }
    const patch = { status: 'completed', completed_by: playerId, resolved_at: isoAt(nowMs) }
    if (pickedPlayerId) patch.picked_player_id = pickedPlayerId
    const { data, error } = await client
      .from('quest_assignments')
      .update(patch)
      .eq('id', assignment.id)
      .in('status', allowExpired ? [...ACTIVE_STATUSES, 'expired'] : ACTIVE_STATUSES)
      .select(ASSIGNMENT_COLUMNS)
    if (error) return { error: msg(error), applied: false, assignment: null }
    const row = Array.isArray(data) && data.length ? data[0] : null
    if (!row) return { error: null, applied: false, assignment: null }
    const award = await awardQuestTeamPoints(client, row)
    return { error: award.error, applied: true, assignment: row }
  } catch (e) {
    return { error: msg(e), applied: false, assignment: null }
  }
}

// The scheduler: an accepted photo quest ran out of time but photos were uploaded. It counts as done.
export async function finalizeQuest(client, assignment, { nowMs } = {}) {
  try {
    if (!assignment?.id) return { error: 'Missing quest.', applied: false }
    if (!finite(nowMs)) return { error: 'Missing time.', applied: false }
    const { data, error } = await client
      .from('quest_assignments')
      .update({ status: 'completed', completed_by: assignment.accepted_by ?? null, resolved_at: isoAt(nowMs) })
      .eq('id', assignment.id)
      .eq('status', 'accepted')
      .select(ASSIGNMENT_COLUMNS)
    if (error) return { error: msg(error), applied: false }
    const row = Array.isArray(data) && data.length ? data[0] : null
    if (!row) return { error: null, applied: false }
    const award = await awardQuestTeamPoints(client, row)
    return { error: award.error, applied: true }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// ---------- photos ----------

const FULL_UPLOAD_TIMEOUT_MS = 40000
const THUMB_UPLOAD_TIMEOUT_MS = 20000
const DEADLINE_GRACE_MS = 15000

// Best-effort clean-up of uploaded objects when the row could not be written.
async function removeObjects(client, paths) {
  try {
    const list = paths.filter(Boolean)
    if (list.length) await client.storage.from(MEDIA_BUCKET).remove(list)
  } catch {
    // an orphaned file is harmless
  }
}

// Stores one photo for an accepted photo quest, keeps photo_count equal to the real number of
// stored photos, and completes the quest once max_photos is reached. Either of two duo guests can
// upload. `deps.compress` / `deps.upload` exist so tests can run without a browser.
export async function addQuestPhoto(client, { assignment, uploaderId, file, players, nowMs } = {}, deps = {}) {
  const compress = deps.compress || compressImage
  const upload = deps.upload || uploadMedia
  const fail = (error) => ({ error, photo: null, photoCount: assignment?.photo_count ?? 0, completed: false })
  try {
    if (!assignment?.id || !uploaderId) return fail('Missing quest.')
    if (!finite(nowMs)) return fail('Missing time.')
    if (assignment.player_id !== uploaderId && !(assignment.partner_id === uploaderId && assignment.partner_notified)) {
      return fail('This quest is not yours.')
    }

    // look at the row as it is now: the partner may have finished it while this phone was busy
    let current = assignment
    const fresh = await client
      .from('quest_assignments')
      .select('id,status,photo_count,max_photos,deadline_at')
      .eq('id', assignment.id)
      .maybeSingle()
    if (!fresh.error && fresh.data) current = { ...assignment, ...fresh.data }
    if (current.status !== 'accepted') return fail('This quest is no longer open.')
    if ((Number(current.photo_count) || 0) >= (Number(current.max_photos) || 1)) {
      return fail('You have already added all the photos this quest takes.')
    }
    const deadline = timeOf(current.deadline_at)
    if (deadline != null && nowMs > deadline + DEADLINE_GRACE_MS) return fail('Time is up for this quest.')

    const full = await compress(file, PHOTO_LIMITS)
    if (!full || full.error || !full.blob) return fail(full?.error || 'The photo could not be prepared for upload. Please try another one.')
    // the thumbnail is made from the finished picture (already rotated and small)
    const thumb = await compress(full.blob, THUMB_LIMITS)

    const base = `quests/${assignment.id}/${uuid()}`
    const fullPath = `${base}.jpg`
    const thumbPath = `${base}_t.jpg`
    const up = await upload(client, fullPath, full.blob, { timeoutMs: FULL_UPLOAD_TIMEOUT_MS })
    if (up.error) return fail(up.error)

    let thumbUp = null
    if (thumb && !thumb.error && thumb.blob) {
      const t = await upload(client, thumbPath, thumb.blob, { timeoutMs: THUMB_UPLOAD_TIMEOUT_MS })
      if (!t.error) thumbUp = t
    }

    const ins = await client
      .from('quest_photos')
      .insert({
        assignment_id: assignment.id,
        quest_id: assignment.quest_id ?? null,
        uploader_id: uploaderId,
        player_id: assignment.player_id,
        partner_id: assignment.partner_id ?? null,
        path: fullPath,
        url: up.url,
        thumb_path: thumbUp ? thumbPath : null,
        thumb_url: thumbUp ? thumbUp.url : null,
        caption: photoCaption(assignment, players),
        width: full.width || null,
        height: full.height || null,
      })
      .select(PHOTO_LIST_COLUMNS)
      .single()
    if (ins.error) {
      await removeObjects(client, [fullPath, thumbUp ? thumbPath : null])
      return fail(msg(ins.error))
    }
    const photo = ins.data ?? null

    // the real number of stored photos: two guests may upload at the same moment
    const counted = await client.from('quest_photos').select('id').eq('assignment_id', assignment.id)
    const photoCount = counted.error ? (Number(current.photo_count) || 0) + 1 : (counted.data || []).length
    const upd = await client.from('quest_assignments').update({ photo_count: photoCount }).eq('id', assignment.id)
    if (upd.error) return { error: msg(upd.error), photo, photoCount, completed: false }

    const max = Number(current.max_photos) || 1
    if (photoCount >= max) {
      // allowExpired: a photo that was started in time still counts if the scheduler expired the
      // row a moment earlier
      const done = await completeQuest(client, { ...assignment, photo_count: photoCount }, uploaderId, { nowMs, allowExpired: true })
      return { error: done.error, photo, photoCount, completed: done.applied }
    }
    return { error: null, photo, photoCount, completed: false }
  } catch (e) {
    return fail(msg(e))
  }
}

// ---------- reads ----------

const NEWEST_PER_QUERY = 60

// The rows where this guest is the owner or the partner (a sneaky-pic target is a partner too).
// Two queries merged by id (no .or()), newest first.
export async function fetchMyAssignments(client, playerId) {
  try {
    if (!playerId) return { assignments: [], error: null, missing: false }
    const mine = (col) =>
      client
        .from('quest_assignments')
        .select(ASSIGNMENT_COLUMNS)
        .eq(col, playerId)
        .order('offered_at', { ascending: false })
        .limit(NEWEST_PER_QUERY)
    const [owned, partnered] = await Promise.all([mine('player_id'), mine('partner_id')])
    const error = owned.error || partnered.error
    if (error) return { assignments: [], error: msg(error), missing: isMissingTable(error) }
    return { assignments: mergeById([owned.data, partnered.data], 'offered_at'), error: null, missing: false }
  } catch (e) {
    return { assignments: [], error: msg(e), missing: isMissingTable(e) }
  }
}

// Photos this guest took part in (as owner, partner or uploader), hidden ones left out.
export async function fetchMyQuestPhotos(client, playerId) {
  try {
    if (!playerId) return { photos: [], error: null }
    const mine = (col) =>
      client
        .from('quest_photos')
        .select(PHOTO_LIST_COLUMNS)
        .eq(col, playerId)
        .eq('hidden', false)
        .order('created_at', { ascending: false })
        .limit(100)
    const [a, b, c] = await Promise.all([mine('player_id'), mine('partner_id'), mine('uploader_id')])
    const error = a.error || b.error || c.error
    if (error) return { photos: [], error: msg(error) }
    return { photos: mergeById([a.data, b.data, c.data], 'created_at'), error: null }
  } catch (e) {
    return { photos: [], error: msg(e) }
  }
}

// Every offer, oldest first (admin / scheduler).
export async function fetchAllAssignments(client) {
  try {
    const { data, error } = await client
      .from('quest_assignments')
      .select(ASSIGNMENT_COLUMNS)
      .order('offered_at', { ascending: true })
    return { assignments: data || [], error: msg(error) }
  } catch (e) {
    return { assignments: [], error: msg(e) }
  }
}

// How many photos are stored (for the admin budget line). Ids only: no count/head option in the demo.
export async function fetchQuestPhotoCount(client) {
  try {
    const { data, error } = await client.from('quest_photos').select('id')
    return { count: (data || []).length, error: msg(error) }
  } catch (e) {
    return { count: 0, error: msg(e) }
  }
}
