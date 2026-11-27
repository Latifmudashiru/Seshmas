// Host-driven team shuffling. Pure planning helpers + two client-driven actions.
import { INITIAL_TEAMS } from './mockData.js'

const msg = (e) => (e ? e.message || String(e) : null)

// Teams in the fixed INITIAL_TEAMS order (unknown names last, alphabetical).
export function orderTeams(teams) {
  const order = INITIAL_TEAMS.map((t) => t.name)
  const rank = (t) => {
    const i = order.indexOf(t.name)
    return i === -1 ? order.length : i
  }
  return [...(teams || [])].sort((a, b) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)))
}

// Unbiased Fisher-Yates shuffle (returns a new array).
export function fisherYates(list, rng = Math.random) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Shuffle everyone, then deal round-robin: 13 players over 4 teams -> 4/3/3/3.
export function planShuffle(playerIds, teamIds, rng = Math.random) {
  const plan = Object.fromEntries(teamIds.map((id) => [id, []]))
  if (!teamIds.length) return plan
  fisherYates(playerIds, rng).forEach((pid, i) => plan[teamIds[i % teamIds.length]].push(pid))
  return plan
}

// Late joiners: each goes to a team with the current smallest headcount (ties broken randomly).
// Existing members never move.
export function planAssignUnassigned(unassignedIds, membersByTeam, teamIds, rng = Math.random) {
  const plan = Object.fromEntries(teamIds.map((id) => [id, []]))
  if (!teamIds.length) return plan
  const counts = Object.fromEntries(teamIds.map((id) => [id, (membersByTeam?.[id] || []).length]))
  for (const pid of fisherYates(unassignedIds, rng)) {
    const min = Math.min(...teamIds.map((id) => counts[id]))
    const candidates = teamIds.filter((id) => counts[id] === min)
    const pick = candidates[Math.floor(rng() * candidates.length)]
    plan[pick].push(pid)
    counts[pick] += 1
  }
  return plan
}

export function pickDrinker(memberIds, rng = Math.random) {
  if (!memberIds || !memberIds.length) return null
  return memberIds[Math.floor(rng() * memberIds.length)]
}

// NOTE: select explicit columns for players. Rows hold large base64 selfies we don't want to pull.
async function fetchTeamsAndPlayers(client) {
  const [t, p] = await Promise.all([
    client.from('teams').select('id,name,max_members,drinker_id'),
    client.from('players').select('id,team_id'),
  ])
  if (t.error) return { error: msg(t.error) }
  if (p.error) return { error: msg(p.error) }
  return { teams: orderTeams(t.data || []), players: p.data || [], error: null }
}

export async function shuffleTeams(client, rng = Math.random) {
  try {
    const res = await fetchTeamsAndPlayers(client)
    if (res.error) return { error: res.error, sizes: [] }
    const { teams, players } = res
    if (!teams.length) return { error: 'No teams found. Run PART 3 of supabase/schema.sql first.', sizes: [] }
    if (!players.length) return { error: 'Nobody has joined yet.', sizes: [] }

    const teamIds = teams.map((t) => t.id)
    const plan = planShuffle(players.map((p) => p.id), teamIds, rng)

    for (const id of teamIds) {
      if (!plan[id].length) continue
      const { error } = await client.from('players').update({ team_id: id }).in('id', plan[id])
      if (error) return { error: msg(error), sizes: [] }
    }

    // The old per-team cap is ignored for shuffles; raise it so no team shows as over capacity.
    const cap = Math.max(6, Math.ceil(players.length / teams.length))
    for (const id of teamIds) {
      const { error } = await client
        .from('teams')
        .update({ drinker_id: pickDrinker(plan[id], rng), max_members: cap })
        .eq('id', id)
      if (error) return { error: msg(error), sizes: [] }
    }

    return {
      error: null,
      sizes: teams.map((t) => ({ teamId: t.id, name: t.name, count: plan[t.id].length })),
    }
  } catch (e) {
    return { error: msg(e), sizes: [] }
  }
}

export async function assignUnassigned(client, rng = Math.random) {
  try {
    const res = await fetchTeamsAndPlayers(client)
    if (res.error) return { error: res.error, assigned: 0, sizes: [] }
    const { teams, players } = res
    if (!teams.length) return { error: 'No teams found. Run PART 3 of supabase/schema.sql first.', assigned: 0, sizes: [] }

    const teamIds = teams.map((t) => t.id)
    const known = new Set(teamIds)
    const members = Object.fromEntries(teamIds.map((id) => [id, []]))
    const unassigned = []
    for (const p of players) {
      if (p.team_id && known.has(p.team_id)) members[p.team_id].push(p.id)
      else unassigned.push(p.id)
    }
    const sizesOf = () => teams.map((t) => ({ teamId: t.id, name: t.name, count: members[t.id].length }))

    if (unassigned.length) {
      const plan = planAssignUnassigned(unassigned, members, teamIds, rng)
      for (const id of teamIds) {
        if (!plan[id].length) continue
        const { error } = await client.from('players').update({ team_id: id }).in('id', plan[id])
        if (error) return { error: msg(error), assigned: 0, sizes: [] }
        members[id].push(...plan[id])
      }
    }

    // Repair drinkers even when nobody was unassigned (e.g. a drinker was deleted, so
    // teams.drinker_id was cleared) and raise caps that are now too small.
    for (const t of teams) {
      const patch = {}
      if (!t.drinker_id || !members[t.id].includes(t.drinker_id)) {
        const drinker = pickDrinker(members[t.id], rng)
        if (drinker !== (t.drinker_id ?? null)) patch.drinker_id = drinker
      }
      if (members[t.id].length > (t.max_members || 0)) patch.max_members = members[t.id].length
      if (Object.keys(patch).length) {
        const { error } = await client.from('teams').update(patch).eq('id', t.id)
        if (error) return { error: msg(error), assigned: 0, sizes: [] }
      }
    }

    return { error: null, assigned: unassigned.length, sizes: sizesOf() }
  } catch (e) {
    return { error: msg(e), assigned: 0, sizes: [] }
  }
}
