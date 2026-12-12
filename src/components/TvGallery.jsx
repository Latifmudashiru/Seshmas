import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BRAND, SLIDE_MS, buildSlides, newPhotoKeys, nextIndex } from '../galleryLogic'

// Full-screen slideshow for the TV: every quest photo of the night, a "Tonight's guests" selfie
// mosaic after every few photos. One slide at a time (SLIDE_MS), crossfade between slides, music-free.
//
// Everything the timers need lives in refs, so a re-render (new photos, a hidden photo, a changed
// guest list) never restarts the show: the slides are rebuilt with stable keys and the show carries
// on from the slide it is on. A photo is preloaded before it is shown; one that fails to load is
// skipped (and tried again a couple of minutes later).

const LAYER_LINGER_MS = 1000 // the outgoing slide stays underneath while the new one fades in (0.8 s in CSS)
const LOAD_TIMEOUT_MS = 12000 // an image that has not loaded by then counts as failed
const FAILED_RETRY_MS = 120000 // a failed photo is left out for this long
const RETRY_MS = 15000 // nothing playable right now: look again

// The key of the slide shown last, kept across mounts: when the TV leaves the gallery (a game starts)
// and comes back, the show carries on after that slide instead of starting again from photo 1. If
// that slide has since gone (hidden), it simply starts from the top.
let lastKey = null

// Resolves true once the image is loaded and decoded, false when it fails or times out. Cached per
// url, so preloading the next slide and then showing it loads the file once.
function ensureLoaded(cache, url) {
  const known = cache.get(url)
  if (known) return known
  const p = new Promise((resolve) => {
    let timer = null
    const img = new Image()
    const done = (ok) => {
      clearTimeout(timer)
      img.onload = null
      img.onerror = null
      resolve(ok)
    }
    timer = setTimeout(() => done(false), LOAD_TIMEOUT_MS)
    img.onload = () => {
      if (typeof img.decode === 'function') img.decode().then(() => done(true), () => done(true))
      else done(true)
    }
    img.onerror = () => done(false)
    img.src = url
  })
  cache.set(url, p)
  p.then((ok) => {
    if (!ok) cache.delete(url)
  })
  return p
}

function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  const first = Array.from(parts[0])[0] || ''
  const second = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : ''
  return (first + second).toUpperCase()
}

function Selfie({ person, index }) {
  const [broken, setBroken] = useState(false)
  return (
    <li className="tv-gallery-person" style={{ animationDelay: `${index * 90}ms` }}>
      {broken || !person.avatar_url ? (
        <span className="tv-gallery-selfie tv-gallery-selfie-fallback" aria-hidden="true">
          {initialsOf(person.name)}
        </span>
      ) : (
        <img
          className="tv-gallery-selfie"
          src={person.avatar_url}
          alt=""
          decoding="async"
          onError={() => setBroken(true)}
        />
      )}
      <span className="tv-gallery-name">{person.name || 'Guest'}</span>
    </li>
  )
}

function Layer({ layer, number, total, tile }) {
  const { slide, n } = layer

  if (slide.type === 'selfies') {
    return (
      <div className="tv-gallery-layer is-in tv-gallery-selfies">
        <h2 className="tv-gallery-selfies-title">Tonight&apos;s guests</h2>
        <ul className="tv-gallery-mosaic" style={tile ? { '--gal-tile': `${tile}px` } : undefined}>
          {slide.people.map((person, i) => (
            <Selfie key={person.id ?? i} person={person} index={i} />
          ))}
        </ul>
        <span className="tv-gallery-foot">{BRAND}</span>
      </div>
    )
  }

  return (
    <div className="tv-gallery-layer is-in">
      <img className="tv-gallery-backdrop" src={slide.url} alt="" aria-hidden="true" decoding="async" />
      <div className="tv-gallery-stage">
        <img
          className={`tv-gallery-photo ${n % 2 ? 'is-kb-a' : 'is-kb-b'}`}
          src={slide.url}
          alt={slide.caption}
          decoding="async"
        />
      </div>
      <div className="tv-gallery-bar">
        <p className="tv-gallery-caption">{slide.caption}</p>
        <div className="tv-gallery-meta">
          <span className="tv-gallery-brand">{BRAND}</span>
          {number > 0 && (
            <span className="tv-gallery-count">
              {number} / {total}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

export default function TvGallery({ photos, players, size }) {
  const slides = useMemo(() => buildSlides(photos, players), [photos, players])
  const numbers = useMemo(() => {
    const map = new Map()
    let count = 0
    for (const s of slides) if (s.type === 'photo') map.set(s.key, ++count)
    return { map, total: count }
  }, [slides])

  // what is on screen: `current` fades in over `prev`, which is dropped a moment later
  const [current, setCurrent] = useState(null) // { slide, n }
  const [prev, setPrev] = useState(null)

  const aliveRef = useRef(false)
  const slidesRef = useRef([])
  const currentRef = useRef(null)
  const activeKeyRef = useRef(null)
  const indexRef = useRef(-1) // where the current slide sat in the playable list
  const counterRef = useRef(0)
  const tokenRef = useRef(0) // bumps on every advance: a stale one (slow image) gives up
  const knownRef = useRef(new Set()) // every slide key the show has ever seen
  const pendingRef = useRef([]) // brand-new photos waiting to be shown soon
  const resumeRef = useRef(lastKey) // where to carry on: after the new photos, and on a fresh mount after the slide shown last time
  const failedRef = useRef(new Map()) // key -> when it failed
  const cacheRef = useRef(new Map()) // url -> load promise
  const fadeTimerRef = useRef(null)
  const retryTimerRef = useRef(null)

  const playable = useCallback(() => {
    const now = Date.now()
    const failed = failedRef.current
    return slidesRef.current.filter((s) => {
      const at = failed.get(s.key)
      return at === undefined || now - at > FAILED_RETRY_MS
    })
  }, [])

  const show = useCallback((slide, index) => {
    indexRef.current = index
    const cur = currentRef.current
    if (cur && cur.slide.key === slide.key) {
      // the only slide there is: keep it on screen and just restart the timer
      const same = { ...cur, slide }
      currentRef.current = same
      setCurrent(same)
      return
    }
    counterRef.current += 1
    const next = { slide, n: counterRef.current }
    setPrev(cur)
    currentRef.current = next
    activeKeyRef.current = slide.key
    lastKey = slide.key
    setCurrent(next)
    clearTimeout(fadeTimerRef.current)
    fadeTimerRef.current = setTimeout(() => setPrev(null), LAYER_LINGER_MS)
  }, [])

  const advance = useCallback(async function run() {
    const token = ++tokenRef.current
    clearTimeout(retryTimerRef.current)
    for (let guard = 0; guard < 500; guard++) {
      const list = playable()
      if (!list.length) {
        // nothing to show (yet): blank the screen and look again shortly
        activeKeyRef.current = null
        currentRef.current = null
        indexRef.current = -1
        setCurrent(null)
        setPrev(null)
        retryTimerRef.current = setTimeout(() => run(), RETRY_MS)
        return
      }
      const step = nextIndex(list, activeKeyRef.current, {
        pendingKeys: pendingRef.current,
        resumeKey: resumeRef.current,
        fallbackIndex: indexRef.current,
      })
      const target = list[step.index]
      // pending / resume are only used up once a slide really is shown (or a jump target failed), so
      // an advance that is superseded while its image loads cannot lose the start point (matters on a
      // fresh mount, where the start point is the remembered slide)
      if (target.type === 'photo') {
        const ok = await ensureLoaded(cacheRef.current, target.url)
        if (!aliveRef.current || token !== tokenRef.current) return
        if (!ok) {
          failedRef.current.set(target.key, Date.now())
          pendingRef.current = pendingRef.current.filter((k) => k !== target.key)
          if (step.jumped) resumeRef.current = step.resumeKey
          continue
        }
      }
      pendingRef.current = pendingRef.current.filter((k) => k !== target.key)
      resumeRef.current = step.resumeKey
      show(target, step.index)
      return
    }
  }, [playable, show])

  // warm the cache with the slide that is probably next
  const prefetchNext = useCallback(() => {
    const list = playable()
    const step = nextIndex(list, activeKeyRef.current, {
      pendingKeys: pendingRef.current,
      resumeKey: resumeRef.current,
      fallbackIndex: indexRef.current,
    })
    const target = list[step.index]
    if (target && target.type === 'photo') ensureLoaded(cacheRef.current, target.url)
  }, [playable])

  // mount / unmount: the timers must never outlive the screen
  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      tokenRef.current += 1
      clearTimeout(fadeTimerRef.current)
      clearTimeout(retryTimerRef.current)
    }
  }, [])

  // the slide list changed (photo added or hidden, guests joined): keep the show where it is
  useEffect(() => {
    slidesRef.current = slides
    const known = knownRef.current
    const fresh = newPhotoKeys(slides, known)
    for (const s of slides) known.add(s.key)
    const active = activeKeyRef.current
    if (active != null && fresh.length) pendingRef.current = [...pendingRef.current, ...fresh]
    const present = new Set(slides.map((s) => s.key))
    pendingRef.current = pendingRef.current.filter((k) => present.has(k))
    // nothing on screen yet, or the slide on screen was just hidden: move on now
    if (active == null || !present.has(active)) advance()
  }, [slides, advance])

  // the slide timer: restarts with every slide shown
  useEffect(() => {
    if (!current) return undefined
    const t = setTimeout(() => advance(), SLIDE_MS)
    prefetchNext()
    return () => clearTimeout(t)
  }, [current, advance, prefetchNext])

  if (!current) {
    if (slides.length === 0) {
      return (
        <div className="tv-gallery tv-gallery-empty">
          <h1 className="tv-gallery-empty-title">No photos yet</h1>
          <p className="tv-gallery-empty-text">Complete a quest to get on the big screen.</p>
        </div>
      )
    }
    return (
      <div className="tv-gallery tv-gallery-empty">
        <p className="tv-gallery-empty-text">Getting the photos ready...</p>
      </div>
    )
  }

  const tile = size && size.w > 0 && size.h > 0 ? Math.round(Math.min(size.h * 0.2, size.w * 0.115)) : null

  return (
    <div className="tv-gallery" role="region" aria-label="Photo gallery">
      {[prev, current].filter(Boolean).map((layer) => (
        <Layer
          key={layer.n}
          layer={layer}
          number={numbers.map.get(layer.slide.key) || 0}
          total={numbers.total}
          tile={tile}
        />
      ))}
    </div>
  )
}
