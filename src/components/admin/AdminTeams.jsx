import { useState } from 'react'
import { supabase } from '../../supabase'
import { TEAM_COLORS, TEAM_NAME_MAX, TEAM_TAGLINE_MAX, createTeam, deleteTeam, movePlayer, updateTeam } from '../../teamActions'
import Avatar from '../Avatar'
import DrinkerPanel from './DrinkerPanel'

// ---------- create / edit form ----------

function TeamForm({ initial, onSave, onCancel, submitLabel }) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const res = await onSave(draft)
    setSaving(false)
    if (res?.error) setError(res.error)
  }

  return (
    <form className="admin-game-form team-form-compact" onSubmit={submit}>
      <label className="admin-field">
        <span>Team name</span>
        <input
          className="admin-input"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          maxLength={TEAM_NAME_MAX}
          placeholder="e.g. Team Mistletoe"
          autoFocus
          required
        />
      </label>
      <div className="admin-field">
        <span>Color</span>
        <div className="admin-swatches" role="radiogroup" aria-label="Team color">
          {TEAM_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={draft.color === c}
              aria-label={c}
              className={`admin-swatch ${draft.color === c ? 'is-picked' : ''}`}
              style={{ backgroundColor: c }}
              onClick={() => setDraft({ ...draft, color: c })}
            />
          ))}
        </div>
      </div>
      <label className="admin-field">
        <span>Tagline (optional)</span>
        <input
          className="admin-input"
          value={draft.tagline}
          onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
          maxLength={TEAM_TAGLINE_MAX}
          placeholder="e.g. Silent Night, Deadly Strategy"
        />
      </label>
      {error && (
        <div className="join-error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="admin-btn-row">
        <button type="submit" className="btn-luxury-gold" disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </button>
        <button type="button" className="btn-luxury-outline" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

// ---------- the section ----------

// Create and edit teams, shuffle, late arrivals, move a player by hand, set each drinker.
export default function AdminTeams({ teamsState, players, notify, onOpenProfile }) {
  const [busy, setBusy] = useState(null) // 'shuffle' | 'assign' | null
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [moveQuery, setMoveQuery] = useState('')
  const {
    teams = [],
    unassigned = [],
    playerCount = 0,
    teamsReady = false,
    shuffleTeams,
    assignUnassigned,
  } = teamsState || {}
  const k = unassigned.length

  const nextColor = () => TEAM_COLORS.find((c) => !teams.some((t) => t.color === c)) || TEAM_COLORS[teams.length % TEAM_COLORS.length]

  async function create(draft) {
    const res = await createTeam(supabase, draft)
    if (!res.error) {
      setAdding(false)
      notify(`${draft.name.trim()} created`)
    }
    return res
  }

  async function save(id, draft) {
    const res = await updateTeam(supabase, id, draft)
    if (!res.error) {
      setEditingId(null)
      notify('Team saved')
    }
    return res
  }

  async function remove(t) {
    const msg =
      t.memberCount > 0
        ? `Delete ${t.name}? Its ${t.memberCount} ${t.memberCount === 1 ? 'member becomes' : 'members become'} teamless and its points are deleted.`
        : `Delete ${t.name}? Its points are deleted.`
    if (!window.confirm(msg)) return
    const res = await deleteTeam(supabase, t.id)
    if (res.error) notify(res.error, true)
    else notify(`${t.name} deleted`)
  }

  async function handleShuffle() {
    const ok = window.confirm(
      `Shuffle all ${playerCount} guests into ${teams.length} ${teams.length === 1 ? 'team' : 'teams'}? Current teams will be replaced and dedicated drinkers cleared.`,
    )
    if (!ok) return
    setBusy('shuffle')
    const res = await shuffleTeams()
    setBusy(null)
    if (res?.error) {
      notify(res.error, true)
    } else {
      const counts = (res?.sizes || []).map((s) => s.count).join(' / ')
      notify(`Teams shuffled · ${counts}`)
    }
  }

  async function handleAssign() {
    setBusy('assign')
    const res = await assignUnassigned()
    setBusy(null)
    if (res?.error) {
      notify(res.error, true)
    } else {
      const n = res?.assigned ?? 0
      notify(n === 0 ? 'Everyone is already on a team' : `Added ${n} ${n === 1 ? 'player' : 'players'} to the smallest teams`)
    }
  }

  const mq = moveQuery.trim().toLowerCase()
  const moveMatches = mq
    ? players.filter((p) => {
        const team = teams.find((t) => t.id === p.team_id)
        return [p.name, p.instagram, team?.name].some((v) => v && String(v).toLowerCase().includes(mq))
      })
    : players

  async function handleMove(p, teamId) {
    const res = await movePlayer(supabase, p.id, teamId || null)
    if (res.error) notify(res.error, true)
  }

  return (
    <>
      {/* Teams */}
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Teams</h2>
          <span className="section-caption-tag">{teams.length} {teams.length === 1 ? 'team' : 'teams'}</span>
        </div>

        {teams.length === 0 && !adding && (
          <p className="host-note">No teams yet. Create the first team to get started.</p>
        )}

        <ul className="host-team-list">
          {teams.map((t) => (
            <li key={t.id} className={`host-team-row admin-team-row team-compact-row ${editingId === t.id ? 'is-editing' : ''}`}>
              {editingId === t.id ? (
                <div className="admin-team-edit">
                  <TeamForm
                    initial={{ name: t.name, color: t.color || TEAM_COLORS[0], tagline: t.tagline || '' }}
                    onSave={(draft) => save(t.id, draft)}
                    onCancel={() => setEditingId(null)}
                    submitLabel="Save team"
                  />
                </div>
              ) : (
                <>
                  <span className="team-color-dot" style={{ backgroundColor: t.color }} />
                  <div className="team-compact-text">
                    <strong className="team-compact-name" style={{ color: t.color }}>
                      {t.name}
                    </strong>
                    <span className="team-compact-sub">
                      {t.memberCount} {t.memberCount === 1 ? 'member' : 'members'}
                      {t.tagline ? ` · ${t.tagline}` : ''}
                    </span>
                  </div>
                  <div className="team-compact-tools">
                    <button type="button" className="team-icon-btn" onClick={() => setEditingId(t.id)} aria-label={`Edit ${t.name}`} title="Edit">
                      ✎
                    </button>
                    <button type="button" className="team-icon-btn is-danger" onClick={() => remove(t)} aria-label={`Delete ${t.name}`} title="Delete">
                      ✕
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>

        {adding ? (
          <TeamForm
            initial={{ name: '', color: nextColor(), tagline: '' }}
            onSave={create}
            onCancel={() => setAdding(false)}
            submitLabel="Create team"
          />
        ) : (
          <button type="button" className="btn-luxury-outline host-btn-block" onClick={() => setAdding(true)}>
            Create a team
          </button>
        )}
      </div>

      {teamsReady && <DrinkerPanel teams={teams} notify={notify} />}

      {/* Shuffle + late arrivals */}
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Assign guests</h2>
          <span className="section-caption-tag">{playerCount} guests</span>
        </div>

        <button
          type="button"
          className="btn-luxury-gold"
          onClick={handleShuffle}
          disabled={busy !== null || !teamsReady || playerCount === 0}
        >
          {busy === 'shuffle' ? 'Shuffling...' : 'Shuffle teams'}
        </button>
        {!teamsReady && <p className="host-note">Create some teams first, then shuffle everyone into them.</p>}

        {teamsReady && (
          <>
            <div className="host-subhead">Unassigned ({k})</div>
            {k > 0 ? (
              <>
                <ul className="host-person-list">
                  {unassigned.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="host-person-row" onClick={() => onOpenProfile?.(p.id)}>
                        <Avatar player={p} size={34} />
                        <span className="host-person-name">{p.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="btn-luxury-outline host-btn-block"
                  onClick={handleAssign}
                  disabled={busy !== null}
                >
                  {busy === 'assign' ? 'Adding...' : `Add unassigned players (${k})`}
                </button>
              </>
            ) : (
              <p className="host-note">{playerCount === 0 ? 'Nobody has joined yet.' : 'Everyone is on a team.'}</p>
            )}
          </>
        )}
      </div>

      {/* Move a guest by hand */}
      {teamsReady && players.length > 0 && (
        <div className="host-card luxury-card">
          <div className="section-title-row">
            <h2 className="dash-section-title">Move a guest</h2>
          </div>
          <div className="admin-search">
            <input
              className="admin-input"
              type="search"
              value={moveQuery}
              onChange={(e) => setMoveQuery(e.target.value)}
              placeholder="Find a guest"
              aria-label="Find a guest to move"
            />
            {moveQuery && (
              <button type="button" className="admin-search-clear" onClick={() => setMoveQuery('')} aria-label="Clear search">
                ×
              </button>
            )}
          </div>
          {moveMatches.length === 0 && <p className="host-note">No guest matches "{moveQuery.trim()}".</p>}
          <ul className="host-person-list">
            {moveMatches.map((p) => (
              <li key={p.id} className="admin-move-row">
                <Avatar player={p} size={34} />
                <span className="host-person-name">{p.name}</span>
                <select
                  className="admin-select admin-move-select"
                  value={teams.some((t) => t.id === p.team_id) ? p.team_id : ''}
                  onChange={(e) => handleMove(p, e.target.value)}
                  aria-label={`Team for ${p.name}`}
                >
                  <option value="">No team</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
