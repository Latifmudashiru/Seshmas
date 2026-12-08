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

// Kahoot starter questions (general knowledge). supabase/schema.sql PART 12 (and
// supabase/part12_kahoot.sql) seed the exact same list into the 'kahoot' set: keep them in sync.
// Same shape as SEED_QUESTIONS. Used by the offline demo and the editor's "Load sample questions".
export const KAHOOT_SEED_QUESTIONS = [
  { prompt: "What is the capital city of Australia?", options: ["Sydney","Melbourne","Canberra","Perth"], correct_index: 2, time_limit_s: 15 },
  { prompt: "Which planet is known as the Red Planet?", options: ["Mars","Venus","Jupiter","Saturn"], correct_index: 0, time_limit_s: 15 },
  { prompt: "What is the official language of Brazil?", options: ["Spanish","French","Italian","Portuguese"], correct_index: 3, time_limit_s: 15 },
  { prompt: "Which fruit is the main ingredient in guacamole?", options: ["Lime","Avocado","Mango","Papaya"], correct_index: 1, time_limit_s: 15 },
  { prompt: "How many keys does a standard piano have?", options: ["76","80","88","92"], correct_index: 2, time_limit_s: 15 },
  { prompt: "Who played Jack Dawson in the 1997 film Titanic?", options: ["Leonardo DiCaprio","Brad Pitt","Tom Cruise","Matt Damon"], correct_index: 0, time_limit_s: 15 },
  { prompt: "What is the chemical symbol for iron?", options: ["Ir","In","Ni","Fe"], correct_index: 3, time_limit_s: 20 },
  { prompt: "In which year was the Treaty of Versailles signed?", options: ["1914","1919","1923","1945"], correct_index: 1, time_limit_s: 20 },
  { prompt: "In golf, what is a score of one stroke under par on a hole called?", options: ["Eagle","Bogey","Birdie","Albatross"], correct_index: 2, time_limit_s: 20 },
  { prompt: "Which author wrote the novel Pride and Prejudice?", options: ["Jane Austen","Charlotte Brontë","George Eliot","Mary Shelley"], correct_index: 0, time_limit_s: 20 },
  { prompt: "Who wrote the Beatles song Here Comes the Sun?", options: ["John Lennon","Paul McCartney","Ringo Starr","George Harrison"], correct_index: 3, time_limit_s: 20 },
  { prompt: "Which vitamin does the body make when bare skin is exposed to sunlight?", options: ["Vitamin C","Vitamin D","Vitamin A","Vitamin K"], correct_index: 1, time_limit_s: 20 },
  { prompt: "What is the capital city of Mongolia?", options: ["Ulaanbaatar","Astana","Bishkek","Tashkent"], correct_index: 0, time_limit_s: 20 },
  { prompt: "Which chemical element has atomic number 79?", options: ["Silver","Platinum","Gold","Mercury"], correct_index: 2, time_limit_s: 25 },
  { prompt: "In which year was the Battle of Hastings fought?", options: ["1055","1066","1087","1215"], correct_index: 1, time_limit_s: 25 },
  { prompt: "Which composer wrote the ballet The Rite of Spring, premiered in Paris in 1913?", options: ["Sergei Rachmaninoff","Maurice Ravel","Claude Debussy","Igor Stravinsky"], correct_index: 3, time_limit_s: 25 },
  { prompt: "Who directed the 1968 science fiction film 2001: A Space Odyssey?", options: ["Stanley Kubrick","Ridley Scott","Steven Spielberg","Andrei Tarkovsky"], correct_index: 0, time_limit_s: 25 },
  { prompt: "Which is the only letter of the alphabet that does not appear in any US state name?", options: ["Q","Z","X","J"], correct_index: 0, time_limit_s: 25 },
  { prompt: "What is the capital city of Burkina Faso?", options: ["Bamako","Ouagadougou","Niamey","Lomé"], correct_index: 1, time_limit_s: 25 },
  { prompt: "Which country hosted and won the first FIFA World Cup, in 1930?", options: ["Brazil","Italy","Argentina","Uruguay"], correct_index: 3, time_limit_s: 25 },
]

// The two question sets. 'sesh' is the Christmas Sesh Quiz, 'kahoot' is every player for themselves.
export const QUIZ_SET_SESH = 'sesh'
export const QUIZ_SET_KAHOOT = 'kahoot'
export const QUIZ_SETS = [QUIZ_SET_SESH, QUIZ_SET_KAHOOT]
export const QUIZ_SET_TITLES = { sesh: 'Sesh Quiz', kahoot: 'Kahoot' }

// Rows from before PART 12 have no quiz_set: they are Sesh Quiz.
export const setOf = (row) => (row && row.quiz_set) || QUIZ_SET_SESH
export const quizSetTitle = (set) => QUIZ_SET_TITLES[set] || QUIZ_SET_TITLES.sesh
export const inQuizSet = (list, set) => (list || []).filter((q) => setOf(q) === (set || QUIZ_SET_SESH))

// ---- Kahoot auto-advance ----
// A Kahoot run drives itself: when a question's time is up (or everybody has answered) it reveals,
// and KAHOOT_REVEAL_MS after the reveal it moves on to the next question (or finishes after the last
// one). Every time here is SERVER time: quiz_state.started_at is the moment the question opened, then
// the moment the reveal happened, both written with the server clock (see serverNowIso in quizActions).
export const KAHOOT_REVEAL_MS = 7000 // how long the reveal stays up: the TV shows the answer ~2.5 s, then the leaderboard
export const KAHOOT_ANSWER_GRACE_MS = 1000 // a little extra after the timer so late taps count
export const KAHOOT_ALL_ANSWERED_DELAY_MS = 700 // beat after the last answer so phones show "Answer locked"

// Auto-advance is on unless an admin paused it (rows from before PART 13 have no column: on).
export const autoAdvanceOn = (state) => !state || state.auto_advance !== false

// What a driver (an admin phone or the TV) should do next in a Kahoot run, and in how many ms:
// { step: 'reveal' | 'next', inMs } or null (nothing to do: not Kahoot, paused, idle, or finished).
// `serverNowMs` is the server-corrected clock. A missing started_at falls back to `fallbackStartMs`.
export function kahootAutoPlan({ state, question, answered, total, serverNowMs, fallbackStartMs = null }) {
  if (!state || setOf(state) !== QUIZ_SET_KAHOOT || !autoAdvanceOn(state)) return null
  const parsed = state.started_at ? Date.parse(state.started_at) : NaN
  const start = Number.isFinite(parsed) ? parsed : fallbackStartMs
  if (start == null) return null
  if (state.status === 'reveal') return { step: 'next', inMs: Math.max(0, start + KAHOOT_REVEAL_MS - serverNowMs) }
  if (state.status !== 'question') return null
  const limitMs = (Number(question?.time_limit_s) || DEFAULT_TIME_LIMIT_S) * 1000
  const byTimer = Math.max(0, start + limitMs + KAHOOT_ANSWER_GRACE_MS - serverNowMs)
  const everyone = total > 0 && answered >= total
  return { step: 'reveal', inMs: everyone ? Math.min(byTimer, KAHOOT_ALL_ANSWERED_DELAY_MS) : byTimer }
}

// Whole seconds until a Kahoot run moves on from the reveal, or null when it will not (not Kahoot,
// not a reveal, or paused).
export function kahootNextInSeconds(state, serverNowMs) {
  if (!state || state.status !== 'reveal' || setOf(state) !== QUIZ_SET_KAHOOT || !autoAdvanceOn(state)) return null
  const start = state.started_at ? Date.parse(state.started_at) : NaN
  if (!Number.isFinite(start)) return null
  return Math.max(0, Math.ceil((start + KAHOOT_REVEAL_MS - serverNowMs) / 1000))
}

// What the winning team of a Kahoot run gets: the same as a normal party round win. Round wins
// carry no fixed amount (the admin types it in per game), so this is the smallest point there is.
export const KAHOOT_TEAM_POINTS = 1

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

// Kahoot: ONE team point per run, written to team_scores when the run finishes.
export const kahootAwardKey = (runId, teamId) => `kahoot:${runId}:team:${teamId}`
export const KAHOOT_AWARD_NOTE = 'Kahoot — most high scorers'

// How many players count as "high scorers" out of `answered` players: the top third, rounded up,
// at least 3, never more than the number of players.
export function kahootHighScorerCount(answered) {
  const n = Math.max(0, Math.floor(Number(answered) || 0))
  return n === 0 ? 0 : Math.min(n, Math.max(3, Math.ceil(n / 3)))
}

// Who wins the Kahoot team point.
//   players    [{ id, name?, team_id? }] (anyone missing from here counts as having no team)
//   runTotals  every player who answered at least one question this run, with their run points:
//              a Map(player_id -> points), a plain { player_id: points } object, or [{ player_id, points }]
// High scorers = the top third (kahootHighScorerCount) of those players by run points. Everyone tied
// for a place inside the cut is in (standard competition ranking), and 0 points is never "high".
// Players without a team count when ranking but cannot win anything for a team. The team with the
// MOST high scorers wins; a tie goes to the higher combined run points of its high scorers; if that
// is tied too, all tied teams win. Pure: same input, same answer, so awarding it twice is harmless.
// Returns { answered, size, highScorers: [{ player_id, name, team_id, points, rank }],
//           teamTotals: [{ team_id, count, points }] (best first), winners: [{ team_id, count, points }] }
export function kahootTeamWinners(players, runTotals) {
  const byId = new Map((players || []).map((p) => [p.id, p]))
  let entries = []
  if (runTotals instanceof Map) entries = [...runTotals].map(([player_id, points]) => ({ player_id, points }))
  else if (Array.isArray(runTotals)) entries = runTotals.map((e) => ({ player_id: e.player_id ?? e.id, points: e.points }))
  else if (runTotals && typeof runTotals === 'object') entries = Object.entries(runTotals).map(([player_id, points]) => ({ player_id, points }))

  const ranked = entries
    .filter((e) => e.player_id != null)
    .map((e) => {
      const p = byId.get(e.player_id)
      return { player_id: e.player_id, name: p?.name || 'Guest', team_id: p?.team_id || null, points: Number(e.points) || 0, rank: 0 }
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name) || cmp(a.player_id, b.player_id))
  ranked.forEach((e, i) => {
    e.rank = i > 0 && ranked[i - 1].points === e.points ? ranked[i - 1].rank : i + 1
  })

  const size = kahootHighScorerCount(ranked.length)
  const highScorers = ranked.filter((e) => e.rank <= size && e.points > 0)

  const perTeam = new Map()
  for (const e of highScorers) {
    if (!e.team_id) continue
    const t = perTeam.get(e.team_id) || { team_id: e.team_id, count: 0, points: 0 }
    t.count += 1
    t.points += e.points
    perTeam.set(e.team_id, t)
  }
  const teamTotals = [...perTeam.values()].sort((a, b) => b.count - a.count || b.points - a.points || cmp(a.team_id, b.team_id))
  const best = teamTotals[0]
  const winners = best ? teamTotals.filter((t) => t.count === best.count && t.points === best.points) : []
  return { answered: ranked.length, size, highScorers, teamTotals, winners }
}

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
