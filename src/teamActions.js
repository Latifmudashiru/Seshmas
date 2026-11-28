// Admin-made teams: create, edit, delete, and move a player between teams.
// Every function takes the client first and NEVER throws: failures come back as `error: '<message>'`.

const msg = (e) => (e ? e.message || String(e) : null)

// Small preset palette the admin picks from (all readable on the dark background).
export const TEAM_COLORS = [
  '#DDA83A', // gold
  '#E63946', // red
  '#2ED573', // green
  '#3B82F6', // blue
  '#A855F7', // purple
  '#F97316', // orange
  '#14B8A6', // teal
  '#EC4899', // pink
]

export const TEAM_NAME_MAX = 40
export const TEAM_TAGLINE_MAX = 80

export function validateTeam(input) {
  const name = String(input?.name ?? '').trim()
  if (!name) return 'Give the team a name.'
  if (name.length > TEAM_NAME_MAX) return `The name can be at most ${TEAM_NAME_MAX} characters.`
  if (String(input?.tagline ?? '').trim().length > TEAM_TAGLINE_MAX) {
    return `The tagline can be at most ${TEAM_TAGLINE_MAX} characters.`
  }
  return null
}

const clean = (input) => ({
  name: String(input.name).trim(),
  color: TEAM_COLORS.includes(input.color) ? input.color : TEAM_COLORS[0],
  tagline: String(input.tagline ?? '').trim() || null,
})

const dupMsg = (error) => (error?.code === '23505' ? 'A team with that name already exists.' : msg(error))

export async function createTeam(client, input) {
  try {
    const bad = validateTeam(input)
    if (bad) return { error: bad }
    const { error } = await client.from('teams').insert(clean(input))
    return { error: dupMsg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function updateTeam(client, id, input) {
  try {
    const bad = validateTeam(input)
    if (bad) return { error: bad }
    const { error } = await client.from('teams').update(clean(input)).eq('id', id)
    return { error: dupMsg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Members become teamless first (the foreign key would also do it), then the team goes.
export async function deleteTeam(client, id) {
  try {
    const a = await client.from('players').update({ team_id: null }).eq('team_id', id)
    if (a.error) return { error: msg(a.error) }
    const { error } = await client.from('teams').delete().eq('id', id)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Put a player on a team (or on no team with teamId = null). Never blocked by team size.
// If they were their old team's dedicated drinker, that team loses its drinker.
export async function movePlayer(client, playerId, teamId) {
  try {
    const { data: before, error: readErr } = await client.from('players').select('id,team_id').eq('id', playerId).maybeSingle()
    if (readErr) return { error: msg(readErr) }
    const oldTeam = before?.team_id || null
    const { error } = await client.from('players').update({ team_id: teamId || null }).eq('id', playerId)
    if (error) return { error: msg(error) }
    if (oldTeam && oldTeam !== (teamId || null)) {
      for (const col of ['drinker_id', 'drinker2_id']) {
        const { error: dErr } = await client.from('teams').update({ [col]: null }).eq('id', oldTeam).eq(col, playerId)
        if (dErr) return { error: msg(dErr) }
      }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}
