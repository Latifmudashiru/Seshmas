import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStandings } from '../useStandings'
import Avatar from './Avatar'
import SocialButtons from './SocialButtons'
import TeamModal from './TeamModal'
import { IconBack, IconShot } from './Icons'

export default function Profile({ playerId, viewerId, onBack, onOpenProfile, teamsState }) {
  const { ranked, loaded } = useStandings()
  const [showTeamModal, setShowTeamModal] = useState(false)
  const [modalFocusTeamId, setModalFocusTeamId] = useState(null)

  const player = ranked.find((p) => p.id === playerId)
  const isMe = viewerId && viewerId === playerId
  const isOnline = player ? (isMe || (player.status !== 'offline' && !player.offline)) : false

  // Find player's team
  const playerTeam = teamsState?.teams?.find((t) => t.members?.some((m) => m.id === playerId)) || null

  const openTeamPeek = (teamId = null) => {
    setModalFocusTeamId(teamId)
    setShowTeamModal(true)
  }

  return (
    <div
      className="profile-view"
      style={{
        position: 'relative',
        minHeight: '100%',
        overflow: 'hidden',
      }}
    >
      {/* Animated festive background */}
      <div
        className="profile-animated-backdrop"
        style={{
          position: 'absolute',
          inset: '-20px',
          backgroundImage: "linear-gradient(180deg, rgba(14, 5, 5, 0.72) 0%, rgba(10, 3, 3, 0.88) 100%), url('/profile-bg.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center top',
          backgroundRepeat: 'no-repeat',
          zIndex: 0,
          pointerEvents: 'none',
        }}
      />
      <header className="overlay-head" style={{ position: 'relative', zIndex: 1, borderBottom: 'none', background: 'transparent', padding: '16px 16px 8px' }}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              border: '1px solid rgba(221, 168, 58, 0.35)',
              borderRadius: '999px',
              background: 'rgba(20, 6, 8, 0.7)',
              backdropFilter: 'blur(10px)',
              color: 'var(--gold-light)',
              fontFamily: 'var(--font-heading)',
              fontSize: '11px',
              letterSpacing: '0.08em',
              padding: '7px 14px',
              cursor: 'pointer',
              textTransform: 'uppercase',
            }}
          >
            <IconBack size={13} /> Go Back
          </button>
        )}
      </header>

      <div className="overlay-scroll" style={{ position: 'relative', zIndex: 1 }}>
        {!loaded && <p className="muted center pad">Loading profile...</p>}
        {loaded && !player && <p className="error center pad">Guest not found.</p>}

        {player && (
          <div className="profile-card">
            <div
              className="profile-hero luxury-card"
              style={{
                marginTop: 8,
                background: 'rgba(18, 6, 6, 0.78)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(221, 168, 58, 0.35)',
              }}
            >
              <div style={{ position: 'relative' }}>
                <Avatar player={player} size={96} />
                <span
                  className={`guest-status-indicator ${isOnline ? 'online' : 'offline'}`}
                  style={{ width: 14, height: 14, bottom: 2, right: 2, borderWidth: 3 }}
                />
              </div>

              <h1 className="profile-name" style={{ fontFamily: 'var(--font-heading)', color: 'var(--gold-light)' }}>
                {player.name}
              </h1>
              <p
                className="profile-presence-tag"
                style={{ color: '#2ED573', fontSize: '11px', letterSpacing: '0.12em', fontWeight: 700 }}
              >
                {isOnline ? 'ACTIVE AT SESHMAS' : 'CONFIRMED ATTENDEE'}
              </p>

              <div className="stats" style={{ width: '100%', justifyContent: 'center' }}>
                <div style={{ background: 'rgba(30, 10, 10, 0.65)', border: '1px solid rgba(221, 168, 58, 0.25)' }}>
                  <b className="text-gold" style={{ fontFamily: 'var(--font-heading)', fontSize: '24px' }}>
                    {player.total || 0}
                  </b>
                  <span>points</span>
                </div>
                <div style={{ background: 'rgba(30, 10, 10, 0.65)', border: '1px solid rgba(221, 168, 58, 0.25)' }}>
                  <b style={{ fontFamily: 'var(--font-heading)', fontSize: '24px', color: 'var(--gold-light)' }}>
                    #{player.rank || 1}
                  </b>
                  <span>rank of {ranked.length}</span>
                </div>
              </div>
            </div>

            {/* Team Alliance Card & Peek Section */}
            <div
              className="profile-team-card luxury-card"
              style={{
                marginTop: 14,
                background: 'rgba(18, 6, 6, 0.78)',
                backdropFilter: 'blur(16px)',
                border: '1px solid rgba(221, 168, 58, 0.35)',
              }}
            >
              <div className="profile-team-header">
                <span className="section-caption-tag" style={{ color: 'var(--gold)', fontFamily: 'var(--font-heading)', letterSpacing: '0.14em' }}>
                  TOURNAMENT ALLIANCE
                </span>
                {playerTeam?.drinker_id === player.id && (
                  <span className="team-drinker-pill">
                    <IconShot size={12} /> Designated Drinker
                  </span>
                )}
              </div>

              {playerTeam ? (
                <div className="profile-team-info">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="team-color-dot" style={{ backgroundColor: playerTeam.color }} />
                    <div>
                      <h3 className="profile-team-name" style={{ color: playerTeam.color, fontFamily: 'var(--font-heading)' }}>
                        {playerTeam.name}
                      </h3>
                      <span className="profile-team-meta">
                        {playerTeam.memberCount} / {playerTeam.maxMembers} members · {playerTeam.totalPoints} team pts
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="profile-no-team-box">
                  <p className="no-team-warn">
                    {isMe
                      ? "You haven't been put in a team yet. The host will shuffle everyone into teams soon."
                      : `${player.name} hasn't been assigned a team yet.`}
                  </p>
                  {isMe && (
                    <motion.button
                      type="button"
                      className="btn-luxury-gold"
                      style={{ marginTop: 12, width: '100%' }}
                      onClick={() => openTeamPeek(null)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      transition={{ type: 'spring', damping: 20, stiffness: 400 }}
                    >
                      PEEK THE TEAMS →
                    </motion.button>
                  )}
                </div>
              )}
            </div>

            <h2
              className="section-label"
              style={{
                fontFamily: 'var(--font-heading)',
                color: 'var(--gold-light)',
                fontSize: '16px',
                letterSpacing: '0.08em',
                marginTop: 18,
                marginBottom: 8,
              }}
            >
              Connect on Socials
            </h2>
            {player.instagram ? (
              <SocialButtons player={player} />
            ) : (
              <div
                className="socials-empty-placeholder luxury-card"
                style={{
                  padding: '16px',
                  textAlign: 'center',
                  marginBottom: 16,
                  background: 'rgba(18, 6, 6, 0.78)',
                  border: '1px solid rgba(221, 168, 58, 0.25)',
                }}
              >
                <p style={{ color: 'var(--text-secondary)', fontSize: '13px', margin: 0 }}>
                  No Instagram or socials connected yet.
                </p>
              </div>
            )}

            <div className="profile-cta">
              {isMe ? (
                <div
                  className="this-is-you-luxury"
                  style={{
                    fontFamily: 'var(--font-heading)',
                    letterSpacing: '0.14em',
                    fontSize: '12px',
                    fontWeight: 700,
                    textAlign: 'center',
                    padding: '14px 20px',
                    borderRadius: '999px',
                    border: '1px solid rgba(221, 168, 58, 0.4)',
                    background: 'rgba(221, 168, 58, 0.12)',
                    color: 'var(--gold-light)',
                    textTransform: 'uppercase',
                  }}
                >
                  THIS IS YOUR PROFILE
                </div>
              ) : player.instagram ? (
                <motion.a
                  href={`https://www.instagram.com/${player.instagram.replace(/^@+/, '')}/?hl=en`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-luxury-gold"
                  style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                >
                  FOLLOW ON INSTAGRAM →
                </motion.a>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Team roster peek (read-only: teams are assigned by the host) */}
      <AnimatePresence>
        {showTeamModal && teamsState && (
          <TeamModal
            isOpen={showTeamModal}
            onClose={() => setShowTeamModal(false)}
            teamsState={teamsState}
            initialTeamId={modalFocusTeamId}
            onOpenProfile={onOpenProfile}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
