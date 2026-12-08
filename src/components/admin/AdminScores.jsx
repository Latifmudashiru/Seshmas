import { useMemo, useState } from 'react'
import TeamSymbol from '../TeamSymbol'
import { supabase } from '../../supabase'
import { clearRounds, resetScores } from '../../gameActions'
import { useRounds } from '../../useRounds'
import { useScores } from '../../useScores'
import { QUIZ_TITLE, rankScores } from '../../quizLogic'
import ScoreSwiper from './ScoreSwiper'

const when = (iso) => {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
}

// Scores are admin-only and come in two separate kinds:
//   team points        team_scores only: round wins and the manual +/- below, plus the one point
//                      Kahoot Sesh gives its winning team. A team total never adds up its members.
//   individual points  scores only: Kahoot Sesh points, one list with every guest.
// Also the round history and a reset.
export default function AdminScores({ teamsState, players, notify }) {
  const { rounds, loaded } = useRounds()
  const scoreRows = useScores()
  const [busy, setBusy] = useState(false)

  const teams = useMemo(() => teamsState?.teams || [], [teamsState])
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams])
  const playersById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
  const board = useMemo(() => rankScores(scoreRows, players), [scoreRows, players])
  const rankings = useMemo(() => {
    const sorted = [...teams].sort((a, b) => b.totalPoints - a.totalPoints || String(a.name).localeCompare(String(b.name)))
    let place = 0
    return sorted.map((t, i) => {
      if (i === 0 || t.totalPoints !== sorted[i - 1].totalPoints) place = i + 1
      return { team: t, place }
    })
  }, [teams])

  async function handleReset() {
    if (!window.confirm('Reset ALL scores? Every team goes back to 0 points and all quiz points are cleared. This cannot be undone.')) return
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
      {/* Team rankings: every team, best first (ties share a place) */}
      {rankings.length > 0 && (
        <div className="host-card luxury-card">
          <div className="section-title-row">
            <h2 className="dash-section-title">Team points</h2>
            <span className="section-caption-tag">ADMIN ONLY</span>
          </div>
          <p className="host-note">Game rounds plus the {QUIZ_TITLE} team point. Not the guests&apos; own points.</p>
          <ol className="team-rank-list">
            {rankings.map(({ team: t, place }) => (
              <li
                key={t.id}
                className={`team-rank-row ${place <= 3 ? `is-top is-p${place}` : ''}`}
                style={{ '--team': t.color || '#DDA83A' }}
              >
                <span className="team-rank-place">{place}</span>
                <span className="team-rank-text">
                  <strong className="team-rank-name"><TeamSymbol team={t} />{t.name}</strong>
                  <span className="team-rank-sub">
                    {t.memberCount} {t.memberCount === 1 ? 'member' : 'members'}
                  </span>
                </span>
                <span className="team-rank-points">
                  {t.totalPoints}
                  <small>pts</small>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Individual points: only Kahoot Sesh gives them, every guest is listed */}
      {board.length > 0 && (
        <div className="host-card luxury-card">
          <div className="section-title-row">
            <h2 className="dash-section-title">{QUIZ_TITLE} points</h2>
            <span className="section-caption-tag">INDIVIDUAL</span>
          </div>
          <p className="host-note">Each guest&apos;s own points from {QUIZ_TITLE}. They do not count towards team points.</p>
          <ol className="team-rank-list">
            {board.map((s) => {
              const team = teamById.get(s.player.team_id)
              return (
                <li
                  key={s.player_id}
                  className={`team-rank-row ${s.points > 0 && s.rank <= 3 ? `is-top is-p${s.rank}` : ''}`}
                  style={{ '--team': team?.color || '#DDA83A' }}
                >
                  <span className="team-rank-place">{s.rank}</span>
                  <span className="team-rank-text">
                    <strong className="team-rank-name">{s.name}</strong>
                    {team && <span className="team-rank-sub">{team.name}</span>}
                  </span>
                  <span className="team-rank-points">
                    {s.points}
                    <small>pts</small>
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {/* Live scoring: swipe / tap each team, saves by itself */}
      {teams.length === 0 ? (
        <div className="host-card luxury-card">
          <p className="host-note">No teams yet. Create them in the Teams section.</p>
        </div>
      ) : (
        <ScoreSwiper teams={teams} notify={notify} />
      )}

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
            const picked = (r.picked_player_ids || [])
              .map((id) => playersById.get(id))
              .filter(Boolean)
              .map((p) => p.name)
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
                    {loser && picked.length === 0 && <p className="admin-round-picked">No drinkers on {loser.name}</p>}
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
