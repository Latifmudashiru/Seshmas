import { useEffect, useMemo, useRef, useState } from 'react'
import { LOBBY_RECENT, LOBBY_SLIDE_MS, recentPhotos, captionFor } from '../galleryLogic'

// A small photo strip for the TV lobby: cycles through the newest quest photos (about 6 s each,
// crossfade). It fills the width of its container at a fixed aspect ratio, and renders nothing at all
// until the first photo exists, so the lobby looks exactly as it did before then.

const LINGER_MS = 1000 // the outgoing photo stays underneath while the next one fades in

const idOf = (p) => String(p.id ?? p.url)

export default function LobbyPhotos({ photos }) {
  const [failed, setFailed] = useState(() => new Set())
  const [st, setSt] = useState({ id: null, prevId: null })
  const recent = useMemo(() => recentPhotos(photos, LOBBY_RECENT), [photos])
  const list = useMemo(() => recent.filter((p) => !failed.has(idOf(p))), [recent, failed])

  const listRef = useRef(list)
  const seenRef = useRef(new Set()) // ids already shown, so a brand-new photo can jump the queue
  useEffect(() => {
    listRef.current = list
  })

  // newest first; an id that has gone (hidden, failed to load) falls back to the newest photo
  const current = list.find((p) => idOf(p) === st.id) || list[0] || null
  const currentId = current ? idOf(current) : null
  const prev = st.prevId != null && st.prevId !== currentId ? list.find((p) => idOf(p) === st.prevId) || null : null
  const count = list.length

  useEffect(() => {
    if (currentId != null) seenRef.current.add(currentId)
  }, [currentId])

  // the cycle: one timer per photo shown
  useEffect(() => {
    if (currentId == null || count < 2) return undefined
    const l = listRef.current
    const at = l.findIndex((p) => idOf(p) === currentId)
    const warm = l[(at + 1) % l.length]
    if (warm) {
      const img = new Image()
      img.src = warm.url
    }
    const t = setTimeout(() => {
      const now = listRef.current
      if (now.length < 2) return
      const i = now.findIndex((p) => idOf(p) === currentId)
      const newest = now[0]
      const next = newest && !seenRef.current.has(idOf(newest)) ? newest : now[(i + 1) % now.length]
      setSt({ id: idOf(next), prevId: currentId })
    }, LOBBY_SLIDE_MS)
    return () => clearTimeout(t)
  }, [currentId, count])

  // drop the outgoing layer once the fade is over
  useEffect(() => {
    if (st.prevId == null) return undefined
    const t = setTimeout(() => setSt((s) => (s.prevId == null ? s : { ...s, prevId: null })), LINGER_MS)
    return () => clearTimeout(t)
  }, [st.prevId])

  if (!current) return null

  const layers = [prev, current].filter(Boolean)

  return (
    <div className="lobby-photos" role="img" aria-label="Photos from tonight">
      {layers.map((p) => {
        const id = idOf(p)
        return (
          <div key={id} className="lobby-photos-layer is-in">
            <img
              className="lobby-photos-img"
              src={p.url}
              alt=""
              decoding="async"
              onError={() => setFailed((s) => new Set(s).add(id))}
            />
            <p className="lobby-photos-caption">{captionFor(p)}</p>
          </div>
        )
      })}
      <span className="lobby-photos-label">Tonight&apos;s photos</span>
    </div>
  )
}
