import { useState } from 'react'

const VIEWS = [
  { id: 'auto', label: 'Auto', hint: 'Follows the game; shows the lobby when idle.' },
  { id: 'lobby', label: 'Lobby', hint: 'QR code, party code and tonight\'s games.' },
  { id: 'teams', label: 'Team standings', hint: 'Team points as big bars.' },
  { id: 'quiz', label: 'Kahoot Sesh points', hint: 'Every guest\'s own Kahoot Sesh points.' },
  { id: 'gallery', label: 'Gallery', hint: 'Slideshow of every quest photo from tonight.' },
]

// Controls for the big-screen display (open /?tv on the laptop that is plugged into the TV).
export default function AdminTv({ game, notify }) {
  const [saving, setSaving] = useState(false)
  const current = game.tvView || 'auto'

  async function pick(view) {
    if (view === current) return
    setSaving(true)
    const res = await game.actions.setTvView(view)
    setSaving(false)
    if (res?.error) notify(res.error, true)
    else notify('TV view updated')
  }

  function openTv() {
    const url = window.location.origin + window.location.pathname + '?tv'
    window.open(url, '_blank', 'noopener')
  }

  return (
    <>
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">TV display</h2>
        </div>
        <p className="host-note">
          Open the display on the laptop connected to the TV. It needs no login, is read-only and follows the game and
          the quiz live.
        </p>
        <button type="button" className="btn-luxury-gold" onClick={openTv}>
          Open TV display
        </button>
      </div>

      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">What the TV shows</h2>
        </div>
        <p className="host-note">
          Applies while no game is running. During a countdown, a live game, the quiz or results, the TV always follows
          the game.
        </p>
        <div className="admin-pick-list" role="radiogroup" aria-label="TV view">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={current === v.id}
              className={`admin-pick ${current === v.id ? 'is-picked' : ''}`}
              onClick={() => pick(v.id)}
              disabled={saving}
            >
              <strong>{v.label}</strong>
              <span>{v.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
