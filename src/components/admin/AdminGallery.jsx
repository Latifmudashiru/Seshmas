import { useMemo, useState } from 'react'
import { useGallery } from '../../useGallery'

const PAGE = 60 // rows shown at a time, so a few hundred photos never weigh down an admin phone

function timeOf(iso) {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
}

// Admin: every quest photo, newest first, with a Hide / Show switch for anything that should not go
// on the big screen. Shows the small thumbnails (lazy-loaded), never the full-size photos.
export default function AdminGallery({ notify }) {
  const { available, loaded, photos, setHidden } = useGallery({ includeHidden: true })
  const [busyId, setBusyId] = useState(null)
  const [shown, setShown] = useState(PAGE)

  const newestFirst = useMemo(() => [...photos].reverse(), [photos])
  const hiddenCount = useMemo(() => photos.filter((p) => p.hidden).length, [photos])
  const rows = newestFirst.slice(0, shown)

  async function toggle(p) {
    if (busyId) return
    setBusyId(p.id)
    const res = await setHidden(p.id, !p.hidden)
    setBusyId(null)
    if (res?.error && notify) notify(`Could not ${p.hidden ? 'show' : 'hide'} that photo: ${res.error}`, true)
  }

  if (!loaded) {
    return (
      <div className="host-card luxury-card">
        <p className="host-note">Loading photos...</p>
      </div>
    )
  }

  if (!available) {
    return (
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Gallery</h2>
        </div>
        <p className="host-note">
          The gallery needs the PART 14 SQL (supabase/part14_quests.sql) to be run first. Once it has been, the quest
          photos show up here.
        </p>
      </div>
    )
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Gallery</h2>
      </div>
      <p className="admin-gallery-count">
        {photos.length} {photos.length === 1 ? 'photo' : 'photos'}, {hiddenCount} hidden
      </p>
      <p className="host-note">Hidden photos stay saved but never appear on the TV.</p>

      {photos.length === 0 ? (
        <p className="host-note">No quest photos yet.</p>
      ) : (
        <ul className="admin-gallery-list">
          {rows.map((p) => (
            <li key={p.id} className={`admin-gallery-item ${p.hidden ? 'is-hidden' : ''}`}>
              <img
                className="admin-gallery-thumb"
                src={p.thumb_url || p.url}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <div className="admin-gallery-text">
                <span className="admin-gallery-caption">{p.caption?.trim() || 'No caption'}</span>
                <span className="admin-gallery-meta">
                  {timeOf(p.created_at)}
                  {p.hidden && <span className="admin-gallery-badge">Hidden</span>}
                </span>
              </div>
              <button
                type="button"
                className="btn-luxury-outline admin-gallery-btn"
                onClick={() => toggle(p)}
                disabled={busyId === p.id}
              >
                {p.hidden ? 'Show' : 'Hide'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {newestFirst.length > shown && (
        <button type="button" className="btn-luxury-outline admin-gallery-more" onClick={() => setShown((n) => n + PAGE)}>
          Show more ({newestFirst.length - shown} left)
        </button>
      )}
    </div>
  )
}
