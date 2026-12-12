// Awards show: data actions. Every function takes the client first (real supabase client or the
// offline demo client) and NEVER throws: failures come back as `error: '<message>'`.
//
// award_state is one row (id 1). Admin transitions use compare-and-set on its `version`, exactly
// like game_state in gameActions.js, so two admins pressing the same button can't both move it:
// the loser gets `applied: false`.
import { AWARD_SLIDES, AWARD_STEPS, questionByKey, voteKey } from './awardsData.js'

export const AWARD_STATE_ID = 1
const GAME_STATE_ID = 1 // the single game_state row (see gameActions.js)

const msg = (e) => (e ? e.message || String(e) : null)

// ---------- reads ----------

// `missing` is true when the row can't be had (tables not created yet, or the row is gone): the
// feature then stays hidden instead of crashing.
export async function fetchAwardState(client) {
  try {
    const { data, error } = await client.from('award_state').select('*').eq('id', AWARD_STATE_ID).maybeSingle()
    return { state: data ?? null, error: msg(error), missing: !!error || !data }
  } catch (e) {
    return { state: null, error: msg(e), missing: true }
  }
}

// One guest's own answers: [{ question, target_id, value }].
export async function fetchMyVotes(client, voterId) {
  if (!voterId) return { data: [], error: null }
  try {
    const { data, error } = await client.from('award_votes').select('question,target_id,value').eq('voter_id', voterId)
    return { data: data || [], error: msg(error) }
  } catch (e) {
    return { data: [], error: msg(e) }
  }
}

// Everybody's answers (the TV only): [{ voter_id, question, target_id, value }].
export async function fetchAllVotes(client) {
  try {
    const { data, error } = await client.from('award_votes').select('voter_id,question,target_id,value')
    return { data: data || [], error: msg(error) }
  } catch (e) {
    return { data: [], error: msg(e) }
  }
}

// Completed quests for the automatic "Quest Master" award. Any problem (no quest tables yet, a
// network blip) is an empty list, never an error: the slide then just says nobody has points.
export async function fetchQuestPointRows(client) {
  try {
    const { data, error } = await client
      .from('quest_assignments')
      .select('player_id,partner_id,points,partner_points')
      .eq('status', 'completed')
    if (error) return { data: [], error: null }
    return { data: data || [], error: null }
  } catch {
    return { data: [], error: null }
  }
}

// ---------- transitions ----------

// Compare-and-set: only succeeds if nobody changed award_state since `state` was read.
async function cas(client, state, patch) {
  if (!state || typeof state.version !== 'number') return { error: 'The awards are not ready yet.', applied: false }
  const { data, error } = await client
    .from('award_state')
    .update({ ...patch, version: state.version + 1, updated_at: new Date().toISOString() })
    .eq('id', AWARD_STATE_ID)
    .eq('version', state.version)
    .select()
  if (error) return { error: msg(error), applied: false }
  return { error: null, applied: Array.isArray(data) && data.length > 0 }
}

// Is a game round running (anything but idle)? A missing game_state table or row, or a failed
// read, counts as "no": the awards can still start (a failed read would fail the start below too).
async function gameRoundRunning(client) {
  try {
    const { data, error } = await client.from('game_state').select('status').eq('id', GAME_STATE_ID).maybeSingle()
    if (error || !data) return false
    return !!data.status && data.status !== 'idle'
  } catch {
    return false
  }
}

// idle or ended -> open, back at the first slide. Refused while a game round is running, so this
// holds for any caller and not only for the admin screen that greys the button out.
export async function startAwards(client, state) {
  try {
    if (state && state.status === 'open') return { error: 'The awards are already open.', applied: false }
    if (await gameRoundRunning(client)) return { error: 'Finish the game first. The awards cannot start during a round.', applied: false }
    return await cas(client, state, {
      status: 'open',
      slide: 0,
      step: 'bars',
      started_at: new Date().toISOString(),
      ended_at: null,
    })
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// open -> ended. Votes stay in the table; guests' phones show "Voting is closed".
// Two admins tapping End together: the one who loses the compare-and-set gets the result they
// wanted anyway, so "already ended" counts as success (`already: true`).
export async function endAwards(client, state) {
  try {
    if (state && state.status === 'ended') return { error: null, applied: true, already: true }
    if (state && state.status !== 'open') return { error: 'The awards are not open.', applied: false }
    const res = await cas(client, state, { status: 'ended', ended_at: new Date().toISOString() })
    if (!res.error && !res.applied) {
      const now = await fetchAwardState(client)
      if (now.state && now.state.status === 'ended') return { error: null, applied: true, already: true }
    }
    return res
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// Move the TV to a slide and step (while the awards are open).
export async function setAwardSlide(client, state, slide, step) {
  try {
    if (state && state.status !== 'open') return { error: 'The awards are not open.', applied: false }
    const i = Number(slide)
    if (!Number.isInteger(i) || i < 0 || i >= AWARD_SLIDES.length) return { error: 'That slide does not exist.', applied: false }
    if (!AWARD_STEPS.includes(step)) return { error: 'That step does not exist.', applied: false }
    if (step === 'podium' && !AWARD_SLIDES[i].hasPodium) return { error: 'That slide has no podium.', applied: false }
    return await cas(client, state, { slide: i, step })
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// ---------- votes ----------

// Save (or change) one answer. Guest questions need targetId (never your own id), the rating needs
// value 1 to 10, "again" is a plain YES. One row per guest per question (vote_key), so a second
// call overwrites the first.
export async function castVote(client, { voterId, question, targetId = null, value = null } = {}) {
  try {
    if (!voterId) return { error: 'You are not signed in.' }
    const q = questionByKey(question)
    if (!q) return { error: 'Unknown question.' }
    let target = null
    let val = null
    if (q.type === 'guest') {
      if (!targetId) return { error: 'Pick a guest.' }
      if (targetId === voterId) return { error: 'You can not vote for yourself.' }
      target = targetId
    } else if (q.type === 'rating') {
      const n = Number(value)
      if (!Number.isInteger(n) || n < 1 || n > 10) return { error: 'Pick a number from 1 to 10.' }
      val = n
    } else {
      val = 1
    }
    const { error } = await client.from('award_votes').upsert(
      {
        vote_key: voteKey(voterId, q.key),
        voter_id: voterId,
        question: q.key,
        target_id: target,
        value: val,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'vote_key' },
    )
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Wipes every answer of every guest (same approach as resetScores in gameActions.js). Phones do not
// watch award_votes (egress), so afterwards the one row they DO watch gets a new updated_at: every
// phone hears about it and reloads its own answers, which are now empty. Only updated_at is touched,
// not version, so an admin's slide change that is in flight is not made to lose its compare-and-set.
export async function resetAwardVotes(client) {
  try {
    const { error } = await client.from('award_votes').delete().not('id', 'is', null)
    if (error) return { error: msg(error) }
    const poke = await client.from('award_state').update({ updated_at: new Date().toISOString() }).eq('id', AWARD_STATE_ID)
    if (poke.error) {
      return { error: `All votes were deleted, but the phones could not be told: ${msg(poke.error)}`, deleted: true }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}
