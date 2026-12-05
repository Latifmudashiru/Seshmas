// Admin game rounds: data actions. Every function takes the client first (real supabase client
// or the offline demo client) and NEVER throws: failures come back as `error: '<message>'`.
//
// Round flow: idle -> countdown -> live -> results -> idle, all on the single game_state row.
// Transitions use compare-and-set on game_state.version (same pattern as quiz_state), so two
// admins pressing the same button can't both move the round: the loser gets `applied: false`.
import { uuid } from './uuid.js'
import { clampCountdown, pickRandom } from './gameLogic.js'
import { chooseDrinkers } from './teamShuffle.js'

export const GAME_STATE_ID = 1

const msg = (e) => (e ? e.message || String(e) : null)

// ---------- reads ----------

export async function fetchGameState(client) {
  try {
    const { data, error } = await client.from('game_state').select('*').eq('id', GAME_STATE_ID).maybeSingle()
    return { data: data ?? null, error: msg(error) }
  } catch (e) {
    return { data: null, error: msg(e) }
  }
}

export async function fetchGames(client) {
  try {
    const { data, error } = await client.from('games').select('*').order('position', { ascending: true })
    return { data: data || [], error: msg(error) }
  } catch (e) {
    return { data: [], error: msg(e) }
  }
}

export async function fetchRound(client, id) {
  if (!id) return { data: null, error: null }
  try {
    const { data, error } = await client.from('game_rounds').select('*').eq('id', id).maybeSingle()
    return { data: data ?? null, error: msg(error) }
  } catch (e) {
    return { data: null, error: msg(e) }
  }
}

export async function fetchRounds(client) {
  try {
    const { data, error } = await client.from('game_rounds').select('*').order('started_at', { ascending: false })
    return { data: data || [], error: msg(error) }
  } catch (e) {
    return { data: [], error: msg(e) }
  }
}

// Server clock in ms via the server_now() RPC (null when unavailable). Used to correct every
// phone's clock so the countdown lines up everywhere.
export async function fetchServerNow(client) {
  try {
    const { data, error } = await client.rpc('server_now')
    if (error || !data) return null
    const ms = Date.parse(data)
    return Number.isFinite(ms) ? ms : null
  } catch {
    return null
  }
}

// Offset (server minus this device) in ms, taking the sample with the shortest round trip.
export async function measureClockOffset(client, samples = 3) {
  let best = null
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now()
    const server = await fetchServerNow(client)
    const t1 = Date.now()
    if (server == null) continue
    const rtt = t1 - t0
    if (!best || rtt < best.rtt) best = { rtt, offset: server - (t0 + t1) / 2 }
  }
  return best ? Math.round(best.offset) : null
}

// ---------- transitions ----------

// Compare-and-set: only succeeds if nobody changed game_state since `state` was read.
async function cas(client, state, patch) {
  if (!state || typeof state.version !== 'number') return { error: 'Games are not ready yet.', applied: false }
  const { data, error } = await client
    .from('game_state')
    .update({ ...patch, version: state.version + 1, updated_at: new Date().toISOString() })
    .eq('id', GAME_STATE_ID)
    .eq('version', state.version)
    .select()
  if (error) return { error: msg(error), applied: false }
  return { error: null, applied: Array.isArray(data) && data.length > 0 }
}

// idle -> countdown. Creates the round row first, removes it again if the CAS lost the race.
export async function startCountdown(client, state, game, seconds) {
  try {
    if (!state || state.status !== 'idle') return { error: 'A round is already running.', applied: false }
    if (!game) return { error: 'Pick a game first.', applied: false }
    const nowMs = (await fetchServerNow(client)) ?? Date.now()
    const startedAt = new Date(nowMs).toISOString()
    const roundId = uuid()
    const ins = await client.from('game_rounds').insert({
      id: roundId,
      game_id: game.id,
      game_title: game.title,
      started_at: startedAt,
    })
    if (ins.error) return { error: msg(ins.error), applied: false }
    const res = await cas(client, state, {
      status: 'countdown',
      game_id: game.id,
      round_id: roundId,
      countdown_s: clampCountdown(seconds),
      started_at: startedAt,
      next_game_at: null, // the scheduled time is used up once the game actually starts
    })
    if (!res.applied) await client.from('game_rounds').delete().eq('id', roundId)
    // every game gets two new dedicated drinkers per team, picked now and rolled on the TV
    else await chooseDrinkers(client)
    return { error: res.error, applied: res.applied, roundId: res.applied ? roundId : null }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// Which screen the TV display shows when no game is running. A plain write on the single row:
// it bumps no version and needs no compare-and-set (it never moves the round).
export async function setTvView(client, view) {
  try {
    if (!['auto', 'lobby', 'teams', 'quiz'].includes(view)) return { error: 'Unknown TV view.' }
    const { error } = await client.from('game_state').update({ tv_view: view }).eq('id', GAME_STATE_ID)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// When the next game starts (ISO string) or null to clear it. A plain write like setTvView.
export async function setNextGameAt(client, iso) {
  try {
    if (iso != null && Number.isNaN(Date.parse(iso))) return { error: 'That time is not valid.' }
    const { error } = await client.from('game_state').update({ next_game_at: iso }).eq('id', GAME_STATE_ID)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// countdown -> live. Idempotent: every admin client calls this when the timer hits 0.
export async function advanceToLive(client, state) {
  try {
    if (!state || state.status !== 'countdown') return { error: null, applied: false }
    return await cas(client, state, { status: 'live' })
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// live -> results (first draw) or a re-draw while on results. Picks `pickCount` distinct random
// members of the losing team with crypto.getRandomValues and saves everything on game_rounds.
// The winner's team points are written once, on the first draw.
export async function drawRound(client, state, opts, rand) {
  try {
    if (!state || (state.status !== 'live' && state.status !== 'results') || !state.round_id) {
      return { error: 'There is no round to end.', applied: false }
    }
    const { loserTeamId, winnerTeamId = null, winnerPoints = 0, memberIds = [], pickCount } = opts || {}
    if (!loserTeamId) return { error: 'Choose the losing team.', applied: false }
    if (winnerTeamId && winnerTeamId === loserTeamId) return { error: 'Winner and loser must be different teams.', applied: false }
    const n = Math.floor(Number(pickCount))
    if (!Number.isFinite(n) || n < 1) return { error: 'Pick at least 1 player.', applied: false }
    if (!memberIds.length) return { error: 'The losing team has no players.', applied: false }
    if (n > memberIds.length) return { error: `The losing team only has ${memberIds.length} players.`, applied: false }

    const picked = pickRandom(memberIds, n, rand)
    const first = state.status === 'live'
    const patch = first
      ? {
          loser_team_id: loserTeamId,
          winner_team_id: winnerTeamId || null,
          pick_count: picked.length,
          picked_player_ids: picked,
          ended_at: new Date().toISOString(),
        }
      : { pick_count: picked.length, picked_player_ids: picked }
    const upd = await client.from('game_rounds').update(patch).eq('id', state.round_id)
    if (upd.error) return { error: msg(upd.error), applied: false }

    if (first) {
      // replace, never duplicate (a retry after a failed CAS must not award twice)
      const del = await client.from('team_scores').delete().eq('round_id', state.round_id)
      if (del.error) return { error: msg(del.error), applied: false }
      const pts = Math.round(Number(winnerPoints) || 0)
      if (winnerTeamId && pts !== 0) {
        const ts = await client
          .from('team_scores')
          .insert({ team_id: winnerTeamId, round_id: state.round_id, points: pts, note: 'Round win' })
        if (ts.error) return { error: msg(ts.error), applied: false }
      }
      const res = await cas(client, state, { status: 'results' })
      return { error: res.error, applied: res.applied, picked }
    }
    return { error: null, applied: true, picked }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// live -> results the simple way: an admin picks the winning team (or none) and the dedicated
// drinkers of every other team drink. No losing team and no random draw.
export async function endWithWinner(client, state, opts) {
  try {
    if (!state || state.status !== 'live' || !state.round_id) return { error: 'There is no game running.', applied: false }
    const { winnerTeamId = null, winnerPoints = 0, drinkerIds = [] } = opts || {}
    const picked = [...new Set(drinkerIds.filter(Boolean))]
    const upd = await client
      .from('game_rounds')
      .update({
        loser_team_id: null,
        winner_team_id: winnerTeamId || null,
        pick_count: picked.length,
        picked_player_ids: picked,
        ended_at: new Date().toISOString(),
      })
      .eq('id', state.round_id)
    if (upd.error) return { error: msg(upd.error), applied: false }
    const del = await client.from('team_scores').delete().eq('round_id', state.round_id)
    if (del.error) return { error: msg(del.error), applied: false }
    const pts = Math.round(Number(winnerPoints) || 0)
    if (winnerTeamId && pts !== 0) {
      const ts = await client
        .from('team_scores')
        .insert({ team_id: winnerTeamId, round_id: state.round_id, points: pts, note: 'Round win' })
      if (ts.error) return { error: msg(ts.error), applied: false }
    }
    const res = await cas(client, state, { status: 'results' })
    return { error: res.error, applied: res.applied, picked }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// Any state -> idle. A countdown that never ran leaves no round behind; a round that was live
// but never drawn is just closed.
export async function backToLobby(client, state) {
  try {
    if (!state || state.status === 'idle') return { error: null, applied: false }
    const roundId = state.round_id
    if (roundId && state.status === 'countdown') {
      await client.from('game_rounds').delete().eq('id', roundId)
    } else if (roundId && state.status === 'live') {
      await client.from('game_rounds').update({ ended_at: new Date().toISOString() }).eq('id', roundId)
    }
    return await cas(client, state, {
      status: 'idle',
      game_id: null,
      round_id: null,
      started_at: null,
    })
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// ---------- games catalogue ----------

const nextPosition = (games) => (games && games.length ? Math.max(...games.map((g) => g.position ?? 0)) + 1 : 0)

export function validateGame(input) {
  const title = String(input?.title ?? '').trim()
  if (!title) return 'Give the game a title.'
  if (title.length > 80) return 'The title can be at most 80 characters.'
  if (input?.kind !== 'party' && input?.kind !== 'quiz') return 'Pick a kind: party or quiz.'
  return null
}

// quiz_set (which question set a quiz game plays) is only sent for quiz games that name one, so
// plain party games keep working before supabase/schema.sql PART 12 has been run.
const cleanGame = (input) => ({
  title: String(input.title).trim(),
  description: String(input.description ?? '').trim() || null,
  kind: input.kind,
  active: input.active !== false,
  ...(input.kind === 'quiz' && input.quiz_set ? { quiz_set: input.quiz_set } : {}),
})

const dupMsg = (error) => (error?.code === '23505' ? 'A game with that title already exists.' : msg(error))

export async function addGame(client, input, games) {
  try {
    const bad = validateGame(input)
    if (bad) return { error: bad }
    const { error } = await client.from('games').insert({ ...cleanGame(input), position: nextPosition(games) })
    return { error: dupMsg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function updateGame(client, id, input) {
  try {
    const patch = {}
    if ('title' in input || 'kind' in input || 'description' in input) {
      const bad = validateGame(input)
      if (bad) return { error: bad }
      Object.assign(patch, cleanGame(input))
    }
    if ('active' in input) patch.active = !!input.active
    const { error } = await client.from('games').update(patch).eq('id', id)
    return { error: dupMsg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Swap a game with its neighbour (dir -1 = up, +1 = down) in the running order.
export async function moveGame(client, id, dir, games) {
  try {
    const list = [...(games || [])]
    const i = list.findIndex((g) => g.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return { error: null }
    ;[list[i], list[j]] = [list[j], list[i]]
    // renumber everything 0..n-1 so ties or gaps from older data never break the order
    const changed = list
      .map((g, pos) => ({ g, pos }))
      .filter(({ g, pos }) => (g.position ?? 0) !== pos)
    for (const { g, pos } of changed) {
      const { error } = await client.from('games').update({ position: pos }).eq('id', g.id)
      if (error) return { error: msg(error) }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Save a whole new running order (from drag and drop): positions become 0..n-1 in `ids` order.
export async function reorderGames(client, ids, games) {
  try {
    const byId = Object.fromEntries((games || []).map((g) => [g.id, g]))
    for (const [pos, id] of (ids || []).entries()) {
      const g = byId[id]
      if (!g || (g.position ?? 0) === pos) continue
      const { error } = await client.from('games').update({ position: pos }).eq('id', id)
      if (error) return { error: msg(error) }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}

// "Up next" is the first unplayed active game in catalogue order, so making a game next just
// moves it to the front of the list.
export async function setNextGame(client, id, games) {
  try {
    const minPos = games && games.length ? Math.min(...games.map((g) => g.position ?? 0)) : 0
    const me = (games || []).find((g) => g.id === id)
    if (me && (me.position ?? 0) === minPos && games.filter((g) => (g.position ?? 0) === minPos).length === 1) {
      return { error: null }
    }
    const { error } = await client.from('games').update({ position: minPos - 1 }).eq('id', id)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function deleteGame(client, id) {
  try {
    const { error } = await client.from('games').delete().eq('id', id)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// ---------- scores (admin only in the UI; team points are handed out by hand, individual points only by the quiz) ----------

export async function addTeamPoints(client, teamId, points, note) {
  try {
    const pts = Math.round(Number(points))
    if (!teamId) return { error: 'Choose a team.' }
    if (!Number.isFinite(pts) || pts === 0) return { error: 'Enter a number of points (not 0).' }
    const { error } = await client
      .from('team_scores')
      .insert({ team_id: teamId, points: pts, note: String(note || '').trim() || 'Admin adjustment' })
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Wipes every team score AND every individual quiz score. Round history stays.
export async function resetScores(client) {
  try {
    const a = await client.from('team_scores').delete().not('id', 'is', null)
    if (a.error) return { error: msg(a.error) }
    const b = await client.from('scores').delete().not('id', 'is', null)
    return { error: msg(b.error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function clearRounds(client) {
  try {
    const { error } = await client.from('game_rounds').delete().not('id', 'is', null)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// ---------- guests ----------

export async function setPlayerAdmin(client, playerId, isAdmin) {
  try {
    const { error } = await client.from('players').update({ is_admin: !!isAdmin }).eq('id', playerId)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function removePlayer(client, playerId) {
  try {
    const { error } = await client.from('players').delete().eq('id', playerId)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}
