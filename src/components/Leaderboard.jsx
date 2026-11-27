import { STATUS_LABEL } from '../gameLogic'
import { teamPodiumEntries } from '../podiumData'
import Podium from './Podium'

// The Games tab: the games list from the database (view only) and what is on right now.
// Scores and standings live on the admin side.
export default function Leaderboard({ game, teamsState, isAdmin = false, onOpenAdmin }) {
  const { activeGames = [], status = 'idle', available = false, title } = game || {}
  const running = available && status !== 'idle'
  const currentId = running ? game.state?.game_id : null
  const teamPodium = teamPodiumEntries(teamsState?.teams)

  return (
    <section className="screen">
      <header className="screen-head">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1 className="screen-title-serif">Games</h1>
          <span className={`live ${running ? 'on' : ''}`} style={{ fontSize: '11px', letterSpacing: '0.06em' }}>
            <i className="live-dot" /> {running ? `${(STATUS_LABEL[status] || status).toUpperCase()}` : 'LOBBY'}
          </span>
        </div>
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
        {teamPodium.any ? (
          <Podium entries={teamPodium.entries} variant="team" showValues={isAdmin} className="quiz-podium" />
        ) : (
          <p className="game-card-type">No team points yet. The podium appears after the first round.</p>
        )}
      </div>

      {/* Games list (view only) */}
      <div className="games-timeline-container">
        <div className="timeline-intro luxury-card">
          <span className="brand-presents-text">GALA ITINERARY</span>
          <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', color: 'var(--gold-light)' }}>
            Games tonight
          </h3>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: 4 }}>
            Teams compete across the evening. The losing team draws the forfeit.
          </p>
        </div>

        {activeGames.length === 0 ? (
          <p className="muted center pad">The admins haven&apos;t announced any games yet.</p>
        ) : (
          <div className="timeline-cards-list">
            {activeGames.map((g, i) => {
              const isCurrent = currentId === g.id
              return (
                <div key={g.id} className={`timeline-game-card luxury-card ${isCurrent ? 'live-border' : ''}`}>
                  <div className="game-card-top-row">
                    <span className="game-round-pill">GAME {String(i + 1).padStart(2, '0')}</span>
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
