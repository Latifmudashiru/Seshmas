import { useMemo, useState } from 'react'
import { supabase } from '../../supabase'
import { removePlayer, setPlayerAdmin } from '../../gameActions'
import Avatar from '../Avatar'

// Everyone who joined. Admins can promote/demote other guests and remove a guest.
export default function AdminGuests({ players, teamsState, playerId, notify, onOpenProfile }) {
  const [busyId, setBusyId] = useState(null)
  const [q, setQ] = useState('')

  const teamOf = useMemo(() => {
    const map = {}
    for (const t of teamsState?.teams || []) for (const m of t.members || []) map[m.id] = t
    return map
  }, [teamsState])

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return [...players]
      .filter((p) => {
        if (!needle) return true
        const hay = [p.name, p.instagram, teamOf[p.id]?.name].filter(Boolean).join(' ').toLowerCase()
        return hay.includes(needle.replace(/^@/, ''))
      })
      .sort((a, b) => Number(!!b.is_admin) - Number(!!a.is_admin) || String(a.name).localeCompare(String(b.name)))
  }, [players, q, teamOf])

  async function toggleAdmin(p) {
    const next = !p.is_admin
    if (!window.confirm(next ? `Make ${p.name} an admin?` : `Remove admin from ${p.name}?`)) return
    setBusyId(p.id)
    const res = await setPlayerAdmin(supabase, p.id, next)
    setBusyId(null)
    if (res.error) notify(res.error, true)
    else notify(next ? `${p.name} is now an admin` : `${p.name} is no longer an admin`)
  }

  async function remove(p) {
    if (!window.confirm(`Remove ${p.name} from the party? Their points and messages are deleted too.`)) return
    setBusyId(p.id)
    const res = await removePlayer(supabase, p.id)
    setBusyId(null)
    if (res.error) notify(res.error, true)
    else notify(`${p.name} was removed`)
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Guests</h2>
        <span className="section-caption-tag">{players.length} joined</span>
      </div>

      {players.length > 0 && (
        <div className="admin-search">
          <svg className="admin-search-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
            <line x1="16.5" y1="16.5" x2="21" y2="21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            className="admin-input admin-search-input"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a guest by name, Instagram or team"
            aria-label="Find a guest"
          />
          {q && (
            <button type="button" className="admin-search-clear" onClick={() => setQ('')} aria-label="Clear search">
              ×
            </button>
          )}
        </div>
      )}

      {players.length === 0 ? (
        <p className="host-note">Nobody has joined yet.</p>
      ) : list.length === 0 ? (
        <p className="host-note">No guest matches &quot;{q.trim()}&quot;.</p>
      ) : (
        <ul className="host-person-list">
          {list.map((p) => {
            const isMe = p.id === playerId
            const team = teamOf[p.id]
            return (
              <li key={p.id} className="admin-guest-row">
                <button type="button" className="admin-guest-who" onClick={() => onOpenProfile?.(p.id)}>
                  <Avatar player={p} size={38} />
                  <span className="admin-guest-text">
                    <strong>
                      {p.name}
                      {isMe ? ' (you)' : ''}
                      {p.is_admin && <span className="admin-pill">ADMIN</span>}
                    </strong>
                    <span style={{ color: team?.color }}>{team ? team.name : 'No team'}</span>
                  </span>
                </button>
                <div className="admin-guest-actions">
                  <button
                    type="button"
                    className="admin-mini-btn"
                    onClick={() => toggleAdmin(p)}
                    disabled={isMe || busyId === p.id}
                    title={isMe ? "You can't change your own admin status" : undefined}
                  >
                    {p.is_admin ? 'Demote' : 'Make admin'}
                  </button>
                  <button
                    type="button"
                    className="admin-mini-btn is-danger"
                    onClick={() => remove(p)}
                    disabled={isMe || busyId === p.id}
                    title={isMe ? "You can't remove yourself" : undefined}
                  >
                    Remove
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
