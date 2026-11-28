// Admin-driven team shuffling. Pure planning helpers + two client-driven actions.
// Teams are whatever the admin created: nothing here knows any team by name.

const msg = (e) => (e ? e.message || String(e) : null)

// Teams in a stable order that never depends on points: oldest first, then by name.
export function orderTeams(teams) {
  return [...(teams || [])].sort(
    (a, b) =>
      String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
      String(a.name).localeCompare(String(b.name)),
  )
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

// Shuffle everyone, then deal round-robin: 13 players over 4 teams -> 4/3/3/3 (any number of teams).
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

// Each team has two dedicated drinkers (fewer if the team has fewer people who drink).
export const DRINKERS_PER_TEAM = 2
export function pickDrinkers(memberIds, rng = Math.random) {
  const picks = fisherYates(memberIds || [], rng).slice(0, DRINKERS_PER_TEAM)
  return { drinker_id: picks[0] ?? null, drinker2_id: picks[1] ?? null }
}

// NOTE: select explicit columns for players. Rows hold large base64 selfies we don't want to pull.
async function fetchTeamsAndPlayers(client) {
  const [t, p] = await Promise.all([
    client.from('teams').select('id,name,drinker_id,drinker2_id,created_at'),
    client.from('players').select('id,team_id,no_drink'),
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
    if (!teams.length) return { error: 'Create some teams first.', sizes: [] }
    if (!players.length) return { error: 'Nobody has joined yet.', sizes: [] }

    const teamIds = teams.map((t) => t.id)
    const plan = planShuffle(players.map((p) => p.id), teamIds, rng)

    for (const id of teamIds) {
      if (!plan[id].length) continue
      const { error } = await client.from('players').update({ team_id: id }).in('id', plan[id])
      if (error) return { error: msg(error), sizes: [] }
    }

    // New teams, so old drinkers no longer apply: they're chosen again with "Choose dedicated drinkers".
    for (const id of teamIds) {
      const { error } = await client
        .from('teams')
        .update({ drinker_id: null, drinker2_id: null })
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
    if (!teams.length) return { error: 'Create some teams first.', assigned: 0, sizes: [] }

    const teamIds = teams.map((t) => t.id)
    const known = new Set(teamIds)
    const members = Object.fromEntries(teamIds.map((id) => [id, []]))
    const unassigned = []
    const sober = new Set(players.filter((p) => p.no_drink).map((p) => p.id))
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
    // teams.drinker_id was cleared).
    for (const t of teams) {
      const patch = {}
      const ok = (id) => id && members[t.id].includes(id) && !sober.has(id)
      if (t.drinker_id && !ok(t.drinker_id)) patch.drinker_id = null
      if (t.drinker2_id && !ok(t.drinker2_id)) patch.drinker2_id = null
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

// "Choose dedicated drinkers": two fresh random drinkers for every team, from members who drink.
export async function chooseDrinkers(client, rng = Math.random) {
  try {
    const res = await fetchTeamsAndPlayers(client)
    if (res.error) return { error: res.error }
    const { teams, players } = res
    for (const t of teams) {
      const pool = players.filter((p) => p.team_id === t.id && !p.no_drink).map((p) => p.id)
      const { error } = await client.from('teams').update(pickDrinkers(pool, rng)).eq('id', t.id)
      if (error) return { error: msg(error) }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}

// A game is starting: nobody is a dedicated drinker until an admin chooses them for this game.
export async function clearDrinkers(client) {
  try {
    const { data, error } = await client.from('teams').select('id')
    if (error) return { error: msg(error) }
    for (const t of data || []) {
      const { error: e } = await client.from('teams').update({ drinker_id: null, drinker2_id: null }).eq('id', t.id)
      if (e) return { error: msg(e) }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Reshuffle one drinker slot (1 or 2) of one team: someone else from the team who drinks,
// never the other drinker. `same: true` when there's nobody else to pick.
export async function rerollDrinkerSlot(client, teamId, slot, rng = Math.random) {
  try {
    const [t, p] = await Promise.all([
      client.from('teams').select('id,drinker_id,drinker2_id').eq('id', teamId).maybeSingle(),
      client.from('players').select('id,team_id,no_drink').eq('team_id', teamId),
    ])
    if (t.error) return { error: msg(t.error) }
    if (p.error) return { error: msg(p.error) }
    const col = slot === 2 ? 'drinker2_id' : 'drinker_id'
    const current = t.data?.[col] || null
    const other = t.data?.[slot === 2 ? 'drinker_id' : 'drinker2_id'] || null
    const pool = (p.data || []).filter((x) => !x.no_drink && x.id !== other).map((x) => x.id)
    const fresh = pool.filter((id) => id !== current)
    const pick = pickDrinker(fresh.length ? fresh : pool, rng)
    if ((pick ?? null) === current) return { error: null, same: true }
    const { error } = await client.from('teams').update({ [col]: pick ?? null }).eq('id', teamId)
    return { error: msg(error), same: false }
  } catch (e) {
    return { error: msg(e) }
  }
}
