import { motion } from 'framer-motion'
import { IconTeams, IconTrophy, IconGuests, IconQR, IconShot, IconQuiz } from './Icons'

function quizSubtitle(s) {
  if (!s || !s.available) return 'Coming soon'
  const of = s.runQuestionCount || s.questionCount
  if (s.status === 'question' || s.status === 'reveal') return `Live now · Question ${s.questionNumber} of ${of}`
  if (s.status === 'finished') return 'Results are in'
  return 'Live trivia on your phone · waiting for the host'
}

export default function Dashboard({ guestName, guestCount, onlineCount, onNavigate, teamsState, isHost = false, onOpenHost, quizSummary = null, onOpenQuiz }) {
  const myTeam = teamsState?.myTeam
  const quizLive = !!quizSummary?.available && (quizSummary.status === 'question' || quizSummary.status === 'reveal')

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
          <div className="live-status-item">
            <span className="live-status-lbl">NEXT GAME</span>
            <strong className="live-status-val text-gold">Christmas Trivia</strong>
          </div>
          <div className="meta-divider-vertical" />
          <div className="live-status-item">
            <span className="live-status-lbl">YOUR ALLIANCE</span>
            <strong className="live-status-val" style={{ color: myTeam?.color || 'var(--text-primary)' }}>
              {myTeam?.name || 'No Team Yet'}
            </strong>
          </div>
        </div>
      </motion.div>

      {/* Host-only controls shortcut */}
      {isHost && (
        <div className="host-dash-card luxury-card">
          <span className="brand-presents-text">HOST MODE</span>
          <h2 className="host-dash-title">Host Controls</h2>
          <p className="host-dash-text">Shuffle teams, add late arrivals and run the Sesh Quiz.</p>
          <button
            type="button"
            className="btn-luxury-outline"
            style={{ width: '100%' }}
            onClick={onOpenHost}
          >
            Open host controls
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
            <span className="metric-num-gold">{guestCount || 24}</span>
            <span className="metric-label">Guests in House</span>
            <span className="metric-arrow">Guest List →</span>
          </div>

          <div
            className="metric-card luxury-card"
            onClick={() => onNavigate('board')}
            role="button"
            tabIndex={0}
          >
            <span className="metric-num-emerald" style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
              15 <span style={{ fontSize: '13px', fontWeight: 600, fontFamily: 'var(--font-sans)', letterSpacing: '0.04em', textTransform: 'uppercase', opacity: 0.85 }}>min</span>
            </span>
            <span className="metric-label">Till Next Game</span>
            <span className="metric-arrow">View Games →</span>
          </div>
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
                  {myTeam.name}
                </h3>
              </div>
              <div className="dash-team-score-badge">
                <span>{myTeam.totalPoints} PTS</span>
              </div>
            </div>

            <div className="dash-team-drinker-row">
              <span className="drinker-icon-wrap"><IconShot size={14} /></span>
              <span className="drinker-text">
                Dedicated Drinker: <strong>{myTeam.drinker?.name || 'Unassigned'}</strong>
              </span>
            </div>

            <div className="dash-team-action-bar">
              <button
                type="button"
                className="btn-luxury-outline"
                onClick={() => onNavigate('teams')}
                style={{ width: '100%' }}
              >
                View Team Roster ({myTeam.memberCount} / {myTeam.maxMembers})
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
                The host will shuffle every guest into one of the 4 teams. Peek the rosters meanwhile.
              </p>
            </div>
            <span className="btn-luxury-outline" style={{ flex: 'none' }}>View Teams →</span>
          </div>
        )}
      </div>

      {/* SECTION 4: Directory & Navigation Hub */}
      <div className="dash-section-wrap">
        <div className="section-title-row">
          <h2 className="dash-section-title">Quick Actions</h2>
        </div>

        <div className="dash-quick-nav-grid">
          <div
            className="quick-nav-box quick-nav-quiz luxury-card"
            onClick={() => onOpenQuiz?.()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onOpenQuiz?.()
              }
            }}
            role="button"
            tabIndex={0}
          >
            <div className="quick-nav-icon-wrap">
              <IconQuiz size={20} />
            </div>
            <div className="quick-nav-text">
              <strong>Sesh Quiz</strong>
              <span>{quizSubtitle(quizSummary)}</span>
            </div>
            {quizLive && <span className="game-status-pill live quick-nav-quiz-pill">LIVE</span>}
          </div>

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
              <span>4 teams · shuffled by the host</span>
            </div>
          </div>

          <div
            className="quick-nav-box luxury-card"
            onClick={() => onNavigate('board')}
            role="button"
            tabIndex={0}
          >
            <div className="quick-nav-icon-wrap">
              <IconTrophy size={20} />
            </div>
            <div className="quick-nav-text">
              <strong>Tournament Games</strong>
              <span>5 party rounds & standings</span>
            </div>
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
