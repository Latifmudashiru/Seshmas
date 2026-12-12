// Offline fake of the tiny slice of supabase-js that Seshmas uses, backed by localStorage.
// Same-tab listeners are fired directly; other tabs are notified via BroadcastChannel.
// It also mimics the bits of Postgres the app relies on: unique constraints, not-null/check/FK
// errors (with real SQLSTATE codes) and "on delete" cascades.
import { uuid } from './uuid.js'
import { GENERAL_SEED_QUESTIONS, QUIZ_SET_KAHOOT, QUIZ_TITLE, SEED_QUESTIONS, sortQuestions } from './quizLogic.js'
import { QUEST_SEED, isActiveStatus } from './questCatalogue.js'

const PREFIX = 'seshmas_demo_'
const PLAYER_KEY = 'seshmas_player_id'
const TABLES = [
  'players',
  'scores',
  'teams',
  'messages',
  'quiz_questions',
  'quiz_state',
  'quiz_answers',
  'games',
  'game_state',
  'game_rounds',
  'team_scores',
  'quests',
  'quest_settings',
  'quest_driver',
  'quest_assignments',
  'quest_photos',
  'quest_presence',
  'award_state',
  'award_votes',
]
const QUIZ_STATUSES = ['idle', 'question', 'reveal', 'finished']
const GAME_STATUSES = ['idle', 'countdown', 'live', 'results']
const TV_VIEWS = ['auto', 'lobby', 'teams', 'quiz', 'gallery']
// PART 14 (quests, gallery, awards) value lists: the same as the SQL check constraints
const QUEST_PHASES = ['free', 'game']
const QUEST_SETTING_PHASES = ['off', 'free', 'game']
const QUEST_KINDS = ['photo', 'video', 'done', 'shot', 'pick']
const QUEST_STATUSES = ['offered', 'accepted', 'completed', 'skipped', 'expired', 'cancelled']
const QUEST_SOURCES = ['auto', 'manual']
const AWARD_STATUSES = ['idle', 'open', 'ended']
const AWARD_STEPS = ['bars', 'podium']

// Demo-mode admin: whoever signs up with this username (case-insensitive) becomes an admin, so the
// admin side can be tried offline. Real deployments set players.is_admin in the database instead.
const DEMO_ADMIN_NAME = 'latif'

// The games seeded on first load: the owner's list in running order (same as the schema's PART 13).
const QUIZ_GAME = { title: QUIZ_TITLE, description: 'Trivia on every phone: every player for themselves', kind: 'quiz', quiz_set: QUIZ_SET_KAHOOT }
const OLD_QUIZ_TITLE = 'Kahoot' // the quiz game's name before it became Kahoot Sesh
const SEED_GAMES = [
  { title: 'Head, Shoulders, Knees, Toes, Cup', description: 'Sing, touch, then grab the cup before anyone else.', kind: 'party' },
  { title: 'Beer Pong', description: 'Sink the ball in their cups before they sink yours.', kind: 'party' },
  QUIZ_GAME,
  { title: 'Balloon Cup Blow-Off', description: 'Let the balloon fly and knock that cup off the table!', kind: 'party' },
  { title: 'Cup Tic-Tac-Toe', description: 'Three cups in a row wins. Outsmart the other team.', kind: 'party' },
  { title: 'Uno', description: 'Match the card, dodge the Draw 4 and shout UNO!', kind: 'party' },
  { title: "Don't Touch the Colour", description: "One colour is banned. Touch it and you're out.", kind: 'party' },
  { title: 'Musical Cups', description: 'Dance till the music stops, then grab a cup fast!', kind: 'party' },
]
// Games from earlier versions, removed by PART 13 (and by migrateGamesList here).
const RETIRED_TITLES = [
  'Beer Pong & Cup Flip',
  'The SeshMas Grand Finale',
  'Blind Christmas Drink Tasting',
  'Blind Holiday Drink Tasting',
  'Sesh Quiz',
  'Dance-Off & Musical Chairs',
]

const newGameState = (nowIso) => ({
  id: 1,
  status: 'idle',
  game_id: null,
  round_id: null,
  countdown_s: 10,
  started_at: null,
  tv_view: 'auto',
  next_game_at: null,
  version: 0,
  updated_at: nowIso,
})

// ---- storage (localStorage with an in-memory fallback) ----
const memory = {}

function load(table) {
  // memory[table] only exists when a save to localStorage failed (quota / blocked storage). It is
  // newer than whatever localStorage still holds, so it wins.
  let raw = memory[table] ?? null
  if (raw == null) {
    try {
      raw = localStorage.getItem(PREFIX + table)
    } catch {
      raw = null
    }
  }
  if (raw == null) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function save(table, rows) {
  const raw = JSON.stringify(rows)
  try {
    localStorage.setItem(PREFIX + table, raw)
    delete memory[table]
  } catch {
    memory[table] = raw
  }
}

const rowsOf = (table) => load(table) || []

// All keys of a Storage object (guarded: it may not exist, e.g. in Node).
function storageKeys(store) {
  const keys = []
  try {
    for (let i = 0; i < store.length; i++) keys.push(store.key(i))
  } catch {
    // ignore
  }
  return keys
}

// ---- fake file storage (supabase.storage) ----
// Every stored object is one data URL, all kept in a single localStorage entry. Photos are big, so a
// full or blocked localStorage must never fail an upload: the objects then live in memory for this
// session (storeCache is the working copy; `unsaved` marks that localStorage is behind it).
const STORAGE_KEY = 'seshmas_demo_storage'
let storeCache = null // { '<bucket>/<path>': dataUrl }
let unsaved = false

function loadStore() {
  if (storeCache) return storeCache
  let obj = null
  try {
    obj = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
  } catch {
    obj = null
  }
  storeCache = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}
  return storeCache
}

function saveStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(storeCache || {}))
    unsaved = false
  } catch {
    unsaved = true // quota / blocked storage: keep it in memory
  }
}

// another tab wrote the storage entry: re-read it next time (unless this tab holds newer, unsaved objects)
try {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && !unsaved) storeCache = null
  })
} catch {
  // not in a browser
}

function blobToDataUrlDemo(blob) {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
      reader.onerror = () => resolve('')
      reader.readAsDataURL(blob)
    } catch {
      resolve('')
    }
  })
}

const storageKey = (bucket, path) => `${bucket}/${String(path || '').replace(/^\/+/, '')}`

function storageBucket(bucket) {
  return {
    // same shape as supabase-js: { data: { path }, error }
    async upload(path, body, opts = {}) {
      const key = storageKey(bucket, path)
      if (key === `${bucket}/`) return { data: null, error: { message: 'Invalid path', statusCode: '400' } }
      const store = loadStore()
      if (key in store && !opts.upsert) {
        return { data: null, error: { message: 'The resource already exists', statusCode: '409' } }
      }
      let blob = body
      if (!(typeof Blob !== 'undefined' && body instanceof Blob)) blob = new Blob([body ?? ''], { type: opts.contentType || '' })
      else if (!body.type && opts.contentType) blob = new Blob([body], { type: opts.contentType })
      const dataUrl = await blobToDataUrlDemo(blob)
      if (!dataUrl) return { data: null, error: { message: 'Could not read the file', statusCode: '400' } }
      store[key] = dataUrl
      saveStore()
      return { data: { path: key.slice(bucket.length + 1), id: uuid(), fullPath: key }, error: null }
    },
    // synchronous, like supabase-js: the stored data URL itself (empty when nothing is stored)
    getPublicUrl(path) {
      return { data: { publicUrl: loadStore()[storageKey(bucket, path)] || '' } }
    },
    async remove(paths) {
      const store = loadStore()
      const gone = []
      for (const path of Array.isArray(paths) ? paths : [paths]) {
        const key = storageKey(bucket, path)
        if (key in store) {
          delete store[key]
          gone.push({ name: key.slice(bucket.length + 1), bucket_id: bucket })
        }
      }
      if (gone.length) saveStore()
      return { data: gone, error: null }
    },
    // the entries directly under a folder: files, and sub-folders (id null) like the real thing
    async list(prefix = '') {
      const base = storageKey(bucket, prefix).replace(/\/+$/, '') + '/'
      const seen = new Map()
      for (const key of Object.keys(loadStore())) {
        if (!key.startsWith(base)) continue
        const rest = key.slice(base.length)
        const head = rest.split('/')[0]
        if (!head || seen.has(head)) continue
        const isFile = !rest.includes('/')
        seen.set(head, { name: head, id: isFile ? key : null, metadata: isFile ? {} : null })
      }
      return { data: [...seen.values()], error: null }
    },
  }
}

export function resetDemo() {
  storeCache = null
  unsaved = false
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  for (const t of TABLES) {
    try {
      localStorage.removeItem(PREFIX + t)
    } catch {
      // ignore
    }
    delete memory[t]
  }
  try {
    localStorage.removeItem(PLAYER_KEY)
    // per-conversation "last read" markers written by the Chats UI
    for (const k of storageKeys(localStorage)) if (k.startsWith('seshmas_read_')) localStorage.removeItem(k)
  } catch {
    // ignore
  }
  try {
    // per-tab quiz bookkeeping written by the quiz UI
    for (const k of storageKeys(sessionStorage)) if (k.startsWith('seshmas_quiz_')) sessionStorage.removeItem(k)
  } catch {
    // ignore
  }
}

// ---- seed data (only when demo storage is empty) ----
// No fake guests: the demo starts empty and everyone who joins is real. Teams are the real team
// definitions and are created by ensureTables().
function seed() {
  if (load('players') !== null) return
  save('players', [])
  save('scores', [])
  save('messages', [])
}

// One-time clean-up of the fake guests (Ama, Jordan, Priya, Tolu, Sam) that older demo builds seeded.
const LEGACY_SEED = new Set(['ama:ama.okoro', 'jordan:jordanmakes', 'priya:priya.patel', 'tolu:tolu_b', 'sam:'])
function purgeLegacySeed() {
  const players = load('players')
  if (!Array.isArray(players) || !players.length) return
  const isFake = (p) => LEGACY_SEED.has(String(p.name).toLowerCase() + ':' + (p.instagram || '')) && p.snapchat !== undefined
  const fake = players.filter(isFake)
  if (!fake.length) return
  const gone = new Set(fake.map((p) => p.id))
  save('players', players.filter((p) => !gone.has(p.id)))
  save('scores', rowsOf('scores').filter((s) => !gone.has(s.player_id)))
  save(
    'teams',
    rowsOf('teams').map((t) => ({
      ...t,
      drinker_id: gone.has(t.drinker_id) ? null : t.drinker_id,
      drinker2_id: gone.has(t.drinker2_id) ? null : (t.drinker2_id ?? null),
    })),
  )
}

// Old demo storage gets the owner's games list, like PART 13 does for the database: the old quiz
// game 'Kahoot' is renamed 'Kahoot Sesh' (it keeps its row and id), the retired games (Sesh Quiz and
// the other old ones) are deleted, and, only the first time (while the first new game is missing),
// the new games are added and put in order. Later runs never undo what an admin changed.
function migrateGamesList(now) {
  const games = load('games')
  if (!Array.isArray(games)) return
  let out = games.map((g) => ({ ...g }))
  const byTitle = (t) => out.find((g) => g.title === t)
  let changed = false

  const old = byTitle(OLD_QUIZ_TITLE)
  if (old && !byTitle(QUIZ_GAME.title)) {
    old.title = QUIZ_GAME.title
    old.description = QUIZ_GAME.description
    old.kind = 'quiz'
    old.quiz_set = QUIZ_SET_KAHOOT
    changed = true
  }

  if (!byTitle(SEED_GAMES[0].title)) {
    SEED_GAMES.forEach((g, i) => {
      let row = byTitle(g.title)
      if (!row) {
        row = {
          id: uuid(),
          title: g.title,
          description: g.description,
          kind: g.kind,
          quiz_set: g.quiz_set ?? null,
          created_at: new Date(now + i).toISOString(),
        }
        out.push(row)
      }
      row.position = i
      row.active = true
    })
    changed = true
  }

  const gone = new Set(out.filter((g) => RETIRED_TITLES.includes(g.title)).map((g) => g.id))
  if (gone.size) {
    out = out.filter((g) => !gone.has(g.id))
    // what "on delete set null" does in Postgres
    save('game_rounds', (load('game_rounds') || []).map((r) => (gone.has(r.game_id) ? { ...r, game_id: null } : r)))
    save('game_state', (load('game_state') || []).map((r) => (gone.has(r.game_id) ? { ...r, game_id: null } : r)))
    changed = true
  }

  if (changed) save('games', out)
}

// Runs on every load: makes sure tables added in later versions exist (old demo storage keeps
// working) and backfills new columns.
function ensureTables() {
  const now = Date.now()

  // No seeded teams: the admin creates them in the app. Only backfill columns on old rows.
  const teams = load('teams')
  if (teams === null) {
    save('teams', [])
  } else {
    let changed = false
    const fixed = teams.map((t) => {
      const out = { ...t }
      for (const [col, val] of [['tagline', null], ['color', null], ['max_members', 6], ['drinker_id', null], ['drinker2_id', null]]) {
        if (out[col] === undefined) {
          out[col] = val
          changed = true
        }
      }
      return out
    })
    if (changed) save('teams', fixed)
  }

  // Only seed when the table has never existed: an emptied [] stays empty.
  const seedRows = (list, offset) =>
    list.map((q, i) => ({
      id: uuid(),
      quiz_set: QUIZ_SET_KAHOOT,
      position: i,
      prompt: q.prompt,
      options: [...q.options],
      correct_index: q.correct_index,
      time_limit_s: q.time_limit_s,
      created_at: new Date(now + offset + i).toISOString(),
    }))
  // One set: the 20 general-knowledge questions (positions 0-19), then the 15 Christmas ones (20-34).
  const existingQuestions = load('quiz_questions')
  if (existingQuestions === null) {
    save('quiz_questions', seedRows(SEED_QUESTIONS, 0))
  } else if (existingQuestions.some((q) => q.quiz_set !== QUIZ_SET_KAHOOT)) {
    // old storage (no quiz_set, or the 'sesh' set): those questions move into the one set, after the
    // general-knowledge ones (which are added if this storage never had them), like PART 13 does
    const own = existingQuestions.filter((q) => q.quiz_set === QUIZ_SET_KAHOOT)
    const moving = sortQuestions(existingQuestions.filter((q) => q.quiz_set !== QUIZ_SET_KAHOOT))
    const base = own.length ? own : seedRows(GENERAL_SEED_QUESTIONS, 1000)
    const start = base.reduce((m, q) => Math.max(m, q.position ?? 0), -1) + 1
    save('quiz_questions', [...base, ...moving.map((q, i) => ({ ...q, quiz_set: QUIZ_SET_KAHOOT, position: start + i }))])
  }

  const qs = load('quiz_state')
  if (!qs || !qs.length) {
    save('quiz_state', [
      {
        id: 1,
        status: 'idle',
        run_id: null,
        question_ids: [],
        question_number: 0,
        current_question_id: null,
        started_at: null,
        quiz_set: QUIZ_SET_KAHOOT,
        auto_advance: true,
        version: 0,
        updated_at: new Date(now).toISOString(),
      },
    ])
  } else if (qs.some((r) => r.quiz_set !== QUIZ_SET_KAHOOT || r.auto_advance === undefined)) {
    // quiz_set (everything is the one set) and auto_advance (new columns): backfill
    save('quiz_state', qs.map((r) => ({ ...r, quiz_set: QUIZ_SET_KAHOOT, auto_advance: r.auto_advance === undefined ? true : r.auto_advance })))
  }

  if (load('quiz_answers') === null) save('quiz_answers', [])
  if (load('messages') === null) save('messages', [])

  purgeLegacySeed()

  // players.is_admin (new column): backfill old rows
  const players = load('players')
  if (Array.isArray(players) && players.some((p) => p.is_admin === undefined)) {
    save('players', players.map((p) => (p.is_admin === undefined ? { ...p, is_admin: false } : p)))
  }

  if (load('games') === null) {
    save(
      'games',
      SEED_GAMES.map((g, i) => ({
        id: uuid(),
        position: i,
        title: g.title,
        description: g.description,
        kind: g.kind,
        quiz_set: g.quiz_set ?? null,
        active: true,
        created_at: new Date(now + i).toISOString(),
      })),
    )
  } else {
    // games.quiz_set (new column): backfill, then the games list of PART 13
    const games = load('games')
    if (games.some((g) => g.quiz_set === undefined)) {
      save('games', games.map((g) => (g.quiz_set !== undefined ? g : { ...g, quiz_set: g.kind === 'quiz' ? QUIZ_SET_KAHOOT : null })))
    }
    migrateGamesList(now)
  }
  const gs = load('game_state')
  if (!gs || !gs.length) save('game_state', [newGameState(new Date(now).toISOString())])
  else if (gs.some((r) => r.tv_view === undefined)) save('game_state', gs.map((r) => (r.tv_view === undefined ? { ...r, tv_view: 'auto' } : r)))
  if (load('game_rounds') === null) save('game_rounds', [])
  if (load('team_scores') === null) save('team_scores', [])

  // PART 14: quests, the photos taken for them, the awards show. The single rows exist from the
  // start (like the SQL's `insert ... on conflict do nothing`); an emptied list stays empty.
  if (load('quests') === null) {
    save(
      'quests',
      QUEST_SEED.map((s, i) => ({
        ...rowDefaults('quests'),
        ...s,
        id: uuid(),
        active: true,
        created_at: new Date(now + i).toISOString(),
      })),
    )
  }
  for (const name of ['quest_settings', 'quest_driver', 'award_state']) {
    const rows = load(name)
    if (!rows || !rows.length) save(name, [rowDefaults(name)])
  }
  for (const name of ['quest_assignments', 'quest_photos', 'quest_presence', 'award_votes']) {
    if (load(name) === null) save(name, [])
  }
}

// Exported so tests can re-seed after resetDemo().
export function seedDemo() {
  seed()
  ensureTables()
}

// ---- change notification ----
const listeners = new Set() // { table, cb }
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('seshmas_demo') : null

function fire(table) {
  for (const l of [...listeners]) {
    if (l.table !== table) continue
    try {
      l.cb({ eventType: '*', schema: 'public', table })
    } catch (e) {
      // a throwing subscriber must not break the write that triggered it (or the other subscribers)
      console.error('demo client: realtime callback failed', e)
    }
  }
}

function notify(table) {
  fire(table)
  try {
    bc?.postMessage({ table })
  } catch {
    // ignore
  }
}

if (bc) {
  bc.onmessage = (e) => {
    if (e.data && e.data.table) fire(e.data.table)
  }
}

// ---- Postgres-ish constraints ----
const pgError = (code, message) => ({ code, message })

// Column defaults applied on insert (what the SQL `default`s would do).
function rowDefaults(table) {
  const now = new Date().toISOString()
  switch (table) {
    case 'teams':
      return { id: uuid(), created_at: now, max_members: 6, drinker_id: null, drinker2_id: null, tagline: null, color: null }
    case 'players':
      return { id: uuid(), created_at: now, team_id: null, is_admin: false }
    case 'scores':
      return { id: uuid(), created_at: now, note: null, award_key: null }
    case 'quiz_questions':
      return { id: uuid(), created_at: now, position: 0, time_limit_s: 20, quiz_set: QUIZ_SET_KAHOOT }
    case 'quiz_state':
      return {
        id: 1,
        status: 'idle',
        run_id: null,
        question_ids: [],
        question_number: 0,
        current_question_id: null,
        started_at: null,
        quiz_set: QUIZ_SET_KAHOOT,
        auto_advance: true,
        version: 0,
        updated_at: now,
      }
    case 'games':
      return { id: uuid(), created_at: now, position: 0, description: null, kind: 'party', quiz_set: null, active: true }
    case 'game_state':
      return newGameState(now)
    case 'game_rounds':
      return {
        id: uuid(),
        created_at: now,
        game_id: null,
        winner_team_id: null,
        loser_team_id: null,
        pick_count: 0,
        picked_player_ids: [],
        started_at: null,
        ended_at: null,
      }
    case 'team_scores':
      return { id: uuid(), created_at: now, round_id: null, note: null, award_key: null }
    case 'quests':
      return {
        id: uuid(),
        created_at: now,
        title_lemon: null,
        label: '',
        instructions: '',
        needs_target: false,
        duo: false,
        points: 5,
        partner_points: 0,
        team_points: 0,
        team_points_per_photo: 0,
        max_photos: 1,
        time_limit_s: null,
        active: true,
        position: 0,
      }
    case 'quest_settings':
      return {
        id: 1,
        phase: 'off',
        started_at: null,
        photo_budget: 300,
        player_photo_cap: 8,
        max_offers_per_min: 4,
        accept_window_s: 300,
        complete_window_s: 600,
        pace: 1,
        updated_at: now,
      }
    case 'quest_driver':
      return { id: 1, lease_owner: null, lease_until: null, pauses: [], version: 0, updated_at: now }
    case 'quest_assignments':
      return {
        id: uuid(),
        created_at: now,
        quest_id: null,
        quest_code: null,
        phase: 'free',
        title_lemon: null,
        label: '',
        instructions: '',
        partner_id: null,
        partner_notified: false,
        team_id: null,
        status: 'offered',
        source: 'auto',
        seq: 1,
        offered_at: now,
        accepted_at: null,
        accepted_by: null,
        deadline_at: null,
        resolved_at: null,
        completed_by: null,
        skipped_by: null,
        picked_player_id: null,
        points: 0,
        partner_points: 0,
        team_points: 0,
        team_points_per_photo: 0,
        max_photos: 1,
        time_limit_s: null,
        photo_count: 0,
      }
    case 'quest_photos':
      return {
        id: uuid(),
        created_at: now,
        assignment_id: null,
        quest_id: null,
        uploader_id: null,
        player_id: null,
        partner_id: null,
        thumb_path: null,
        thumb_url: null,
        caption: '',
        width: null,
        height: null,
        hidden: false,
      }
    case 'quest_presence':
      return { last_seen: now } // the primary key is player_id: there is no id column
    case 'award_state':
      return { id: 1, status: 'idle', slide: 0, step: 'bars', started_at: null, ended_at: null, version: 0, updated_at: now }
    case 'award_votes':
      return { id: uuid(), created_at: now, updated_at: now, target_id: null, value: null }
    default:
      return { id: uuid(), created_at: now }
  }
}

// Unique constraints besides the primary key `id`. NULLs never conflict.
const UNIQUE = {
  teams: [['name']],
  scores: [['award_key']],
  team_scores: [['award_key']],
  quiz_answers: [['run_id', 'question_id', 'player_id']],
  games: [['title']],
  quests: [['code']],
  award_votes: [['vote_key']],
}
// tables whose primary key is not `id`
const PRIMARY_KEY = { quest_presence: 'player_id' }
const pkOf = (table) => PRIMARY_KEY[table] || 'id'

const constraintsOf = (table) => [[pkOf(table)], ...(UNIQUE[table] || [])]
const constraintName = (table, cols) => (cols.length === 1 && cols[0] === pkOf(table) ? `${table}_pkey` : `${table}_${cols.join('_')}_key`)

// Do all columns match, and none of them is null? (How unique constraints compare rows.)
const sameKey = (cols, a, b) => cols.every((c) => a[c] != null && a[c] === b[c])

function uniqueViolation(table, row, others, onlyCols = null) {
  for (const cols of constraintsOf(table)) {
    if (onlyCols && !cols.some((c) => onlyCols.includes(c))) continue
    if (others.some((o) => sameKey(cols, row, o))) {
      return pgError('23505', `duplicate key value violates unique constraint "${constraintName(table, cols)}"`)
    }
  }
  // the partial unique index quest_assignments_one_active: one offered/accepted quest per guest
  if (
    table === 'quest_assignments' &&
    isActiveStatus(row.status) &&
    (!onlyCols || onlyCols.includes('status') || onlyCols.includes('player_id')) &&
    others.some((o) => o.player_id != null && o.player_id === row.player_id && isActiveStatus(o.status))
  ) {
    return pgError('23505', 'duplicate key value violates unique constraint "quest_assignments_one_active"')
  }
  return null
}

const isInt = (v) => Number.isInteger(v)

// Not-null / check / foreign-key checks for one row. Returns a pg-style error or null.
function checkRow(table, row, isInsert) {
  const notNull = (what) => pgError('23502', `null value in ${what} violates not-null constraint`)
  const check = (name) => pgError('23514', `new row for relation "${table}" violates check constraint "${table}_${name}_check"`)
  const fk = (col) => pgError('23503', `insert or update on table "${table}" violates foreign key constraint "${table}_${col}_fkey"`)

  if (table === 'teams') {
    if (isInsert ? !row.name : row.name == null) return notNull('column "name"')
  } else if (table === 'players') {
    if (isInsert ? !row.name : row.name == null) return notNull('column "name"')
  } else if (table === 'scores') {
    if (row.player_id == null || row.points == null) return notNull('a required column of "scores"')
  } else if (table === 'messages') {
    const body = typeof row.body === 'string' ? row.body : ''
    if (!row.sender_id || !row.recipient_id) return notNull('a required column of "messages"')
    if (body.length < 1 || body.length > 1000) return check('body')
    const players = rowsOf('players')
    if (!players.some((p) => p.id === row.sender_id) || !players.some((p) => p.id === row.recipient_id)) {
      return pgError('23503', 'insert or update on table "messages" violates foreign key constraint')
    }
  } else if (table === 'quiz_questions') {
    if (typeof row.prompt !== 'string' || !row.prompt.trim()) return check('prompt')
    if (!Array.isArray(row.options) || row.options.length !== 4) return check('options')
    if (!isInt(row.correct_index) || row.correct_index < 0 || row.correct_index > 3) return check('correct_index')
    if (!isInt(row.time_limit_s) || row.time_limit_s < 5 || row.time_limit_s > 120) return check('time_limit_s')
  } else if (table === 'quiz_state') {
    if (!QUIZ_STATUSES.includes(row.status)) return check('status')
  } else if (table === 'quiz_answers') {
    for (const col of ['run_id', 'question_id', 'player_id']) {
      if (row[col] == null) return notNull(`column "${col}"`)
    }
    if (!isInt(row.choice) || row.choice < 0 || row.choice > 3) return check('choice')
    if (!isInt(row.ms_taken) || row.ms_taken < 0) return check('ms_taken')
    if (!rowsOf('players').some((p) => p.id === row.player_id)) return fk('player_id')
    if (!rowsOf('quiz_questions').some((q) => q.id === row.question_id)) return fk('question_id')
  } else if (table === 'games') {
    const title = typeof row.title === 'string' ? row.title : ''
    if (title.length < 1 || title.length > 80) return check('title')
    if (row.kind !== 'party' && row.kind !== 'quiz') return check('kind')
  } else if (table === 'game_state') {
    if (!GAME_STATUSES.includes(row.status)) return check('status')
    if (!isInt(row.countdown_s) || row.countdown_s < 3 || row.countdown_s > 60) return check('countdown_s')
    if (!TV_VIEWS.includes(row.tv_view)) return check('tv_view')
    if (row.game_id != null && !rowsOf('games').some((g) => g.id === row.game_id)) return fk('game_id')
  } else if (table === 'game_rounds') {
    if (typeof row.game_title !== 'string' || !row.game_title) return notNull('column "game_title"')
  } else if (table === 'team_scores') {
    if (row.team_id == null || row.points == null) return notNull('a required column of "team_scores"')
    if (!rowsOf('teams').some((t) => t.id === row.team_id)) return fk('team_id')
  } else if (table === 'quests') {
    if (!isInt(row.code)) return notNull('column "code"')
    if (typeof row.title !== 'string' || !row.title) return notNull('column "title"')
    if (!QUEST_PHASES.includes(row.phase)) return check('phase')
    if (!QUEST_KINDS.includes(row.kind)) return check('kind')
  } else if (table === 'quest_settings') {
    if (row.id !== 1) return check('id')
    if (!QUEST_SETTING_PHASES.includes(row.phase)) return check('phase')
  } else if (table === 'quest_driver') {
    if (row.id !== 1) return check('id')
  } else if (table === 'quest_assignments') {
    if (row.player_id == null) return notNull('column "player_id"')
    if (row.expires_at == null) return notNull('column "expires_at"')
    if (typeof row.title !== 'string' || !row.title) return notNull('column "title"')
    if (!QUEST_PHASES.includes(row.phase)) return check('phase')
    if (!QUEST_KINDS.includes(row.kind)) return check('kind')
    if (!QUEST_STATUSES.includes(row.status)) return check('status')
    if (!QUEST_SOURCES.includes(row.source)) return check('source')
    const refs = [
      ['quest_id', 'quests'],
      ['player_id', 'players'],
      ['partner_id', 'players'],
      ['team_id', 'teams'],
      ['accepted_by', 'players'],
      ['completed_by', 'players'],
      ['skipped_by', 'players'],
      ['picked_player_id', 'players'],
    ]
    for (const [col, ref] of refs) {
      if (row[col] != null && !rowsOf(ref).some((r) => r.id === row[col])) return fk(col)
    }
  } else if (table === 'quest_photos') {
    if (typeof row.path !== 'string' || !row.path) return notNull('column "path"')
    if (typeof row.url !== 'string' || !row.url) return notNull('column "url"')
    const refs = [
      ['assignment_id', 'quest_assignments'],
      ['quest_id', 'quests'],
      ['uploader_id', 'players'],
      ['player_id', 'players'],
      ['partner_id', 'players'],
    ]
    for (const [col, ref] of refs) {
      if (row[col] != null && !rowsOf(ref).some((r) => r.id === row[col])) return fk(col)
    }
  } else if (table === 'quest_presence') {
    if (row.player_id == null) return notNull('column "player_id"')
    if (!rowsOf('players').some((p) => p.id === row.player_id)) return fk('player_id')
  } else if (table === 'award_state') {
    if (row.id !== 1) return check('id')
    if (!AWARD_STATUSES.includes(row.status)) return check('status')
    if (!AWARD_STEPS.includes(row.step)) return check('step')
  } else if (table === 'award_votes') {
    for (const col of ['vote_key', 'voter_id', 'question']) {
      if (row[col] == null || row[col] === '') return notNull(`column "${col}"`)
    }
    if (row.value != null && (!isInt(row.value) || row.value < 1 || row.value > 10)) return check('value')
    if (row.target_id != null && row.target_id === row.voter_id) return check('no_self_vote')
    const players = rowsOf('players')
    if (!players.some((p) => p.id === row.voter_id)) return fk('voter_id')
    if (row.target_id != null && !players.some((p) => p.id === row.target_id)) return fk('target_id')
  }
  return null
}

// ---- delete cascades (mirror the SQL "on delete" rules) ----
// "on delete set null": those columns become null where they point at a deleted row.
function nullRefs(name, cols, gone) {
  const rows = rowsOf(name)
  let changed = false
  const fixed = rows.map((r) => {
    let out = r
    for (const c of cols) {
      if (r[c] != null && gone.has(r[c])) {
        if (out === r) out = { ...r }
        out[c] = null
        changed = true
      }
    }
    return out
  })
  if (changed) {
    save(name, fixed)
    notify(name)
  }
}

// "on delete cascade": the rows matching `doomed` go away, and their own dependants with them.
function dropRows(name, doomed) {
  const rows = rowsOf(name)
  const removed = rows.filter(doomed)
  if (!removed.length) return
  save(name, rows.filter((r) => !doomed(r)))
  notify(name)
  cascadeAfterDelete(name, removed)
}

function cascadeAfterDelete(table, removed) {
  if (!removed.length) return
  const gone = new Set(removed.map((r) => r.id))

  if (table === 'players') {
    const msgs = rowsOf('messages')
    const keptMsgs = msgs.filter((m) => !gone.has(m.sender_id) && !gone.has(m.recipient_id))
    if (keptMsgs.length !== msgs.length) {
      save('messages', keptMsgs)
      notify('messages')
    }
    const scores = rowsOf('scores')
    const keptScores = scores.filter((s) => !gone.has(s.player_id))
    if (keptScores.length !== scores.length) {
      save('scores', keptScores)
      notify('scores')
    }
    const answers = rowsOf('quiz_answers')
    const keptAnswers = answers.filter((a) => !gone.has(a.player_id))
    if (keptAnswers.length !== answers.length) {
      save('quiz_answers', keptAnswers)
      notify('quiz_answers')
    }
    const teams = rowsOf('teams')
    let teamsChanged = false
    const fixedTeams = teams.map((t) => {
      if ((t.drinker_id != null && gone.has(t.drinker_id)) || (t.drinker2_id != null && gone.has(t.drinker2_id))) {
        teamsChanged = true
        return {
          ...t,
          drinker_id: gone.has(t.drinker_id) ? null : t.drinker_id,
          drinker2_id: gone.has(t.drinker2_id) ? null : t.drinker2_id,
        }
      }
      return t
    })
    if (teamsChanged) {
      save('teams', fixedTeams)
      notify('teams')
    }
    // PART 14: their quests go; they vanish from other guests' quests, photos and awards votes
    dropRows('quest_assignments', (a) => gone.has(a.player_id))
    nullRefs('quest_assignments', ['partner_id', 'accepted_by', 'completed_by', 'skipped_by', 'picked_player_id'], gone)
    nullRefs('quest_photos', ['uploader_id', 'player_id', 'partner_id'], gone)
    dropRows('quest_presence', (r) => gone.has(r.player_id))
    dropRows('award_votes', (v) => gone.has(v.voter_id) || gone.has(v.target_id))
  } else if (table === 'teams') {
    nullRefs('quest_assignments', ['team_id'], gone)
    const ts = rowsOf('team_scores')
    const keptTs = ts.filter((r) => !gone.has(r.team_id))
    if (keptTs.length !== ts.length) {
      save('team_scores', keptTs)
      notify('team_scores')
    }
    const rounds = rowsOf('game_rounds')
    let roundsChanged = false
    const fixedRounds = rounds.map((r) => {
      if (gone.has(r.winner_team_id) || gone.has(r.loser_team_id)) {
        roundsChanged = true
        return {
          ...r,
          winner_team_id: gone.has(r.winner_team_id) ? null : r.winner_team_id,
          loser_team_id: gone.has(r.loser_team_id) ? null : r.loser_team_id,
        }
      }
      return r
    })
    if (roundsChanged) {
      save('game_rounds', fixedRounds)
      notify('game_rounds')
    }
    const players = rowsOf('players')
    let changed = false
    const fixed = players.map((p) => {
      if (p.team_id != null && gone.has(p.team_id)) {
        changed = true
        return { ...p, team_id: null }
      }
      return p
    })
    if (changed) {
      save('players', fixed)
      notify('players')
    }
  } else if (table === 'games') {
    for (const name of ['game_state', 'game_rounds']) {
      const rows = rowsOf(name)
      let changed = false
      const fixed = rows.map((r) => {
        if (r.game_id != null && gone.has(r.game_id)) {
          changed = true
          return { ...r, game_id: null }
        }
        return r
      })
      if (changed) {
        save(name, fixed)
        notify(name)
      }
    }
  } else if (table === 'game_rounds') {
    const ts = rowsOf('team_scores')
    let changed = false
    const fixed = ts.map((r) => {
      if (r.round_id != null && gone.has(r.round_id)) {
        changed = true
        return { ...r, round_id: null }
      }
      return r
    })
    if (changed) {
      save('team_scores', fixed)
      notify('team_scores')
    }
  } else if (table === 'quests') {
    nullRefs('quest_assignments', ['quest_id'], gone)
    nullRefs('quest_photos', ['quest_id'], gone)
  } else if (table === 'quest_assignments') {
    nullRefs('quest_photos', ['assignment_id'], gone)
  } else if (table === 'quiz_questions') {
    const answers = rowsOf('quiz_answers')
    const keptAnswers = answers.filter((a) => !gone.has(a.question_id))
    if (keptAnswers.length !== answers.length) {
      save('quiz_answers', keptAnswers)
      notify('quiz_answers')
    }
    const state = rowsOf('quiz_state')
    let stateChanged = false
    const fixedState = state.map((s) => {
      if (s.current_question_id != null && gone.has(s.current_question_id)) {
        stateChanged = true
        return { ...s, current_question_id: null }
      }
      return s
    })
    if (stateChanged) {
      save('quiz_state', fixedState)
      notify('quiz_state')
    }
  }
}

// ---- query builder (thenable, lazy like postgrest-js) ----
const pick = (row, cols) => {
  if (!cols || cols === '*') return { ...row }
  const out = {}
  for (const c of cols.split(',').map((s) => s.trim()).filter(Boolean)) out[c] = row[c]
  return out
}

function compare(a, b) {
  if (a == null && b == null) return 0
  if (a == null) return -1
  if (b == null) return 1
  return a < b ? -1 : a > b ? 1 : 0
}

// Drop undefined values, like JSON serialisation would.
const clean = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => v !== undefined))

class Builder {
  constructor(table) {
    this.table = table
    this.action = 'select'
    this.cols = '*'
    this.payload = null
    this.filters = []
    this.orders = []
    this.limitN = null
    this.mode = 'many' // 'many' | 'single' | 'maybeSingle'
    this.returning = true // select() after insert/update/upsert/delete asks for rows back
    this.upsertOpts = { onConflict: 'id', ignoreDuplicates: false }
  }

  select(cols = '*') {
    this.cols = cols
    if (this.action !== 'select') this.returning = true
    return this
  }

  insert(payload) {
    this.action = 'insert'
    this.payload = payload
    this.returning = false
    return this
  }

  update(payload) {
    this.action = 'update'
    this.payload = payload
    this.returning = false
    return this
  }

  upsert(payload, { onConflict = 'id', ignoreDuplicates = false } = {}) {
    this.action = 'upsert'
    this.payload = payload
    this.upsertOpts = { onConflict, ignoreDuplicates }
    this.returning = false
    return this
  }

  delete() {
    this.action = 'delete'
    this.returning = false
    return this
  }

  eq(col, val) {
    this.filters.push((r) => r[col] === val)
    return this
  }

  neq(col, val) {
    // SQL semantics: NULL <> x is not true, so null columns never match
    this.filters.push((r) => r[col] != null && r[col] !== val)
    return this
  }

  in(col, vals) {
    this.filters.push((r) => vals.includes(r[col]))
    return this
  }

  // Case-insensitive LIKE: % = any run, _ = one char, backslash escapes.
  ilike(col, pattern) {
    let src = ''
    for (let i = 0; i < pattern.length; i++) {
      const ch = pattern[i]
      if (ch === '\\' && i + 1 < pattern.length) src += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      else if (ch === '%') src += '.*'
      else if (ch === '_') src += '.'
      else src += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
    const re = new RegExp(`^${src}$`, 'is')
    this.filters.push((r) => r[col] != null && re.test(String(r[col])))
    return this
  }

  is(col, val) {
    if (val === null) this.filters.push((r) => r[col] == null)
    else this.filters.push((r) => r[col] === val)
    return this
  }

  gt(col, val) {
    this.filters.push((r) => r[col] != null && r[col] > val)
    return this
  }

  gte(col, val) {
    this.filters.push((r) => r[col] != null && r[col] >= val)
    return this
  }

  lt(col, val) {
    this.filters.push((r) => r[col] != null && r[col] < val)
    return this
  }

  lte(col, val) {
    this.filters.push((r) => r[col] != null && r[col] <= val)
    return this
  }

  limit(n) {
    this.limitN = n
    return this
  }

  not(col, op, val) {
    if (op === 'is') this.filters.push((r) => (val === null ? r[col] != null : r[col] !== val))
    else if (op === 'eq') this.filters.push((r) => r[col] !== val)
    else throw new Error(`demo client: not(${op}) is not supported`)
    return this
  }

  // Several order() calls are tie-breakers, applied in call order (like postgrest-js).
  order(col, { ascending = true } = {}) {
    this.orders.push({ col, ascending })
    return this
  }

  single() {
    this.mode = 'single'
    return this
  }

  maybeSingle() {
    this.mode = 'maybeSingle'
    return this
  }

  async run() {
    const { table } = this
    if (!TABLES.includes(table)) return { data: null, error: { message: `Unknown table "${table}"` } }
    const all = rowsOf(table)
    const match = (r) => this.filters.every((f) => f(r))
    const fail = (error) => ({ data: null, error })
    let result
    let changed = false

    if (this.action === 'insert') {
      const incoming = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p) => ({
        ...rowDefaults(table),
        ...clean(p),
      }))
      if (table === 'messages') {
        // keep created_at strictly increasing so ordering is stable even for rapid sends
        let last = all.reduce((m, r) => Math.max(m, Date.parse(r.created_at) || 0), 0)
        for (const row of incoming) {
          last = Math.max(Date.parse(row.created_at) || 0, last + 1)
          row.created_at = new Date(last).toISOString()
        }
      }
      if (table === 'players') {
        // demo only: signing up as "Latif" makes you an admin (see DEMO_ADMIN_NAME)
        incoming.forEach((row, i) => {
          const given = (Array.isArray(this.payload) ? this.payload[i] : this.payload) || {}
          if (given.is_admin === undefined && String(row.name || '').trim().toLowerCase() === DEMO_ADMIN_NAME) {
            row.is_admin = true
          }
        })
      }
      // validate the whole batch first (including duplicates inside it): no partial writes
      const working = [...all]
      for (const row of incoming) {
        const err = checkRow(table, row, true) || uniqueViolation(table, row, working)
        if (err) return fail(err)
        working.push(row)
      }
      save(table, working)
      changed = incoming.length > 0
      result = incoming
    } else if (this.action === 'upsert') {
      const cols = String(this.upsertOpts.onConflict || 'id')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const { ignoreDuplicates } = this.upsertOpts
      const working = [...all]
      const affected = []
      for (const p of Array.isArray(this.payload) ? this.payload : [this.payload]) {
        const incoming = clean(p)
        const idx = working.findIndex((e) => sameKey(cols, incoming, e))
        if (idx !== -1) {
          if (ignoreDuplicates) continue
          const merged = { ...working[idx], ...incoming }
          const others = working.filter((_, i) => i !== idx)
          const err = checkRow(table, merged, false) || uniqueViolation(table, merged, others)
          if (err) return fail(err)
          working[idx] = merged
          affected.push(merged)
        } else {
          const row = { ...rowDefaults(table), ...incoming }
          const err = checkRow(table, row, true) || uniqueViolation(table, row, working)
          if (err) return fail(err)
          working.push(row)
          affected.push(row)
        }
      }
      if (affected.length) save(table, working)
      changed = affected.length > 0
      result = affected
    } else if (this.action === 'update') {
      // decide the matches BEFORE applying the patch, then return those rows in updated form
      const patch = clean(this.payload)
      const touched = Object.keys(patch)
      const updatedRows = []
      const next = all.map((r) => {
        if (!match(r)) return r
        const u = { ...r, ...patch }
        updatedRows.push(u)
        return u
      })
      for (const u of updatedRows) {
        const err =
          checkRow(table, u, false) ||
          uniqueViolation(table, u, next.filter((o) => o !== u), touched)
        if (err) return fail(err)
      }
      if (updatedRows.length) save(table, next)
      changed = updatedRows.length > 0
      result = updatedRows
    } else if (this.action === 'delete') {
      const removed = all.filter(match)
      save(table, all.filter((r) => !match(r)))
      cascadeAfterDelete(table, removed)
      changed = removed.length > 0
      result = removed
    } else {
      result = all.filter(match)
    }

    if (this.orders.length) {
      result = [...result].sort((a, b) => {
        for (const { col, ascending } of this.orders) {
          const c = compare(a[col], b[col])
          if (c) return ascending ? c : -c
        }
        return 0
      })
    }

    if (changed) notify(table)

    if (this.action !== 'select' && !this.returning) return { data: null, error: null }

    if (this.limitN != null) result = result.slice(0, this.limitN)

    const rows = result.map((r) => pick(r, this.cols))
    if (this.mode === 'many') return { data: rows, error: null }
    if (rows.length === 1) return { data: rows[0], error: null }
    if (rows.length === 0 && this.mode === 'maybeSingle') return { data: null, error: null }
    return {
      data: null,
      error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' },
    }
  }

  then(resolve, reject) {
    return Promise.resolve().then(() => this.run()).then(resolve, reject)
  }
}

// ---- realtime channel ----
function makeChannel() {
  const mine = []
  const ch = {
    on(type, filter, cb) {
      if (type === 'postgres_changes') mine.push({ table: filter?.table, cb })
      return ch
    },
    subscribe(statusCb) {
      for (const l of mine) listeners.add(l)
      if (statusCb) setTimeout(() => statusCb('SUBSCRIBED'), 0)
      return ch
    },
    _unsubscribe() {
      for (const l of mine) listeners.delete(l)
    },
  }
  return ch
}

seedDemo()

export const demoClient = {
  from: (table) => new Builder(table),
  // the only RPC the app calls: the server clock (here: this device's clock)
  rpc: async (fn) =>
    fn === 'server_now'
      ? { data: new Date().toISOString(), error: null }
      : { data: null, error: { message: 'Unknown function ' + fn } },
  channel: () => makeChannel(),
  storage: { from: (bucket) => storageBucket(bucket) },
  removeChannel: async (ch) => {
    ch?._unsubscribe?.()
    return 'ok'
  },
}
