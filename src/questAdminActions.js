// Admin-only helpers for the Quests section of the admin panel: one light read that questActions.js
// does not have, plus the small pure functions that turn quest rows and settings into screen text.
// Same style as questActions.js: the client comes first, nothing here throws, failures come back
// as `error: '<message>'`. The pure helpers take plain values and are safe to call anywhere.

const msg = (e) => (e ? e.message || String(e) : null)

// ---------- reads ----------

export const STATUS_KEYS = ['offered', 'accepted', 'completed', 'skipped', 'expired', 'cancelled']

const emptyCounts = () => Object.fromEntries(STATUS_KEYS.map((k) => [k, 0]))

// How many quest offers sit in each status. ONE light query (the status column only), counted
// here in JS: the admin page asks every 20 seconds, so it must not download every full row.
// -> { counts: { offered, accepted, completed, skipped, expired, cancelled }, error }
export async function fetchQuestStatusCounts(client) {
  const counts = emptyCounts()
  try {
    const { data, error } = await client.from('quest_assignments').select('status')
    if (error) return { counts, error: msg(error) }
    for (const row of data || []) {
      if (row && STATUS_KEYS.includes(row.status)) counts[row.status] += 1
    }
    return { counts, error: null }
  } catch (e) {
    return { counts, error: msg(e) }
  }
}

// ---------- wording ----------

const toNum = (v) => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

const shortNumber = (n) => String(Math.round(n * 100) / 100)

// "Calmer" ... "Busiest": how often quests come. The number is a multiplier on every guest's
// waiting time (see dueInfo in questLogic.js), so a LOWER number means MORE quests.
export const PACE_CHOICES = [
  { id: 'calmer', label: 'Calmer', value: 1.4, hint: 'Fewer quests' },
  { id: 'normal', label: 'Normal', value: 1, hint: 'The usual rhythm' },
  { id: 'busier', label: 'Busier', value: 0.7, hint: 'More quests' },
  { id: 'busiest', label: 'Busiest', value: 0.5, hint: 'As many as possible' },
]

// The choice that matches a stored pace, or null when it is a custom number.
export function paceChoiceFor(pace) {
  const n = toNum(pace)
  if (n === null) return null
  return PACE_CHOICES.find((c) => Math.abs(c.value - n) < 0.005) || null
}

// "Normal", or "Custom (0.8)" for a number that is not one of the four.
export function paceText(pace) {
  const choice = paceChoiceFor(pace)
  if (choice) return choice.label
  const n = toNum(pace)
  return n === null ? 'Custom' : `Custom (${shortNumber(n)})`
}

// 300 -> "5", 90 -> "1.5". Stored seconds shown as minutes.
export function secondsToMinutesText(seconds) {
  const n = toNum(seconds)
  if (n === null) return ''
  return shortNumber(n / 60)
}

// "5" -> 300, "1,5" -> 90. NaN when it is not a number.
export function minutesToSeconds(text) {
  const raw = String(text ?? '').trim().replace(',', '.')
  if (!raw) return NaN
  const n = Number(raw)
  return Number.isFinite(n) ? Math.round(n * 60) : NaN
}

// The settings the admin can edit. `unit`: 'count' is stored as typed, 'minutes' is stored in seconds.
export const SETTING_FIELDS = [
  {
    key: 'photo_budget',
    label: 'Photo budget for the night',
    unit: 'count',
    hint: 'The most photos stored for quests. Photo quests slow down as it fills up.',
  },
  {
    key: 'player_photo_cap',
    label: 'Photos per guest',
    unit: 'count',
    hint: 'A guest who has taken this many photos gets fewer photo quests.',
  },
  {
    key: 'max_offers_per_min',
    label: 'Pop-ups per minute',
    unit: 'count',
    hint: 'For the whole party, so pop-ups do not all land at once.',
  },
  {
    key: 'accept_window_s',
    label: 'Time to say yes (minutes)',
    unit: 'minutes',
    hint: 'How long a pop-up waits for Let’s go or Skip.',
  },
  {
    key: 'complete_window_s',
    label: 'Time to finish (minutes)',
    unit: 'minutes',
    hint: 'Counted from Let’s go. A few quests have their own shorter limit.',
  },
]

// What an input shows for a saved settings row.
export function settingToField(settings, field) {
  const value = settings ? settings[field.key] : null
  if (toNum(value) === null) return ''
  return field.unit === 'minutes' ? secondsToMinutesText(value) : String(Math.round(Number(value)))
}

// The edited fields ({ key: 'typed text' }, plus pace as a number) -> { patch } for
// updateQuestSettings, or { error } naming the first field that is not a number.
export function buildSettingsPatch(edits) {
  const patch = {}
  for (const field of SETTING_FIELDS) {
    if (!edits || edits[field.key] === undefined) continue
    const text = String(edits[field.key]).trim().replace(',', '.')
    const n = text === '' ? NaN : Number(text)
    if (!Number.isFinite(n)) return { error: `${field.label} needs a number.` }
    patch[field.key] = field.unit === 'minutes' ? Math.round(n * 60) : n
  }
  if (edits && edits.pace !== undefined) {
    const n = toNum(edits.pace)
    if (n === null) return { error: 'Pick how often quests come.' }
    patch.pace = n
  }
  return { patch }
}

const KIND_NAMES = { photo: 'photo', video: 'video', done: 'tap Done', shot: 'shot', pick: 'pick a guest' }
export const kindName = (kind) => KIND_NAMES[kind] || String(kind || 'quest')

export const PHASE_GROUPS = [
  { id: 'free', label: 'Free time' },
  { id: 'game', label: 'Game time' },
]

const orderOf = (q) => {
  const p = toNum(q.position)
  if (p !== null) return p
  const c = toNum(q.code)
  return c !== null ? c : 0
}

// By position, then code (a number or text), then title.
export function sortQuests(quests) {
  return [...(quests || [])].sort((a, b) => {
    const d = orderOf(a) - orderOf(b)
    if (d) return d
    const ca = toNum(a.code)
    const cb = toNum(b.code)
    if (ca !== null && cb !== null && ca !== cb) return ca - cb
    return String(a.code ?? '').localeCompare(String(b.code ?? '')) || String(a.title ?? '').localeCompare(String(b.title ?? ''))
  })
}

// [{ id: 'free', label: 'Free time', quests: [...] }, { id: 'game', ... }], empty groups left out.
export function groupQuests(quests) {
  const sorted = sortQuests(quests)
  return PHASE_GROUPS.map((g) => ({ ...g, quests: sorted.filter((q) => q.phase === g.id) })).filter((g) => g.quests.length)
}

// The short name of a quest: its label, or its title when it has no label.
export const questName = (q) => (q && (q.label || q.title)) || 'Quest'

// "Sneaky pic (photo)"; a quest that is switched off says so.
export function questOptionLabel(q) {
  const extra = q.active === false ? ', off' : ''
  return `${questName(q)} (${kindName(q.kind)}${extra})`
}

// "+10 points", "+15 points, +15 partner", "+5 team", "+2 team per photo, max 5".
export function questPointsText(q) {
  const own = Number(q.points) || 0
  const partner = Number(q.partner_points) || 0
  const team = Number(q.team_points) || 0
  const perPhoto = Number(q.team_points_per_photo) || 0
  const maxPhotos = Math.max(1, Math.round(Number(q.max_photos) || 1))
  const parts = [`+${own} points`]
  if (q.duo || partner > 0) parts.push(`+${partner} partner`)
  if (team > 0) parts.push(`+${team} team`)
  if (perPhoto > 0) parts.push(`+${perPhoto} team per photo${maxPhotos > 1 ? `, max ${maxPhotos}` : ''}`)
  return parts.join(', ')
}
