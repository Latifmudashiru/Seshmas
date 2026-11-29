import { STATUS_LABEL } from '../gameLogic'
import TeamSymbol from './TeamSymbol'
import { IconTrophy } from './Icons'

// The Games tab: what is on right now, every team's points, and the games list (view only).
export default function Leaderboard({ game, teamsState, isAdmin = false, onOpenAdmin }) {
  const { activeGames = [], nextGame = null, status = 'idle', available = false, title } = game || {}
  // Guests only get a peek at the next game; admins see the whole line-up.
  const shownGames = isAdmin ? activeGames : nextGame ? [nextGame] : []
  const running = available && status !== 'idle'
  const currentId = running ? game.state?.game_id : null
  const teams = teamsState?.teams || []
  const sortedTeams = [...teams].sort((a, b) => (b.totalPoints || 0) - (a.totalPoints || 0))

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

      {/* Team points: everyone can see the standings (ties share a place) */}
      {sortedTeams.length > 0 && (
        <div className="team-standings-card luxury-card">
          <div className="team-standings-head">
            <IconTrophy size={18} />
            <span className="brand-presents-text" style={{ fontSize: '11px' }}>
              TEAM POINTS
            </span>
          </div>
          <div className="team-scores-stack">
            {sortedTeams.map((t, idx) => {
              const pts = t.totalPoints || 0
              const place = sortedTeams.findIndex((o) => (o.totalPoints || 0) === pts) + 1 || idx + 1
              return (
                <div key={t.id} className="team-score-line">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <span className="team-rank-digit">{place}</span>
                    <strong style={{ color: t.color }}>
                      <TeamSymbol team={t} />
                      {t.name}
                    </strong>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                      ({t.memberCount || 0} {t.memberCount === 1 ? 'member' : 'members'})
                    </span>
                  </div>
                  <span className="team-score-pill" style={{ color: t.color, borderColor: `${t.color}55` }}>
                    {pts} PTS
                  </span>
                </div>
              )
            })}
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
