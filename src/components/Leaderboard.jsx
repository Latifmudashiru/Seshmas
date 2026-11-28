import { STATUS_LABEL } from '../gameLogic'
import { teamPodiumEntries } from '../podiumData'
import Podium from './Podium'
import { IconTrophy } from './Icons'

// The Games tab: what is on right now, the team podium, and the games list from the database
// (view only). Points are admin-only: everyone sees who is on the podium, admins also see the
// numbers, the teams below the podium and the roster points.
export default function Leaderboard({ game, teamsState, isAdmin = false, onOpenAdmin }) {
  const { activeGames = [], nextGame = null, status = 'idle', available = false, title } = game || {}
  // Guests only get a peek at the next game; admins see the whole line-up.
  const shownGames = isAdmin ? activeGames : nextGame ? [nextGame] : []
  const running = available && status !== 'idle'
  const currentId = running ? game.state?.game_id : null
  const teams = teamsState?.teams || []
  const teamPodium = teamPodiumEntries(teams)
  const sortedTeams = [...teams].sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0))
  const restTeams = sortedTeams.slice(3)

  return (
    <section className="screen games-screen">
      <header className="screen-head">
        <h1 className="screen-title-serif">Tournament Games</h1>
        <p>What&apos;s on tonight. The admins start each round and every phone follows along.</p>
      </header>

      {/* Current status */}
      <div className={`timeline-game-card luxury-card ${running ? 'live-border' : ''}`}>
        <div className="game-card-top-row">
          <span className="game-round-pill">RIGHT NOW</span>
          <span className={`game-status-pill ${running ? 'live' : 'upcoming'}`}>
            {running ? (STATUS_LABEL[status] || status).toUpperCase() : 'LOBBY'}
          </span>
        </div>
        <h3 className="game-card-title">{running ? title || 'Game on' : 'No game running'}</h3>
        <p className="game-card-type">
          {running ? 'The round is on. Follow the game screen.' : 'Mingle, grab a drink. The next game starts when an admin says so.'}
        </p>
        {isAdmin && (
          <button type="button" className="btn-luxury-outline quiz-card-btn" onClick={onOpenAdmin}>
            Open admin games
          </button>
        )}
      </div>

      {/* Top 3 teams (everyone sees the order; only admins see the points) */}
      <div className="timeline-game-card luxury-card">
        <div className="game-card-top-row">
          <span className="game-round-pill">TEAM PODIUM</span>
        </div>
        {teams.length === 0 ? (
          <div style={{ padding: '20px 8px', textAlign: 'center' }}>
            <IconTrophy size={36} style={{ opacity: 0.4, margin: '0 auto 12px', display: 'block', color: 'var(--gold)' }} />
            <h3 style={{ fontFamily: 'var(--font-heading)', color: 'var(--gold-light)', fontSize: '18px', marginBottom: '6px' }}>
              No Teams Yet
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '13px', margin: 0 }}>
              The admin hasn&apos;t created any teams yet.
            </p>
          </div>
        ) : teamPodium.any ? (
          <>
            <Podium entries={teamPodium.entries} variant="team" showValues={isAdmin} grand />

            {/* Rest of the teams (admin only: it would be a full ranking) */}
            {isAdmin && restTeams.length > 0 && (
              <div className="list">
                {restTeams.map((team, idx) => (
                  <div className="rank-row" key={team.id}>
                    <span className="rank-num">{idx + 4}</span>
                    <div className="rank-who" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        style={{ width: 14, height: 14, borderRadius: '50%', backgroundColor: team.color, flexShrink: 0 }}
                      />
                      <strong style={{ color: team.color }}>{team.name}</strong>
                    </div>
                    <span className="score">{team.totalPoints || 0}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="game-card-type">No team points yet. The podium appears after the first round.</p>
        )}
      </div>

      {/* Full roster breakdown (admin only) */}
      {isAdmin && sortedTeams.length > 0 && (
        <div className="team-standings-card luxury-card">
          <div className="team-standings-head">
            <IconTrophy size={18} />
            <span className="brand-presents-text" style={{ fontSize: '11px' }}>
              ALLIANCE ROSTER POINTS
            </span>
          </div>
          <div className="team-scores-stack">
            {sortedTeams.map((t, idx) => (
              <div key={t.id} className="team-score-line">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="team-rank-digit">{idx + 1}</span>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: t.color }} />
                  <strong style={{ color: t.color }}>{t.name}</strong>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>({t.memberCount || 0} members)</span>
                </div>
                <span className="team-score-pill" style={{ color: t.color, borderColor: `${t.color}55` }}>
                  {t.totalPoints || 0} PTS
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Games list (view only) */}
      <div className="games-timeline-container">
        <div className="timeline-intro luxury-card">
          <span className="brand-presents-text">{isAdmin ? 'GALA ITINERARY' : 'COMING UP'}</span>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', color: 'var(--gold-light)' }}>
            {isAdmin ? 'Games tonight' : 'Next game'}
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: 4 }}>
            Teams compete across the evening. The losing team draws the forfeit.
          </p>
        </div>

        {shownGames.length === 0 ? (
          <p className="muted center games-empty">
            {isAdmin || activeGames.length === 0
              ? 'The admins haven’t announced any games yet.'
              : 'That’s every game for tonight. Keep the party going!'}
          </p>
        ) : (
          <div className="timeline-cards-list">
            {shownGames.map((g, i) => {
              const isCurrent = currentId === g.id
              return (
                <div key={g.id} className={`timeline-game-card luxury-card ${isCurrent ? 'live-border' : ''}`}>
                  <div className="game-card-top-row">
                    <span className="game-round-pill">{isAdmin ? `GAME ${String(i + 1).padStart(2, '0')}` : 'UP NEXT'}</span>
                    {isCurrent && <span className="game-status-pill live">LIVE NOW</span>}
                  </div>
                  <h3 className="game-card-title">{g.title}</h3>
                  {g.description && <p className="game-card-type">{g.description}</p>}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
