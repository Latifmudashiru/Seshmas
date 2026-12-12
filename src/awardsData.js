// Awards show: the fixed questions, the TV slides and the pure counting helpers. No React, no
// network. Everything here tolerates empty or missing data (no players, no votes, a voted-for
// guest who has since been removed).

// The questions guests answer on their phones, in order. The keys are stored in award_votes.question
// and must never change.
//   guest   pick a guest
//   rating  1 to 10
//   yes     a single "YES" button
export const AWARD_QUESTIONS = [
  { key: 'drunk', type: 'guest', text: 'Who is the most drunk right now?', short: 'Most drunk' },
  { key: 'pjs', type: 'guest', text: 'Who had the best PJs today?', short: 'Best PJs' },
  { key: 'throwup', type: 'guest', text: 'Who is most likely to throw up (or has)?', short: 'Most likely to throw up' },
  { key: 'bartender', type: 'guest', text: 'Who was the best bartender tonight?', short: 'Best bartender' },
  { key: 'energy', type: 'guest', text: 'Who had the best energy tonight?', short: 'Best energy' },
  { key: 'dancing', type: 'guest', text: 'Who was dancing best tonight?', short: 'Best dancing' },
  { key: 'rating', type: 'rating', text: 'Out of 10, what would you give SeshMas 2026?', short: 'Rate SeshMas' },
  { key: 'again', type: 'yes', text: 'Would you come again?', short: 'Come again' },
]

// The TV slides in the order the admin taps through them. hasPodium: the slide has a second step
// ('podium') after its live bars; the others only have 'bars'.
export const AWARD_SLIDES = [
  ...AWARD_QUESTIONS.filter((q) => q.type === 'guest').map((q) => ({
    key: q.key,
    type: 'guest',
    title: q.text,
    short: q.short,
    hasPodium: false,
  })),
  { key: 'questmaster', type: 'auto', title: 'Quest Master: most quest points', short: 'Quest Master', hasPodium: false },
  { key: 'rating', type: 'rating', title: 'Out of 10, what would you give SeshMas 2026?', short: 'Rate SeshMas', hasPodium: false },
  { key: 'again', type: 'yes', title: 'Would you come again?', short: 'Come again', hasPodium: false },
]

export const AWARD_STEPS = ['bars', 'podium']

export const questionByKey = (key) => AWARD_QUESTIONS.find((q) => q.key === key) || null

// One row per guest per question, so changing an answer overwrites the old one.
export const voteKey = (voterId, questionKey) => `${voterId}:${questionKey}`

// ---------- slides ----------

// Keep a slide index inside 0..last (a corrupt or missing value becomes 0).
export function clampSlide(slide) {
  const n = Math.floor(Number(slide))
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(n, AWARD_SLIDES.length - 1)
}

// What step a slide may be at: slides without a podium only have 'bars'.
export function normalizeStep(slide, step) {
  const s = AWARD_SLIDES[clampSlide(slide)]
  return step === 'podium' && s.hasPodium ? 'podium' : 'bars'
}

// The slide after this one: bars -> podium -> next slide's bars. null at the very end.
export function nextSlide({ slide, step } = {}) {
  const i = clampSlide(slide)
  const s = AWARD_SLIDES[i]
  if (s.hasPodium && normalizeStep(i, step) === 'bars') return { slide: i, step: 'podium' }
  if (i + 1 < AWARD_SLIDES.length) return { slide: i + 1, step: 'bars' }
  return null
}

// The slide before this one: podium -> bars -> previous slide's last step. null at the very start.
export function prevSlide({ slide, step } = {}) {
  const i = clampSlide(slide)
  if (normalizeStep(i, step) === 'podium') return { slide: i, step: 'bars' }
  if (i > 0) {
    const prev = AWARD_SLIDES[i - 1]
    return { slide: i - 1, step: prev.hasPodium ? 'podium' : 'bars' }
  }
  return null
}

// Is `b` the same award_state row as `a`, as far as the app can tell? Used so a poll that finds
// nothing new keeps the old object (and so re-renders nothing). `updated_at` is in the list because
// "Reset all votes" only touches that column, to tell the phones to reload their own answers.
const STATE_FIELDS = ['version', 'status', 'slide', 'step', 'updated_at', 'started_at', 'ended_at']
export function sameAwardState(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  return STATE_FIELDS.every((k) => a[k] === b[k])
}

// ---------- counting ----------

const playerMap = (players) => new Map((players || []).map((p) => [p.id, p]))
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''))

// Votes for one guest question: only guests that still exist, no self-votes, no votes from a voter
// who is gone. Sorted by votes (most first), ties by name. Guests with no votes are left out.
export function tallyGuestVotes(votes, questionKey, players) {
  const byId = playerMap(players)
  const counts = new Map()
  for (const v of votes || []) {
    if (!v || v.question !== questionKey || !v.target_id) continue
    if (v.target_id === v.voter_id) continue
    if (!byId.has(v.voter_id) || !byId.has(v.target_id)) continue
    counts.set(v.target_id, (counts.get(v.target_id) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([id, n]) => {
      const player = byId.get(id)
      return { id, name: player.name || 'Guest', player, votes: n }
    })
    .sort((a, b) => b.votes - a.votes || byName(a, b))
}

// The 1 to 10 question: live average, number of ratings and how many guests gave each score
// (histogram[0] is the number of 1s, histogram[9] the number of 10s).
export function ratingStats(votes, players) {
  const byId = playerMap(players)
  const histogram = Array(10).fill(0)
  let sum = 0
  let count = 0
  for (const v of votes || []) {
    if (!v || v.question !== 'rating' || !byId.has(v.voter_id)) continue
    const n = Number(v.value)
    if (!Number.isInteger(n) || n < 1 || n > 10) continue
    histogram[n - 1] += 1
    sum += n
    count += 1
  }
  return { average: count ? sum / count : null, count, histogram }
}

// Everyone who said YES to "Would you come again?", by name.
export function yesVoters(votes, players) {
  const byId = playerMap(players)
  const seen = new Set()
  const out = []
  for (const v of votes || []) {
    if (!v || v.question !== 'again' || seen.has(v.voter_id)) continue
    const player = byId.get(v.voter_id)
    if (!player) continue
    seen.add(v.voter_id)
    out.push(player)
  }
  return out.sort(byName)
}

// Quest Master: a guest's points are what they earned on their own completed quests plus what they
// earned as the partner on completed duo quests. Only guests with points above 0, most first.
export function questPointTotals(assignmentRows, players) {
  const byId = playerMap(players)
  const totals = new Map()
  const add = (id, pts) => {
    const n = Number(pts)
    if (!id || !byId.has(id) || !Number.isFinite(n) || n <= 0) return
    totals.set(id, (totals.get(id) || 0) + n)
  }
  for (const r of assignmentRows || []) {
    if (!r) continue
    if (r.status !== undefined && r.status !== 'completed') continue
    add(r.player_id, r.points)
    add(r.partner_id, r.partner_points)
  }
  return [...totals.entries()]
    .map(([id, points]) => {
      const player = byId.get(id)
      return { id, name: player.name || 'Guest', player, points }
    })
    .sort((a, b) => b.points - a.points || byName(a, b))
}

// Has this guest answered the question? vote is their { target_id, value } row (or undefined).
export function isAnswered(question, vote) {
  if (!question || !vote) return false
  if (question.type === 'guest') return !!vote.target_id
  if (question.type === 'rating') return Number.isInteger(Number(vote.value)) && vote.value != null
  return true
}

// How many of the 8 questions this guest has answered. myVotes: question key -> { target_id, value }.
export function answeredCount(myVotes) {
  const mine = myVotes || {}
  return AWARD_QUESTIONS.filter((q) => isAnswered(q, mine[q.key])).length
}

// Competition ranks for already sorted rows ([{ votes }] or [{ points }]): ties share a rank, so
// 5, 5, 3 reads 1, 1, 3.
export function withRanks(rows, valueOf) {
  const all = rows || []
  return all.map((r) => {
    const v = valueOf(r)
    const better = all.filter((o) => valueOf(o) > v).length
    return { ...r, rank: better + 1 }
  })
}
