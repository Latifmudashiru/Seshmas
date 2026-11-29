import { useEffect, useState } from 'react'
import TeamSymbol from './TeamSymbol'
import { motion } from 'framer-motion'
import { IconTeams, IconGuests, IconQR, IconShot, IconTrophy } from './Icons'

export default function Dashboard({ guestName, guestCount, onNavigate, teamsState, isAdmin = false, onOpenAdmin, game }) {
  const myTeam = teamsState?.myTeam
  const allGames = game?.activeGames || []
  // Guests only see the next game; admins see the whole line-up.
  const activeGames = isAdmin ? allGames : game?.nextGame ? [game.nextGame] : []
  const running = game?.available && game.status !== 'idle'

  return (
    <section className="dashboard-view">
      {/* SECTION 1: Event Hero */}
      <motion.div
        className="dash-hero-card luxury-card"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <div className="dash-hero-meta-bar">
          <span className="brand-presents-text">PGLA PRESENTS</span>
        </div>

        <div className="dash-hero-title-block">
          <h1 className="dash-welcome-name">Welcome, {guestName || 'Guest'}</h1>
          <p className="dash-event-subtitle">SeshMas Christmas Party</p>
        </div>

        {/* Live Party Status Banner */}
        <div className="dash-party-live-status">
          <HeroGameStatus game={game} running={running} />
          <div className="meta-divider-vertical" />
          <div className="live-status-item">
            <span className="live-status-lbl">YOUR ALLIANCE</span>
            <strong className="live-status-val" style={{ color: myTeam?.color || 'var(--text-primary)' }}>
              <TeamSymbol team={myTeam} />
              {myTeam?.name || 'No Team Yet'}
            </strong>
          </div>
        </div>
      </motion.div>

      {/* Admin-only controls shortcut */}
      {isAdmin && (
        <div className="host-dash-card luxury-card">
          <span className="brand-presents-text">ADMIN</span>
          <h2 className="host-dash-title">Admin Controls</h2>
          <p className="host-dash-text">Run games, see scores, shuffle teams and manage guests.</p>
          <button type="button" className="btn-luxury-outline" style={{ width: '100%' }} onClick={onOpenAdmin}>
            Open admin controls
          </button>
        </div>
      )}

      {/* SECTION 2: Party Overview Metrics */}
      <div className="dash-section-wrap">
        <div className="section-title-row">
          <h2 className="dash-section-title">Party Overview</h2>
          <span className="section-caption-tag">Live Sync</span>
        </div>

        <div className="dash-metrics-grid">
          <div
            className="metric-card luxury-card"
            onClick={() => onNavigate('guests')}
            role="button"
            tabIndex={0}
          >
            <span className="metric-num-gold">{guestCount}</span>
            <span className="metric-label">Guests in House</span>
            <span className="metric-arrow">Guest List →</span>
          </div>

          <NextGameMetric game={game} running={running} onOpen={() => onNavigate('board')} />
        </div>
      </div>

      {/* SECTION 3: My Team & Dedicated Drinker Status */}
      <div className="dash-section-wrap">
        <div className="section-title-row">
          <h2 className="dash-section-title">Team Status</h2>
          <span className="section-caption-tag" style={{ color: 'var(--gold)' }}>
            Tournament
          </span>
        </div>

        {myTeam ? (
          <div className="dash-my-team-box luxury-card">
            <div className="dash-team-header-row">
              <div>
                <span className="my-team-pill" style={{ color: myTeam.color }}>YOUR TEAM</span>
                <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '18px', color: myTeam.color, marginTop: 4 }}>
                  <TeamSymbol team={myTeam} />
                  {myTeam.name}
                </h3>
              </div>
              {isAdmin && (
                <div className="dash-team-score-badge">
                  <span>{myTeam.totalPoints} PTS</span>
                </div>
              )}
            </div>

            {/* drinkers are revealed on the TV when a game starts: admins only here */}
            {isAdmin && (
              <div className="dash-team-drinker-row">
                <span className="drinker-icon-wrap"><IconShot size={14} /></span>
                <span className="drinker-text">
                  Dedicated Drinkers: <strong>{myTeam.drinkerNames || 'Unassigned'}</strong>
                </span>
              </div>
            )}

            <div className="dash-team-action-bar">
              <button
                type="button"
                className="btn-luxury-outline"
                onClick={() => onNavigate('teams')}
                style={{ width: '100%' }}
              >
                View Team Roster ({myTeam.memberCount})
              </button>
            </div>
          </div>
        ) : (
          <div
            className="dash-no-team-card luxury-card"
            onClick={() => onNavigate('teams')}
            role="button"
            tabIndex={0}
          >
            <div>
              <strong style={{ fontSize: '15px', color: 'var(--gold-light)' }}>Teams Are Coming</strong>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: 2 }}>
                The admin will put you on a team. Peek the rosters meanwhile.
              </p>
            </div>
            <span className="btn-luxury-outline" style={{ flex: 'none' }}>View Teams →</span>
          </div>
        )}
      </div>

      {/* SECTION 4: Games tonight (view only) */}
      <div className="dash-section-wrap">
        <div className="section-title-row">
          <h2 className="dash-section-title">{isAdmin ? 'Games tonight' : 'Up next'}</h2>
          {isAdmin && <span className="section-caption-tag">{activeGames.length} games</span>}
        </div>

        {activeGames.length === 0 ? (
          <div className="dash-games-empty luxury-card">
            <IconTrophy size={18} />
            <span>
              {isAdmin || allGames.length === 0
                ? 'The admins haven’t announced any games yet.'
                : 'That’s every game for tonight. Keep the party going!'}
            </span>
          </div>
        ) : (
          <ul className="dash-games-list">
            {activeGames.map((g) => {
              const isCurrent = running && game.state?.game_id === g.id
              return (
                <li key={g.id} className={`dash-game-card luxury-card ${isCurrent ? 'is-current' : ''}`}>
                  <div className="dash-game-text">
                    <strong>{g.title}</strong>
                    {g.description && <span>{g.description}</span>}
                  </div>
                  {isCurrent && <span className="game-status-pill live">LIVE</span>}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* SECTION 5: Quick Actions (navigation) */}
      <div className="dash-section-wrap">
        <div className="section-title-row">
          <h2 className="dash-section-title">Quick Actions</h2>
        </div>

        <div className="dash-quick-nav-grid">
          <div
            className="quick-nav-box luxury-card"
            onClick={() => onNavigate('teams')}
            role="button"
            tabIndex={0}
          >
            <div className="quick-nav-icon-wrap">
              <IconTeams size={20} />
            </div>
            <div className="quick-nav-text">
              <strong>Teams & Rosters</strong>
              <span>{teamsState?.teams?.length ? `${teamsState.teams.length} ${teamsState.teams.length === 1 ? 'team' : 'teams'}` : 'Teams are set by the admin'}</span>
            </div>
            <span className="quick-nav-chevron" aria-hidden="true">›</span>
          </div>

          <div
            className="quick-nav-box luxury-card"
            onClick={() => onNavigate('guests')}
            role="button"
            tabIndex={0}
          >
            <div className="quick-nav-icon-wrap">
              <IconGuests size={20} />
            </div>
            <div className="quick-nav-text">
              <strong>Party Guests</strong>
              <span>Discover & see Instagrams</span>
            </div>
            <span className="quick-nav-chevron" aria-hidden="true">›</span>
          </div>

          <div
            className="quick-nav-box luxury-card"
            onClick={() => onNavigate('qr')}
            role="button"
            tabIndex={0}
          >
            <div className="quick-nav-icon-wrap">
              <IconQR size={20} />
            </div>
            <div className="quick-nav-text">
              <strong>My QR Pass</strong>
              <span>Instant Instagram sharing</span>
            </div>
            <span className="quick-nav-chevron" aria-hidden="true">›</span>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="dash-legal-footer">
        <span>PRESENTED BY PGLA · PRIVATE SOCIAL EXPERIENCE</span>
      </footer>
    </section>
  )
}

// "Time till next game" tile: counts down to the time an admin set, links to the Games tab.
function formatLeft(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = total % 60
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  return `${m}:${String(sec).padStart(2, '0')}`
}

// Ms until the admin-set next-game time (server clock), ticking every second. null = no time set.
function useNextGameLeft(game, running) {
  const at = game?.nextGameAt ? Date.parse(game.nextGameAt) : null
  const offset = game?.serverOffsetMs || 0
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!at || running) return undefined
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [at, running])
  return at ? at - (now + offset) : null
}

const REVEAL_BEFORE_MS = 2 * 60 * 1000

// Hero "GAME" slot: a countdown to the next game, and the game's name only in the last 2 minutes.
function HeroGameStatus({ game, running }) {
  const left = useNextGameLeft(game, running)
  const title = game?.nextGame?.title
  let label
  let value
  if (running) {
    label = 'NOW PLAYING'
    value = game.title || 'Game on'
  } else if (left != null && left > REVEAL_BEFORE_MS) {
    label = 'NEXT GAME IN'
    value = formatLeft(left)
  } else if (left != null && left > 0) {
    label = `STARTING IN ${formatLeft(left)}`
    value = title || 'Next game'
  } else if (left != null) {
    label = 'STARTING NOW'
    value = title || 'Next game'
  } else {
    label = 'NEXT GAME'
    value = 'Coming soon'
  }
  return (
    <div className="live-status-item">
      <span className="live-status-lbl">{label}</span>
      <strong className="live-status-val text-gold" style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </strong>
    </div>
  )
}

function NextGameMetric({ game, running, onOpen }) {
  const at = game?.nextGameAt ? Date.parse(game.nextGameAt) : null
  const offset = game?.serverOffsetMs || 0
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!at || running) return undefined
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [at, running])

  const left = at ? at - (now + offset) : null
  let value
  let label
  if (running) {
    value = 'LIVE'
    label = 'Game on now'
  } else if (left == null) {
    value = 'Soon'
    label = 'Till Next Game'
  } else if (left <= 0) {
    value = 'Now'
    label = 'Next game any second'
  } else {
    value = formatLeft(left)
    label = 'Till Next Game'
  }

  return (
    <div
      className="metric-card luxury-card"
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen()}
      role="button"
      tabIndex={0}
    >
      <span className="metric-num-emerald" style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      <span className="metric-label">{label}</span>
      <span className="metric-arrow" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {game?.nextGame && !running ? `${game.nextGame.title} →` : 'Games →'}
      </span>
    </div>
  )
}
