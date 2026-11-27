// Offline fake of the tiny slice of supabase-js that Seshmas uses, backed by localStorage.
// Same-tab listeners are fired directly; other tabs are notified via BroadcastChannel.
// It also mimics the bits of Postgres the app relies on: unique constraints, not-null/check/FK
// errors (with real SQLSTATE codes) and "on delete" cascades.
import { uuid } from './uuid.js'
import { INITIAL_TEAMS } from './mockData.js'
import { SEED_QUESTIONS } from './quizLogic.js'

const PREFIX = 'seshmas_demo_'
const PLAYER_KEY = 'seshmas_player_id'
const HOST_KEY = 'seshmas_host'
const TABLES = ['players', 'scores', 'teams', 'messages', 'quiz_questions', 'quiz_state', 'quiz_answers']
const QUIZ_STATUSES = ['idle', 'question', 'reveal', 'finished']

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

export function resetDemo() {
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
    localStorage.removeItem(HOST_KEY)
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(HOST_KEY)
    // per-tab quiz bookkeeping written by the quiz UI
    for (const k of storageKeys(sessionStorage)) if (k.startsWith('seshmas_quiz_')) sessionStorage.removeItem(k)
  } catch {
    // ignore
  }
}

// ---- seed data (only when demo storage is empty) ----
function seed() {
  if (load('players') !== null) return
  const now = Date.now()
  const people = [
    { name: 'Ama', snapchat: 'ama.sparkles', instagram: 'ama.okoro', tiktok: 'amaokoro' },
    { name: 'Jordan', snapchat: 'jordan_snow', instagram: 'jordanmakes', tiktok: null },
    { name: 'Priya', snapchat: null, instagram: 'priya.patel', tiktok: 'priyadances' },
    { name: 'Tolu', snapchat: 'tolu.b', instagram: 'tolu_b', tiktok: 'tolub' },
    { name: 'Sam', snapchat: 'samthesnowman', instagram: null, tiktok: null },
  ]
  const teams = INITIAL_TEAMS.map((t) => ({
    id: uuid(),
    name: t.name,
    color: t.color,
    tagline: t.tagline,
    max_members: 6,
    drinker_id: null,
    created_at: new Date(now).toISOString(),
  }))
  const teamPattern = [0, 1, 2, 3, 0]
  const players = people.map((p, i) => ({
    id: uuid(),
    ...p,
    team_id: teams[teamPattern[i % teamPattern.length]].id,
    created_at: new Date(now - (people.length - i) * 60000).toISOString(),
  }))
  if (players[0]) teams[0].drinker_id = players[0].id
  if (players[1]) teams[1].drinker_id = players[1].id
  const grid = [[1, 5, 1], [5, 1], [1, 1, 1, 5], [5, 5, 1], [1]]
  const scores = []
  players.forEach((p, i) => {
    grid[i].forEach((points, j) => {
      scores.push({
        id: uuid(),
        player_id: p.id,
        points,
        note: null,
        award_key: null,
        created_at: new Date(now - (30 - i * 3 - j) * 1000).toISOString(),
      })
    })
  })
  save('players', players)
  save('scores', scores)
  save('teams', teams)
  save('messages', [])
}

// Runs on every load: makes sure tables added in later versions exist (old demo storage keeps
// working) and backfills new columns.
function ensureTables() {
  const now = Date.now()

  const teams = load('teams')
  if (!teams || !teams.length) {
    save(
      'teams',
      INITIAL_TEAMS.map((t) => ({
        id: uuid(),
        name: t.name,
        color: t.color,
        tagline: t.tagline,
        max_members: 6,
        drinker_id: null,
        created_at: new Date(now).toISOString(),
      })),
    )
  } else {
    let changed = false
    const fixed = teams.map((t) => {
      const known = INITIAL_TEAMS.find((it) => it.name === t.name)
      const out = { ...t }
      if (out.tagline == null && known?.tagline) {
        out.tagline = known.tagline
        changed = true
      } else if (out.tagline === undefined) {
        out.tagline = null
        changed = true
      }
      if (out.max_members === undefined) {
        out.max_members = 6
        changed = true
      }
      if (out.drinker_id === undefined) {
        out.drinker_id = null
        changed = true
      }
      return out
    })
    if (changed) save('teams', fixed)
  }

  // Only seed when the table has never existed: an emptied [] stays empty.
  if (load('quiz_questions') === null) {
    save(
      'quiz_questions',
      SEED_QUESTIONS.map((q, i) => ({
        id: uuid(),
        position: i,
        prompt: q.prompt,
        options: [...q.options],
        correct_index: q.correct_index,
        time_limit_s: q.time_limit_s,
        created_at: new Date(now + i).toISOString(),
      })),
    )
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
        version: 0,
        updated_at: new Date(now).toISOString(),
      },
    ])
  }

  if (load('quiz_answers') === null) save('quiz_answers', [])
  if (load('messages') === null) save('messages', [])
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
      return { id: uuid(), created_at: now, max_members: 6, drinker_id: null, tagline: null }
    case 'players':
      return { id: uuid(), created_at: now, team_id: null }
    case 'scores':
      return { id: uuid(), created_at: now, note: null, award_key: null }
    case 'quiz_questions':
      return { id: uuid(), created_at: now, position: 0, time_limit_s: 20 }
    case 'quiz_state':
      return {
        id: 1,
        status: 'idle',
        run_id: null,
        question_ids: [],
        question_number: 0,
        current_question_id: null,
        started_at: null,
        version: 0,
        updated_at: now,
      }
    default:
      return { id: uuid(), created_at: now }
  }
}

// Unique constraints besides the primary key `id`. NULLs never conflict.
const UNIQUE = {
  teams: [['name']],
  scores: [['award_key']],
  quiz_answers: [['run_id', 'question_id', 'player_id']],
}

const constraintsOf = (table) => [['id'], ...(UNIQUE[table] || [])]
const constraintName = (table, cols) => (cols.length === 1 && cols[0] === 'id' ? `${table}_pkey` : `${table}_${cols.join('_')}_key`)

// Do all columns match, and none of them is null? (How unique constraints compare rows.)
const sameKey = (cols, a, b) => cols.every((c) => a[c] != null && a[c] === b[c])

function uniqueViolation(table, row, others, onlyCols = null) {
  for (const cols of constraintsOf(table)) {
    if (onlyCols && !cols.some((c) => onlyCols.includes(c))) continue
    if (others.some((o) => sameKey(cols, row, o))) {
      return pgError('23505', `duplicate key value violates unique constraint "${constraintName(table, cols)}"`)
    }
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
  }
  return null
}

// ---- delete cascades (mirror the SQL "on delete" rules) ----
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
      if (t.drinker_id != null && gone.has(t.drinker_id)) {
        teamsChanged = true
        return { ...t, drinker_id: null }
      }
      return t
    })
    if (teamsChanged) {
      save('teams', fixedTeams)
      notify('teams')
    }
  } else if (table === 'teams') {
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
  channel: () => makeChannel(),
  removeChannel: async (ch) => {
    ch?._unsubscribe?.()
    return 'ok'
  },
}
