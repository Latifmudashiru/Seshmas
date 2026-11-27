import { useMemo, useState } from 'react'
import { supabase } from '../../supabase'
import { addTeamPoints, clearRounds, resetScores } from '../../gameActions'
import { useRounds } from '../../useRounds'
import { useScores } from '../../useScores'
import { rankScores } from '../../quizLogic'
import Avatar from '../Avatar'
import Podium from '../Podium'
import { teamPodiumEntries } from '../../podiumData'

const CHIPS = [-5, -1, 1, 5]

const when = (iso) => {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
}

// Scores are admin-only and belong to teams (there are no individual points): team totals,
// round history, manual +/- points for a team, and a reset.
export default function AdminScores({ teamsState, players, notify }) {
  const { rounds, loaded } = useRounds()
  const scoreRows = useScores()
  const [teamId, setTeamId] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const teams = useMemo(() => teamsState?.teams || [], [teamsState])
  const teamsByPoints = useMemo(() => [...teams].sort((a, b) => b.totalPoints - a.totalPoints), [teams])
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams])
  const playersByName = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players])
  const teamPodium = useMemo(() => teamPodiumEntries(teams), [teams])
  const quizBoard = useMemo(() => rankScores(scoreRows, players), [scoreRows, players])

  async function apply(e) {
    e.preventDefault()
    if (!teamId) {
      notify('Choose a team first.', true)
      return
    }
    setBusy(true)
    const res = await addTeamPoints(supabase, teamId, amount, note)
    setBusy(false)
    if (res.error) {
      notify(res.error, true)
      return
    }
    const n = Math.round(Number(amount))
    notify(`${n > 0 ? '+' : ''}${n} points for ${teamById.get(teamId)?.name || 'the team'}`)
    setAmount('')
    setNote('')
  }

  async function handleReset() {
    if (!window.confirm('Reset ALL scores? Every team and every player goes back to 0 points. This cannot be undone.')) return
    setBusy(true)
    const res = await resetScores(supabase)
    setBusy(false)
    if (res.error) notify(res.error, true)
    else notify('All scores were reset')
  }

  async function handleClearRounds() {
    if (!window.confirm('Delete the whole round history?')) return
    const res = await clearRounds(supabase)
    if (res.error) notify(res.error, true)
    else notify('Round history cleared')
  }

  return (
    <>
      {/* Top 3 teams */}
      {teamPodium.any && (
        <div className="host-card luxury-card">
          <div className="section-title-row">
            <h2 className="dash-section-title">Team podium</h2>
          </div>
          <Podium entries={teamPodium.entries} variant="team" showValues className="quiz-podium" />
        </div>
      )}

      {/* Team totals */}
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Team totals</h2>
          <span className="section-caption-tag">ADMIN ONLY</span>
        </div>
        {teamsByPoints.length === 0 ? (
          <p className="host-note">No teams yet. Create them in the Teams section.</p>
        ) : (
          <ul className="host-team-list">
            {teamsByPoints.map((t, i) => (
              <li key={t.id} className="host-team-row">
                <span className="admin-rank">{i + 1}</span>
                <div className="host-team-text">
                  <strong className="host-team-name" style={{ color: t.color }}>
                    {t.name}
                  </strong>
                  <span className="host-team-drinker">
                    {t.memberCount} {t.memberCount === 1 ? 'member' : 'members'}
                  </span>
                </div>
                <span className="admin-points">{t.totalPoints}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Manual adjustment */}
      {teams.length > 0 && (
        <form className="host-card luxury-card" onSubmit={apply}>
          <div className="section-title-row">
            <h2 className="dash-section-title">Add or remove points</h2>
          </div>
          <label className="admin-field">
            <span>Team</span>
            <select className="admin-select" value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Choose...</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            <span>Points (negative removes)</span>
            <input
              className="admin-input"
              type="number"
              inputMode="numeric"
              step="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 5 or -2"
            />
          </label>
          <div className="admin-chip-row">
            {CHIPS.map((c) => (
              <button key={c} type="button" className="admin-chip" onClick={() => setAmount(String(c))}>
                {c > 0 ? `+${c}` : c}
              </button>
            ))}
          </div>
          <label className="admin-field">
            <span>Note (optional)</span>
            <input
              className="admin-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Admin adjustment"
              maxLength={80}
            />
          </label>
          <button type="submit" className="btn-luxury-gold" disabled={busy || !teamId || !amount}>
            Apply points
          </button>
        </form>
      )}

      {/* Individual quiz points (only the quiz awards these) */}
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Individual quiz points</h2>
          <span className="section-caption-tag">QUIZ ONLY</span>
        </div>
        {quizBoard.length === 0 ? (
          <p className="host-note">No quiz points yet. Players earn them by answering the Sesh Quiz.</p>
        ) : (
          <ul className="host-person-list">
            {quizBoard.map((r) => (
              <li key={r.player_id} className="host-person-row is-static">
                <span className="admin-rank">{r.rank}</span>
                <Avatar player={r.player} size={34} />
                <span className="host-person-name">{r.name}</span>
                <span className="admin-points">{r.points}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Round history */}
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Round history</h2>
          <span className="section-caption-tag">{rounds.length} rounds</span>
        </div>
        {loaded && rounds.length === 0 && <p className="host-note">No rounds played yet.</p>}
        <ul className="admin-round-list">
          {rounds.map((r) => {
            const winner = teamById.get(r.winner_team_id)
            const loser = teamById.get(r.loser_team_id)
            const picked = (r.picked_player_ids || []).map((id) => playersByName.get(id)).filter(Boolean)
            return (
              <li key={r.id} className="admin-round">
                <div className="admin-round-head">
                  <strong>{r.game_title}</strong>
                  <span>{when(r.started_at)}</span>
                </div>
                {r.ended_at ? (
                  <>
                    <p>
                      Winner:{' '}
                      {winner ? <strong style={{ color: winner.color }}>{winner.name}</strong> : <em>none</em>}
                    </p>
                    <p>
                      Loser: {loser ? <strong style={{ color: loser.color }}>{loser.name}</strong> : <em>none</em>}
                      {r.pick_count > 0 && ` · ${r.pick_count} drawn`}
                    </p>
                    {picked.length > 0 && <p className="admin-round-picked">Drawn: {picked.join(', ')}</p>}
                  </>
                ) : (
                  <p className="admin-sub">In progress</p>
                )}
              </li>
            )
          })}
        </ul>
      </div>

      {/* Danger zone */}
      <div className="host-footer admin-danger">
        <button type="button" className="link danger" onClick={handleReset} disabled={busy}>
          Reset all scores
        </button>
        {rounds.length > 0 && (
          <button type="button" className="link danger" onClick={handleClearRounds}>
            Clear round history
          </button>
        )}
      </div>
    </>
  )
}
