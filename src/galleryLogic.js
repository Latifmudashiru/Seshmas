// Pure logic for the TV gallery / slideshow and the lobby photo strip. No React, no network:
// everything here takes plain arrays and returns plain values, so it can be tested with node.
//
// A quest photo row looks like { id, url, thumb_url, caption, width, height, hidden, created_at, ... }.
// A player row looks like { id, name, avatar_url, ... }.

export const SLIDE_MS = 5000 // one slide on the TV gallery
export const LOBBY_SLIDE_MS = 6000 // one photo in the lobby strip
export const SELFIES_PER_SLIDE = 8 // guests per "Tonight's guests" mosaic
export const PHOTOS_BETWEEN_SELFIES = 4 // a mosaic after every 4 quest photos
export const LOBBY_RECENT = 12 // how many of the newest photos the lobby strip cycles through
export const BRAND = 'SeshMas 2026'

const hasText = (v) => typeof v === 'string' && v.trim().length > 0

// Photos the show may use: not hidden, with a usable url, oldest first (stable for equal times).
export function visiblePhotos(photos) {
  const list = (Array.isArray(photos) ? photos : []).filter((p) => p && !p.hidden && hasText(p.url))
  return list
    .map((p, i) => {
      const t = Date.parse(p.created_at)
      return { p, i, t: Number.isFinite(t) ? t : Infinity }
    })
    .sort((a, b) => (a.t !== b.t ? (a.t < b.t ? -1 : 1) : a.i - b.i))
    .map((x) => x.p)
}

// Guests who have a selfie, sorted by name.
export function selfiePeople(players) {
  return (Array.isArray(players) ? players : [])
    .filter((p) => p && hasText(p.avatar_url))
    .map((p) => ({ id: p.id, name: String(p.name ?? '').trim(), avatar_url: p.avatar_url }))
    .sort((a, b) => a.name.localeCompare(b.name) || String(a.id).localeCompare(String(b.id)))
}

// The caption on screen: the one written at upload time, or the party name when there is none.
export function captionFor(photo) {
  return hasText(photo?.caption) ? photo.caption.trim() : BRAND
}

// The newest `n` visible photos, newest first (the lobby strip).
export function recentPhotos(photos, n = LOBBY_RECENT) {
  return visiblePhotos(photos)
    .reverse()
    .slice(0, Math.max(0, Math.floor(Number(n)) || 0))
}

const photoSlide = (p) => ({
  type: 'photo',
  key: String(p.id ?? p.url),
  id: p.id ?? null,
  url: p.url,
  caption: captionFor(p),
  width: p.width ?? null,
  height: p.height ?? null,
})

// Mosaic number `j`: the next 8 guests, cycling through everyone (wrapping round) so every guest
// gets a turn. With 8 guests or fewer it is simply all of them.
function selfieSlide(people, j) {
  const n = people.length
  const m = Math.min(SELFIES_PER_SLIDE, n)
  const group = n <= SELFIES_PER_SLIDE ? people.slice() : Array.from({ length: m }, (_, i) => people[(j * SELFIES_PER_SLIDE + i) % n])
  return { type: 'selfies', key: `selfies:${j}`, people: group }
}

// The whole show, in order. Keys are stable across rebuilds (a photo's id; a mosaic's group number,
// never its guests, so a reordered or growing guest list does not change it), so rebuilding while
// the show runs never restarts it.
//  - quest photos in the order they were taken, plus a guests mosaic after every 4 photos
//  - with few photos the mosaics are spread out so every guest still appears once per loop
//  - no photos: just the mosaics; nothing at all: []
export function buildSlides(photos, players) {
  const photoSlides = visiblePhotos(photos).map(photoSlide)
  const people = selfiePeople(players)
  if (!people.length) return photoSlides

  const groups = Math.ceil(people.length / SELFIES_PER_SLIDE)
  if (!photoSlides.length) return Array.from({ length: groups }, (_, j) => selfieSlide(people, j))

  const out = []
  if (Math.floor(photoSlides.length / PHOTOS_BETWEEN_SELFIES) >= groups) {
    photoSlides.forEach((s, i) => {
      out.push(s)
      if ((i + 1) % PHOTOS_BETWEEN_SELFIES === 0) out.push(selfieSlide(people, (i + 1) / PHOTOS_BETWEEN_SELFIES - 1))
    })
    return out
  }
  let placed = 0
  photoSlides.forEach((s, i) => {
    out.push(s)
    const due = Math.floor(((i + 1) * groups) / photoSlides.length)
    while (placed < due) {
      out.push(selfieSlide(people, placed))
      placed += 1
    }
  })
  return out
}

// True when two photo lists would look the same on screen: same length, and row by row the same id,
// hidden flag, url and caption. useGallery uses it to skip the state update for a poll that found
// nothing new, so the TV does not re-render for nothing.
export function sameRows(a, b) {
  if (a === b) return true
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (x === y) continue
    if (!x || !y) return false
    if (x.id !== y.id || !!x.hidden !== !!y.hidden || x.url !== y.url || x.caption !== y.caption) return false
  }
  return true
}

// Keys of photo slides the show has not met before (`knownKeys` is a Set of every key seen so far).
export function newPhotoKeys(slides, knownKeys) {
  const known = knownKeys || new Set()
  return (Array.isArray(slides) ? slides : []).filter((s) => s.type === 'photo' && !known.has(s.key)).map((s) => s.key)
}

// Which slide comes after `currentKey`.
//  - pendingKeys: brand-new photos still waiting to be shown (oldest first). The first one that is
//    still in the list is shown right away, so a fresh photo does not wait for a full loop.
//  - resumeKey: set after such a jump; once the new photos are done the show carries on after the
//    slide it jumped away from instead of restarting at the top.
//  - fallbackIndex: where the current slide used to be, for when it has vanished from the list
//    (hidden mid-show): the slide that took its place is shown next.
// Returns { index, key, jumped, resumeKey }; index is -1 when there is nothing to show. The caller
// stores `resumeKey` and passes it back on the next call.
export function nextIndex(slides, currentKey, opts) {
  const list = Array.isArray(slides) ? slides : []
  const n = list.length
  if (!n) return { index: -1, key: null, jumped: false, resumeKey: null }
  const { pendingKeys = [], resumeKey = null, fallbackIndex = -1 } = opts || {}
  const find = (k) => (k == null ? -1 : list.findIndex((s) => s.key === k))

  for (const k of pendingKeys || []) {
    const i = find(k)
    if (i >= 0 && k !== currentKey) {
      const back = find(resumeKey) >= 0 ? resumeKey : find(currentKey) >= 0 ? currentKey : null
      return { index: i, key: k, jumped: true, resumeKey: back }
    }
  }

  const base = find(resumeKey) >= 0 ? resumeKey : currentKey
  const bi = find(base)
  let index = 0
  if (bi >= 0) index = (bi + 1) % n
  else if (Number.isInteger(fallbackIndex) && fallbackIndex >= 0) index = fallbackIndex % n
  return { index, key: list[index].key, jumped: false, resumeKey: null }
}
