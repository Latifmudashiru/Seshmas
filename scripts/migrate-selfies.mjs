// One-off: move the old base64 selfies out of the players table into the party-media storage bucket.
//
// For every guest whose selfie is still a data: URL (in avatar_url or in the old `photo` column)
// it uploads the picture to selfies/<player id>.<ext>, checks that the public link really serves
// it, and only then sets players.avatar_url to that link and empties players.photo.
//
//   node scripts/migrate-selfies.mjs                 dry run: prints what it would do, changes nothing
//   node scripts/migrate-selfies.mjs --apply         does it
//   node scripts/migrate-selfies.mjs --apply --limit 5   only the first 5 guests that need work
//
// Run supabase/part14_quests.sql in the Supabase SQL editor first (it creates the bucket).
// Safe to re-run: guests that are already done are skipped, and a guest whose upload cannot be
// verified is left exactly as it was. Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'party-media'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// ---- arguments ----
const args = process.argv.slice(2)
let apply = false
let limit = Infinity
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a === '--apply') apply = true
  else if (a === '--limit' || a.startsWith('--limit=')) {
    const v = a === '--limit' ? args[++i] : a.slice('--limit='.length)
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1) usage(`--limit needs a whole number of 1 or more (got "${v ?? ''}")`)
    limit = n
  } else usage(`Unknown argument "${a}"`)
}

function usage(msg) {
  console.error(msg)
  console.error('Usage: node scripts/migrate-selfies.mjs [--apply] [--limit N]')
  process.exit(2)
}

// ---- .env (parsed by hand, no extra packages) ----
function readEnv(file) {
  const out = {}
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return out
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!m) continue
    let v = m[2].trim()
    if ((v.startsWith('"') && v.endsWith('"') && v.length >= 2) || (v.startsWith("'") && v.endsWith("'") && v.length >= 2)) {
      v = v.slice(1, -1)
    } else {
      const hash = v.search(/\s#/)
      if (hash !== -1) v = v.slice(0, hash).trim()
    }
    out[m[1]] = v
  }
  return out
}

const env = readEnv(join(root, '.env'))
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY
if (!url || !key) {
  console.error('Could not find VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env at the repo root.')
  console.error('Both are needed (the same two values the app uses). Nothing was changed.')
  process.exit(1)
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// ---- helpers ----
const isData = (v) => typeof v === 'string' && v.startsWith('data:image')
const isHttp = (v) => typeof v === 'string' && /^https?:\/\//i.test(v)
const kb = (n) => `${Math.max(1, Math.round(n / 1024))} KB`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function decodeDataUrl(dataUrl) {
  const m = /^data:(image\/[A-Za-z0-9.+-]+);base64,([\s\S]*)$/.exec(dataUrl)
  if (!m) return null
  const buffer = Buffer.from(m[2], 'base64')
  if (!buffer.length) return null
  return { contentType: m[1].toLowerCase(), buffer }
}

function extensionFor(contentType) {
  const sub = contentType.split('/')[1] || 'jpeg'
  if (sub === 'jpeg' || sub === 'jpg' || sub === 'pjpeg') return 'jpg'
  if (sub === 'svg+xml') return 'svg'
  return sub.replace(/[^a-z0-9]/g, '') || 'jpg'
}

// The public link must answer 200 with a body. The CDN can lag a moment behind an upload, so retry.
async function verifyPublicUrl(publicUrl) {
  let last = 'no answer'
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`${publicUrl}?check=${Date.now()}`)
      if (res.status === 200) {
        const body = await res.arrayBuffer()
        if (body.byteLength > 0) return { ok: true, size: body.byteLength }
        last = 'answered 200 with an empty body'
      } else {
        last = `answered HTTP ${res.status}`
      }
    } catch (e) {
      last = `request failed (${e?.message || e})`
    }
    await sleep(attempt * 500)
  }
  return { ok: false, reason: last }
}

async function checkBucket() {
  if (apply) {
    const probe = `selfies/_migrate-check-${Date.now()}.txt`
    const up = await supabase.storage.from(BUCKET).upload(probe, Buffer.from('ok'), { upsert: true, contentType: 'text/plain' })
    if (up.error) return up.error.message || String(up.error)
    await supabase.storage.from(BUCKET).remove([probe])
    return null
  }
  const { error } = await supabase.storage.from(BUCKET).list('selfies', { limit: 1 })
  return error ? error.message || String(error) : null
}

async function listPlayers() {
  const rows = []
  const page = 500
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('players')
      .select('id,name')
      .order('created_at', { ascending: true })
      .range(from, from + page - 1)
    if (error) throw new Error(error.message)
    rows.push(...(data || []))
    if (!data || data.length < page) break
  }
  return rows
}

// ---- run ----
console.log(apply ? 'APPLY mode: this will upload pictures and update players.' : 'DRY RUN: nothing will be changed. Add --apply to do it.')
console.log(`Project: ${new URL(url).host}`)

const bucketProblem = await checkBucket()
if (bucketProblem) {
  console.error(`The "${BUCKET}" storage bucket does not work yet (${bucketProblem}).`)
  console.error('Run supabase/part14_quests.sql in the Supabase SQL editor first, then run this again.')
  process.exit(1)
}
console.log(
  apply
    ? `Storage bucket "${BUCKET}" is ready (a test upload worked).`
    : `Storage bucket "${BUCKET}" answered. A dry run cannot prove that uploads work; --apply tests a real upload first.`,
)

let players
try {
  players = await listPlayers()
} catch (e) {
  console.error(`Could not read the guest list: ${e.message}`)
  process.exit(1)
}
console.log(`${players.length} guests found.\n`)

const tally = { migrated: 0, done: 0, skipped: 0, failed: 0 }
let work = 0

for (const player of players) {
  if (work >= limit) {
    console.log(`Stopped after ${limit} guest(s) that needed work (--limit).`)
    break
  }
  const label = `${player.name || '(no name)'} [${String(player.id).slice(0, 8)}]`

  // the heavy columns, one guest at a time
  const { data: row, error: readErr } = await supabase
    .from('players')
    .select('id,photo,avatar_url')
    .eq('id', player.id)
    .maybeSingle()
  if (readErr || !row) {
    tally.failed++
    console.log(`FAILED   ${label}: could not read the row (${readErr?.message || 'not found'})`)
    continue
  }

  // A link in avatar_url is the guest's current picture (they may have changed it since signing up),
  // so the old photo column never overrides it; it is only the source when avatar_url holds no link.
  const source = isData(row.avatar_url) ? row.avatar_url : !isHttp(row.avatar_url) && isData(row.photo) ? row.photo : null

  if (!source) {
    if (isHttp(row.avatar_url)) {
      if (row.photo != null) {
        work++
        if (!apply) {
          tally.done++
          console.log(`DONE     ${label}: already has a link; would empty the leftover photo column`)
          continue
        }
        const { error } = await supabase.from('players').update({ photo: null }).eq('id', player.id)
        if (error) {
          tally.failed++
          console.log(`FAILED   ${label}: could not empty the leftover photo column (${error.message})`)
        } else {
          tally.done++
          console.log(`DONE     ${label}: already has a link; emptied the leftover photo column`)
        }
      } else {
        tally.done++
        console.log(`DONE     ${label}: already migrated`)
      }
    } else {
      tally.skipped++
      console.log(`SKIPPED  ${label}: no selfie`)
    }
    continue
  }

  work++
  const decoded = decodeDataUrl(source)
  if (!decoded) {
    tally.failed++
    console.log(`FAILED   ${label}: the stored picture is not valid base64 image data`)
    continue
  }
  const path = `selfies/${player.id}.${extensionFor(decoded.contentType)}`

  if (!apply) {
    tally.migrated++
    console.log(`WOULD    ${label}: upload ${kb(decoded.buffer.length)} ${decoded.contentType} to ${path}, then set avatar_url and empty photo`)
    continue
  }

  const up = await supabase.storage.from(BUCKET).upload(path, decoded.buffer, {
    upsert: true,
    contentType: decoded.contentType,
    cacheControl: '31536000',
  })
  if (up.error) {
    tally.failed++
    console.log(`FAILED   ${label}: upload failed (${up.error.message})`)
    continue
  }
  const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl
  if (!publicUrl) {
    tally.failed++
    console.log(`FAILED   ${label}: uploaded, but no public link could be made; row left as it was`)
    continue
  }
  const check = await verifyPublicUrl(publicUrl)
  if (!check.ok) {
    tally.failed++
    console.log(`FAILED   ${label}: uploaded, but the public link ${check.reason}; row left as it was`)
    continue
  }

  // Only touch the row if the guest has not changed their picture while this script was running.
  // The stored picture itself must never go into the filter: a base64 data URL is tens of KB and a
  // filter value travels in the request URL, which the server would reject. So the guard only checks
  // what KIND of value is still there (empty / a data URL / anything that is not a link).
  let update = supabase.from('players').update({ avatar_url: `${publicUrl}?v=${Date.now()}`, photo: null }).eq('id', player.id)
  if (row.avatar_url == null) update = update.is('avatar_url', null)
  else if (isData(row.avatar_url)) update = update.like('avatar_url', 'data:%')
  else update = update.not('avatar_url', 'like', 'http%')
  const { data: changed, error: updErr } = await update.select('id')
  if (updErr) {
    tally.failed++
    console.log(`FAILED   ${label}: uploaded and verified, but the row update failed (${updErr.message})`)
    continue
  }
  if (!changed || !changed.length) {
    tally.failed++
    console.log(`FAILED   ${label}: uploaded and verified, but no row was updated (picture changed meanwhile, or blocked by a policy)`)
    continue
  }
  tally.migrated++
  console.log(`MIGRATED ${label}: ${kb(decoded.buffer.length)} -> ${path}`)
}

console.log('')
console.log(
  `${apply ? 'Summary' : 'Summary (dry run)'}: ${tally.migrated} ${apply ? 'migrated' : 'would be migrated'}, ` +
    `${tally.done} already done, ${tally.skipped} skipped (no selfie), ${tally.failed} failed.`,
)
if (!apply && tally.migrated) console.log('Nothing was changed. Run again with --apply to do it.')
process.exitCode = tally.failed > 0 ? 1 : 0
