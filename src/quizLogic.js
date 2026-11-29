// Pure helpers for the Sesh Quiz (no imports, safe to run in plain Node).

export const QUIZ_STATUSES = ['idle', 'question', 'reveal', 'finished']
export const CORRECT_POINTS = 5
export const MAX_SPEED_BONUS = 5
export const DEFAULT_TIME_LIMIT_S = 20
export const MIN_TIME_LIMIT_S = 5
export const MAX_TIME_LIMIT_S = 120
export const PROMPT_MAX = 200
export const OPTION_MAX = 80
export const OPTION_LETTERS = ['A', 'B', 'C', 'D']

// Starter questions. supabase/schema.sql (PART 4) seeds the exact same list: keep them in sync.
export const SEED_QUESTIONS = [
  {
    prompt: "In Charles Dickens's 'A Christmas Carol', what is the first name of Scrooge's late business partner, Marley?",
    options: ['Jacob', 'Bob', 'Edmund', 'Samuel'],
    correct_index: 0,
    time_limit_s: 20,
  },
  {
    prompt: "In the film 'Home Alone', what is the name of the boy who gets left behind?",
    options: ['Buzz', 'Kevin', 'Marv', 'Harry'],
    correct_index: 1,
    time_limit_s: 20,
  },
  {
    prompt: 'Which gas is responsible for the bubbles in champagne?',
    options: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'],
    correct_index: 2,
    time_limit_s: 20,
  },
  {
    prompt: 'Hennessy is a famous brand of which type of spirit?',
    options: ['Rum', 'Gin', 'Vodka', 'Cognac'],
    correct_index: 3,
    time_limit_s: 20,
  },
  {
    prompt: "In 'The Twelve Days of Christmas', what does your true love send on the fifth day?",
    options: ['Five calling birds', 'Five golden rings', 'Five French hens', 'Five turtle doves'],
    correct_index: 1,
    time_limit_s: 20,
  },
  {
    prompt: 'Which of these was NOT one of the three gifts brought by the Magi in the Nativity story?',
    options: ['Silver', 'Gold', 'Frankincense', 'Myrrh'],
    correct_index: 0,
    time_limit_s: 20,
  },
  {
    prompt: "Who composed the music for the ballet 'The Nutcracker'?",
    options: ['Mozart', 'Beethoven', 'Tchaikovsky', 'Vivaldi'],
    correct_index: 2,
    time_limit_s: 20,
  },
  {
    prompt: "In the song 'Jingle Bells', what kind of sleigh are we riding in?",
    options: ['A two-horse covered sleigh', 'A reindeer-drawn carriage', 'A silver snow cart', 'A one-horse open sleigh'],
    correct_index: 3,
    time_limit_s: 20,
  },
  {
    prompt: 'A classic snowflake crystal has how many sides or arms?',
    options: ['Four', 'Six', 'Eight', 'Twelve'],
    correct_index: 1,
    time_limit_s: 20,
  },
  {
    prompt: "Which singer's 1942 recording of 'White Christmas' featured in the film 'Holiday Inn'?",
    options: ['Bing Crosby', 'Frank Sinatra', 'Dean Martin', 'Nat King Cole'],
    correct_index: 0,
    time_limit_s: 20,
  },
  {
    prompt: "In the film 'Elf', what is the name of the human raised among Santa's elves?",
    options: ['Hermey', 'Buddy', 'Kringle', 'Tinsel'],
    correct_index: 1,
    time_limit_s: 20,
  },
  {
    prompt: 'Which spice is often pushed into an orange to make a festive pomander, or dropped into mulled wine?',
    options: ['Saffron', 'Cumin', 'Cloves', 'Paprika'],
    correct_index: 2,
    time_limit_s: 20,
  },
  {
    prompt: 'Christmas crackers, the paper tubes that go bang when pulled apart, were first made in which country?',
    options: ['Sweden', 'Germany', 'Canada', 'United Kingdom'],
    correct_index: 3,
    time_limit_s: 20,
  },
  {
    prompt: 'Which evergreen plant is traditionally hung overhead for a Christmas kiss?',
    options: ['Holly', 'Ivy', 'Mistletoe', 'Poinsettia'],
    correct_index: 2,
    time_limit_s: 20,
  },
  {
    prompt: "What is the name of the Grinch's loyal dog in 'How the Grinch Stole Christmas'?",
    options: ['Rex', 'Buddy', 'Rufus', 'Max'],
    correct_index: 3,
    time_limit_s: 20,
  },
]

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

// Points for one answer: 0 for no/wrong answer, else 5 + a 0-5 speed bonus (linear on time left).
export function quizPoints(answer, question) {
  if (!answer || !question) return 0
  if (answer.choice !== question.correct_index) return 0
  const limit = (question.time_limit_s || DEFAULT_TIME_LIMIT_S) * 1000
  const ms = isNum(answer.ms_taken) ? Math.min(Math.max(answer.ms_taken, 0), limit) : limit
  const remaining = limit - ms
  return CORRECT_POINTS + Math.round((MAX_SPEED_BONUS * remaining) / limit)
}

// Ids of the questions whose answers count towards standings for a given quiz_state row.
export function countedQuestionIds(state) {
  if (!state || !state.status || state.status === 'idle') return []
  const ids = Array.isArray(state.question_ids) ? state.question_ids : []
  const n = Math.max(0, Number(state.question_number) || 0)
  if (state.status === 'question') return ids.slice(0, Math.max(0, n - 1))
  if (state.status === 'reveal' || state.status === 'finished') return ids.slice(0, n)
  return []
}

const lookup = (byId, id) => (byId instanceof Map ? byId.get(id) : byId ? byId[id] : undefined)

// Admin view of one quiz run per TEAM: points are what the team's players scored (only players
// on a team count, matching what gets awarded to team_scores). Highest first, ranks as 1, 1, 3.
export function quizTeamStandings(answers, questionsById, countedIds, players = [], teams = []) {
  const counted = new Set(countedIds || [])
  const teamOfPlayer = new Map((players || []).map((p) => [p.id, p.team_id || null]))
  const byTeam = new Map((teams || []).map((t) => [t.id, { team_id: t.id, name: t.name, color: t.color, symbol: t.symbol, points: 0, correct: 0, answered: 0, rank: 0 }]))
  for (const a of answers || []) {
    if (!counted.has(a.question_id)) continue
    const q = lookup(questionsById, a.question_id)
    const entry = byTeam.get(teamOfPlayer.get(a.player_id))
    if (!q || !entry) continue
    entry.answered += 1
    if (a.choice === q.correct_index) entry.correct += 1
    entry.points += quizPoints(a, q)
  }
  const list = [...byTeam.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
  list.forEach((e, i) => {
    e.rank = i > 0 && list[i - 1].points === e.points ? list[i - 1].rank : i + 1
  })
  return list
}

// Individual leaderboard for ONE quiz run: one entry per player with at least one answer on a
// counted question. Points use quizPoints (the same numbers the quiz awards to scores).
export function quizStandings(answers, questionsById, countedIds, players = []) {
  const counted = new Set(countedIds || [])
  const playerById = new Map((players || []).map((p) => [p.id, p]))
  const byPlayer = new Map()
  for (const a of answers || []) {
    if (!counted.has(a.question_id)) continue
    const q = lookup(questionsById, a.question_id)
    if (!q) continue
    let entry = byPlayer.get(a.player_id)
    if (!entry) {
      const player = playerById.get(a.player_id) || null
      entry = { player_id: a.player_id, player, name: player?.name || 'Guest', points: 0, correct: 0, answered: 0, rank: 0 }
      byPlayer.set(a.player_id, entry)
    }
    entry.answered += 1
    if (a.choice === q.correct_index) entry.correct += 1
    entry.points += quizPoints(a, q)
  }
  const list = [...byPlayer.values()].sort(
    (a, b) => b.points - a.points || b.correct - a.correct || a.name.localeCompare(b.name),
  )
  // standard competition ranking on points: 1, 1, 3
  list.forEach((e, i) => {
    e.rank = i > 0 && list[i - 1].points === e.points ? list[i - 1].rank : i + 1
  })
  return list
}

// Kahoot-style story of the run so far, for the TV leaderboard between questions:
//   leaders   top 5 with rank movement since the previous question, points gained on the last one
//             and their current streak
//   streaks   players on 2+ correct in a row right now, longest first
//   dropped   players whose rank got worse on the last question, biggest fall first
//   stinkers  the worst runs (fewest points, most misses; an unanswered question counts as a miss),
//             never anyone in the top 3
//   darkHorses players climbing up from the bottom: they sat in the bottom half at some point,
//             have climbed at least 2 places from their lowest spot, and did not fall on the last
//             question. Biggest climb first.
//   bestStreak the longest run of correct answers anyone managed this quiz
// `byPlayer` has the same per-player numbers for every participant (phones show their own).
export function quizInsights(answers, questionsById, state, players = []) {
  const counted = countedQuestionIds(state)
  const now = quizStandings(answers, questionsById, counted, players)
  const empty = { leaders: [], streaks: [], dropped: [], stinkers: [], darkHorses: [], darkHorse: null, bestStreak: null, byPlayer: new Map(), counted: counted.length }
  if (counted.length === 0 || now.length === 0) return empty

  const prevRank = new Map()
  if (counted.length >= 2) {
    for (const s of quizStandings(answers, questionsById, counted.slice(0, -1), players)) prevRank.set(s.player_id, s.rank)
  }

  // lowest place each player has been in after any question so far (for the dark horses), and
  // whether that place was in the bottom half of the field at the time
  const worstRank = new Map()
  const fromBottom = new Set()
  for (let k = 1; k < counted.length; k++) {
    const step = quizStandings(answers, questionsById, counted.slice(0, k), players)
    const lastRank = step.length ? step[step.length - 1].rank : 0
    for (const e of step) {
      if (e.rank >= (worstRank.get(e.player_id) || 0)) worstRank.set(e.player_id, e.rank)
      if (step.length >= 3 && e.rank > lastRank / 2) fromBottom.add(e.player_id)
    }
  }

  // answers of this run on counted questions, by player then question
  const countedSet = new Set(counted)
  const given = new Map()
  for (const a of answers || []) {
    if (!countedSet.has(a.question_id)) continue
    if (!given.has(a.player_id)) given.set(a.player_id, new Map())
    given.get(a.player_id).set(a.question_id, a)
  }
  const lastId = counted[counted.length - 1]

  const byPlayer = new Map()
  for (const s of now) {
    const mine = given.get(s.player_id) || new Map()
    const right = (qid) => {
      const a = mine.get(qid)
      const q = lookup(questionsById, qid)
      return !!(a && q && a.choice === q.correct_index)
    }
    let streak = 0
    for (let i = counted.length - 1; i >= 0 && right(counted[i]); i--) streak++
    let best = 0
    let run = 0
    for (const qid of counted) {
      run = right(qid) ? run + 1 : 0
      best = Math.max(best, run)
    }
    const prev = prevRank.get(s.player_id)
    byPlayer.set(s.player_id, {
      ...s,
      streak,
      bestStreak: best,
      lastPoints: quizPoints(mine.get(lastId), lookup(questionsById, lastId)),
      // positive = climbed, negative = fell, null = no previous question to compare with
      move: prev ? prev - s.rank : null,
      misses: counted.length - s.correct,
      // places climbed since their lowest spot (0 = this is their lowest)
      climb: worstRank.has(s.player_id) ? Math.max(0, worstRank.get(s.player_id) - s.rank) : 0,
      worstRank: worstRank.get(s.player_id) || s.rank,
    })
  }

  const all = now.map((s) => byPlayer.get(s.player_id))
  const leaders = all.slice(0, 5)
  const streaks = all
    .filter((p) => p.streak >= 2)
    .sort((a, b) => b.streak - a.streak || a.rank - b.rank)
    .slice(0, 3)
  const dropped = all
    .filter((p) => p.move !== null && p.move < 0)
    .sort((a, b) => a.move - b.move || a.rank - b.rank)
    .slice(0, 3)
  const stinkers = all
    .filter((p) => p.rank > 3 && p.misses > 0)
    .sort((a, b) => a.points - b.points || b.misses - a.misses || b.rank - a.rank)
    .slice(0, 3)
  const darkHorses = all
    .filter((p) => fromBottom.has(p.player_id) && p.climb >= 2 && (p.move === null || p.move >= 0))
    .sort((a, b) => b.climb - a.climb || a.rank - b.rank)
    .slice(0, 3)
  const bestStreak = [...all].sort((a, b) => b.bestStreak - a.bestStreak || a.rank - b.rank)[0]
  return {
    leaders,
    streaks,
    dropped,
    stinkers,
    darkHorses,
    // the night's biggest climber from the bottom (for the finale)
    darkHorse: darkHorses[0] || null,
    bestStreak: bestStreak && bestStreak.bestStreak >= 2 ? bestStreak : null,
    byPlayer,
    counted: counted.length,
  }
}

// Players ranked by the total of their `scores` rows (the quiz is the only thing that writes
// them). Standard competition ranking; players with 0 points are left out.
export function rankScores(scoreRows, players = []) {
  const totals = new Map()
  for (const r of scoreRows || []) totals.set(r.player_id, (totals.get(r.player_id) || 0) + (Number(r.points) || 0))
  const list = (players || [])
    .map((p) => ({ player_id: p.id, player: p, name: p.name, points: totals.get(p.id) || 0, rank: 0 }))
    .filter((e) => e.points > 0)
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
  list.forEach((e, i) => {
    e.rank = i > 0 && list[i - 1].points === e.points ? list[i - 1].rank : i + 1
  })
  return list
}

// How many players picked each option of a question: [n0, n1, n2, n3].
export function optionCounts(answers, questionId) {
  const counts = [0, 0, 0, 0]
  for (const a of answers || []) {
    if (a.question_id === questionId && Number.isInteger(a.choice) && a.choice >= 0 && a.choice <= 3) counts[a.choice] += 1
  }
  return counts
}

// Unique per (run, question, player): scores and team_scores both have a unique index on award_key, so
// awarding the same answer twice is silently skipped.
export const awardKey = (runId, questionId, playerId) => `quiz:${runId}:${questionId}:${playerId}`
export const awardNote = (n) => `Sesh Quiz · Q${n}`

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

export function sortQuestions(list) {
  return [...(list || [])].sort(
    (a, b) =>
      cmp(a.position ?? 0, b.position ?? 0) ||
      cmp(a.created_at ?? '', b.created_at ?? '') ||
      cmp(a.id ?? '', b.id ?? ''),
  )
}

// Returns an error string, or null when the question is fine.
export function validateQuestion(q) {
  if (!q || typeof q !== 'object') return 'Question is missing.'
  const prompt = typeof q.prompt === 'string' ? q.prompt.trim() : ''
  if (!prompt) return 'Write the question first.'
  if (prompt.length > PROMPT_MAX) return `Question must be ${PROMPT_MAX} characters or fewer.`
  if (!Array.isArray(q.options) || q.options.length !== 4) return 'Add exactly 4 answer options.'
  for (let i = 0; i < 4; i++) {
    const o = typeof q.options[i] === 'string' ? q.options[i].trim() : ''
    if (!o) return `Option ${OPTION_LETTERS[i]} is empty.`
    if (o.length > OPTION_MAX) return `Option ${OPTION_LETTERS[i]} must be ${OPTION_MAX} characters or fewer.`
  }
  if (!Number.isInteger(q.correct_index) || q.correct_index < 0 || q.correct_index > 3) return 'Pick the correct answer.'
  const t = q.time_limit_s === undefined || q.time_limit_s === null ? DEFAULT_TIME_LIMIT_S : q.time_limit_s
  if (!Number.isInteger(t) || t < MIN_TIME_LIMIT_S || t > MAX_TIME_LIMIT_S) {
    return `Time limit must be between ${MIN_TIME_LIMIT_S} and ${MAX_TIME_LIMIT_S} seconds.`
  }
  return null
}

export function normalizeQuestion(q) {
  return {
    prompt: String(q?.prompt ?? '').trim(),
    options: (Array.isArray(q?.options) ? q.options : []).map((o) => String(o ?? '').trim()),
    correct_index: q?.correct_index,
    time_limit_s: q?.time_limit_s ?? DEFAULT_TIME_LIMIT_S,
  }
}

// One-line quiz status for the admin screens (summary comes from useQuiz).
export function quizStatusLine(q) {
  if (!q) return "Live trivia on every guest's phone."
  if (!q.available) return 'Not set up yet (run PART 4 of supabase/schema.sql)'
  const of = q.runQuestionCount || q.questionCount
  switch (q.status) {
    case 'question':
      return `Live · Question ${q.questionNumber} of ${of}`
    case 'reveal':
      return `Showing answer · Question ${q.questionNumber} of ${of}`
    case 'finished':
      return 'Finished'
    default:
      return `Ready · ${q.questionCount} questions`
  }
}
