// Quest catalogue and the pure helpers around quest rows. No React, no supabase: this file is
// also used to seed the offline demo client.
//
// The seed below is the same list as supabase/part14_quests.sql (the database is the source of
// truth once that SQL has been run; admins can switch quests off or reword them there).

// {name} in a title or instruction is the other guest. kind: photo | video | done | shot | pick.
const q = (
  code,
  phase,
  kind,
  title,
  title_lemon,
  label,
  instructions,
  needs_target,
  duo,
  points,
  partner_points,
  team_points,
  team_points_per_photo,
  max_photos,
  time_limit_s,
) => ({
  code,
  position: code,
  phase,
  kind,
  title,
  title_lemon,
  label,
  instructions,
  needs_target,
  duo,
  points,
  partner_points,
  team_points,
  team_points_per_photo,
  max_photos,
  time_limit_s,
})

export const QUEST_SEED = [
  q(1, 'free', 'photo', 'Sneaky pic with {name} without them noticing', null, 'Sneaky pic',
    'Get {name} in a photo with you without them catching on. They only find out afterwards.',
    true, false, 10, 0, 0, 0, 1, null),
  q(2, 'free', 'photo', 'Selfie with {name}, both pulling faces', null, 'Funny faces',
    'Find {name} and take a selfie together, both pulling your best faces.',
    true, true, 15, 15, 0, 0, 1, null),
  q(3, 'free', 'photo', 'Group photo with 5 or more people', null, 'Group photo',
    'Round up at least five people and get everyone into one photo.',
    false, false, 10, 0, 0, 0, 1, null),
  q(4, 'free', 'photo', "Photo with someone you've never met before tonight", null, 'New friend',
    'Find a guest you had never met before tonight and take a photo together.',
    false, false, 10, 0, 0, 0, 1, null),
  q(5, 'free', 'video', '10-second video of {name} telling you their best Christmas memory', null, 'Christmas memory',
    'Find {name} and film them telling their best Christmas memory. The video is not saved anywhere.',
    true, true, 15, 15, 0, 0, 1, null),
  q(6, 'free', 'video', 'Record {name} doing their best Santa laugh', null, 'Santa laugh',
    'Find {name} and film their best Santa laugh. The video is not saved anywhere.',
    true, true, 15, 15, 0, 0, 1, null),
  q(7, 'free', 'video', 'Take 2 shots and record yourself, or have someone record you',
    'Take 2 lemon shots and record yourself, or have someone record you', 'Double shot',
    'Get it on camera. The video is not saved anywhere.',
    false, false, 10, 0, 0, 0, 1, null),
  q(8, 'free', 'shot', "IT'S YOUR TURN TO TAKE A SHOT!!!", 'TAKE A LEMON SHOT', 'Shot',
    'Head to the bar, take it, then tap Done.',
    false, false, 5, 0, 0, 0, 1, null),
  q(9, 'free', 'shot', 'Take a shot with the person next to you',
    'Take a lemon shot with the person next to you', 'Shot for two',
    'Turn to whoever is next to you and take one together.',
    false, false, 5, 0, 0, 0, 1, null),
  q(10, 'free', 'shot', 'Cheers with {name} and take a shot together',
    'Cheers with {name} and take a lemon shot together', 'Cheers',
    'Find {name}, say cheers and take one together.',
    true, true, 10, 10, 0, 0, 1, null),
  q(11, 'free', 'pick', 'Introduce yourself to someone new', null, 'New intro',
    'Say hi to someone you have not spoken to yet, then pick them from the list.',
    false, false, 5, 0, 0, 0, 1, null),
  q(12, 'free', 'done', "Introduce 2 people who haven't met but you know both", null, 'Matchmaker',
    'Bring together two of your friends who have not met yet.',
    false, false, 5, 0, 0, 0, 1, null),
  q(13, 'free', 'pick', 'Find someone with the same birth month as you', null, 'Birthday twin',
    'Ask around until you find one, then pick them from the list.',
    false, false, 5, 0, 0, 0, 1, null),
  q(16, 'game', 'photo', 'Photo with someone from another team', null, 'Rival photo',
    'Grab someone from a different team and take a photo together.',
    false, false, 10, 0, 5, 0, 1, null),
  q(17, 'game', 'done', 'Shout "HO HO HO" out loud', null, 'Ho ho ho',
    'Loud enough for the whole room to hear, then tap Done.',
    false, false, 5, 0, 5, 0, 1, null),
  q(18, 'game', 'photo', 'Sneaky pics of other teams within 1 minute', null, 'Team spy',
    "You have 1 minute from the moment you tap Let's go. Every sneaky photo of another team scores, up to 5.",
    false, false, 10, 0, 0, 2, 5, 60),
  q(19, 'game', 'photo', 'Your whole team in one photo within 2 minutes', null, 'Team photo',
    "You have 2 minutes from the moment you tap Let's go. Get your whole team into one photo.",
    false, false, 10, 0, 10, 0, 1, 120),
  q(20, 'game', 'video', '10-second video of your team doing a chant', null, 'Team chant',
    'Gather your team and film your chant. The video is not saved anywhere.',
    false, false, 10, 0, 10, 0, 1, null),
  q(21, 'game', 'video', 'Get someone from your same team to sing a Christmas song line with you', null, 'Christmas duet',
    'Find a teammate and film one line of a Christmas song together. The video is not saved anywhere.',
    false, false, 10, 0, 5, 0, 1, null),
]

// ---- statuses ----

export const ACTIVE_STATUSES = ['offered', 'accepted']
export const isActiveStatus = (status) => ACTIVE_STATUSES.includes(status)

// ---- wording ----

// Replace every {name}; a missing name becomes 'someone'. (split/join: no "$" surprises.)
export function fillName(text, name) {
  const who = typeof name === 'string' && name.trim() ? name.trim() : 'someone'
  return String(text ?? '').split('{name}').join(who)
}

// ---- who is who on a quest row ----

// The guest took part (owner, or the partner of a duo that was notified). A sneaky-pic target did not.
const tookPart = (a, playerId) =>
  !!a && !!playerId && (a.player_id === playerId || (a.partner_id === playerId && !!a.partner_notified))

// What one guest sees of a quest row.
// role: 'owner' | 'partner' (duo, notified) | 'target' (sneaky pic, not notified) | null.
// other: the other guest's player row (the partner for the owner, the owner for partner/target).
export function questView(assignment, viewerId, players) {
  const a = assignment
  if (!a || !viewerId) return null
  let role = null
  if (a.player_id === viewerId) role = 'owner'
  else if (a.partner_id === viewerId) role = a.partner_notified ? 'partner' : 'target'
  if (!role) return null

  const list = Array.isArray(players) ? players : []
  const otherId = role === 'owner' ? a.partner_id : a.player_id
  const other = otherId ? list.find((p) => p.id === otherId) || null : null
  const otherName = other?.name || 'someone'
  const me = list.find((p) => p.id === viewerId)
  const lemon = !!(me?.no_drink && a.title_lemon)
  return {
    role,
    other,
    otherName,
    title: fillName(lemon ? a.title_lemon : a.title, otherName),
    instructions: fillName(a.instructions, otherName),
    lemon,
    isDuo: !!a.partner_notified && !!a.partner_id,
  }
}

// ---- points (for show only; they live on the assignment rows, never in `scores`) ----

export function myPointsFor(assignment, playerId) {
  if (!assignment || !playerId) return 0
  if (assignment.player_id === playerId) return Number(assignment.points) || 0
  if (assignment.partner_id === playerId) return Number(assignment.partner_points) || 0
  return 0
}

export function questPoints(playerId, assignments) {
  let sum = 0
  for (const a of assignments || []) {
    if (a.status === 'completed' && tookPart(a, playerId)) sum += myPointsFor(a, playerId)
  }
  return sum
}

export function completedCount(playerId, assignments) {
  let n = 0
  for (const a of assignments || []) if (a.status === 'completed' && tookPart(a, playerId)) n += 1
  return n
}

// Game-time quests also give the team points: a flat amount plus an amount per stored photo
// (never more photos than max_photos). 0 for free-time quests and for guests without a team.
export function teamPointsFor(assignment) {
  const a = assignment
  if (!a || a.phase !== 'game' || !a.team_id) return 0
  const photos = Math.min(Math.max(Number(a.photo_count) || 0, 0), Math.max(Number(a.max_photos) || 1, 0))
  const total = (Number(a.team_points) || 0) + photos * (Number(a.team_points_per_photo) || 0)
  return total > 0 ? Math.round(total) : 0
}

// ---- captions ----

// "Latif × Chris — Sneaky pic" with a partner, "Latif — Group photo" without.
export function photoCaption(assignment, players) {
  const a = assignment || {}
  const list = Array.isArray(players) ? players : []
  const nameOf = (id, fallback) => list.find((p) => p.id === id)?.name || fallback
  const owner = nameOf(a.player_id, 'Someone')
  const label = a.label || 'Quest'
  if (a.partner_id) return `${owner} × ${nameOf(a.partner_id, 'someone')} — ${label}`
  return `${owner} — ${label}`
}
