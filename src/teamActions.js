// Admin-made teams: create, edit, delete, and move a player between teams.
// Every function takes the client first and NEVER throws: failures come back as `error: '<message>'`.

const msg = (e) => (e ? e.message || String(e) : null)

// The team badges (public/teams/<key>.webp), each with the ONE colour that matches its artwork.
// A team's colour always comes from its badge, so a red gift is never on an orange team.
export const TEAM_SYMBOL_COLORS = {
  crown: '#DDA83A', // gold
  gift: '#E63946', // red
  tree: '#2ED573', // green
  snowflake: '#3B82F6', // blue
  reindeer: '#C8956A', // warm tan
  candle: '#F97316', // orange
  bell: '#14B8A6', // teal
  bauble: '#EC4899', // pink
}
export const TEAM_SYMBOLS = Object.keys(TEAM_SYMBOL_COLORS)
export const TEAM_COLORS = Object.values(TEAM_SYMBOL_COLORS)

// One badge (and so one colour) per team: at most this many teams.
export const MAX_TEAMS = TEAM_SYMBOLS.length

export const symbolColor = (symbol) => TEAM_SYMBOL_COLORS[symbol] || null

// A random badge no team in `teams` uses, or null when every badge is taken. Set once when the
// team is created and kept when it is edited.
export function randomSymbol(teams = []) {
  const taken = new Set((teams || []).map((t) => t.symbol).filter(Boolean))
  const free = TEAM_SYMBOLS.filter((s) => !taken.has(s))
  return free.length ? free[Math.floor(Math.random() * free.length)] : null
}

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

// name + tagline only: the badge and its colour are fixed when the team is created
const clean = (input) => ({
  name: String(input.name).trim(),
  tagline: String(input.tagline ?? '').trim() || null,
})

const dupMsg = (error) => {
  if (error?.code !== '23505') return msg(error)
  const m = String(error.message || '')
  if (m.includes('teams_color_unique') || m.includes('teams_symbol_unique')) return 'Another team just took that badge. Try again.'
  return 'A team with that name already exists.'
}

export async function createTeam(client, input, teams = null) {
  try {
    const bad = validateTeam(input)
    if (bad) return { error: bad }
    if (teams && teams.length >= MAX_TEAMS) return { error: `There can be at most ${MAX_TEAMS} teams (one per badge).` }
    const symbol = TEAM_SYMBOLS.includes(input.symbol) ? input.symbol : randomSymbol(teams || [])
    if (!symbol) return { error: `All ${TEAM_SYMBOLS.length} team badges are taken.` }
    const { error } = await client.from('teams').insert({ ...clean(input), symbol, color: symbolColor(symbol) })
    return { error: dupMsg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function updateTeam(client, id, input, teams = null) {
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
