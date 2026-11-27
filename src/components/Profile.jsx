import { useState } from 'react'
import { usePlayers } from '../usePlayers'
import Avatar from './Avatar'
import SocialButtons from './SocialButtons'
import TeamModal from './TeamModal'
import { IconBack, IconTeams, IconShot } from './Icons'

export default function Profile({ playerId, viewerId, onBack, onOpenProfile, teamsState, isAdmin = false }) {
  const { players, loaded } = usePlayers()
  const [showTeamModal, setShowTeamModal] = useState(false)
  const [modalFocusTeamId, setModalFocusTeamId] = useState(null)

  const player = players.find((p) => p.id === playerId)
  const isMe = viewerId && viewerId === playerId

  // Find player's team
  const playerTeam = teamsState?.teams?.find((t) => t.members?.some((m) => m.id === playerId)) || null

  const openTeamPeek = (teamId = null) => {
    setModalFocusTeamId(teamId)
    setShowTeamModal(true)
  }

  return (
    <div className="profile-view">
      <header className="overlay-head">
        {onBack ? (
          <button type="button" className="btn-icon" onClick={onBack} aria-label="Back">
            <IconBack size={22} />
          </button>
        ) : (
          <div style={{ width: 44 }} />
        )}
        <span className="overlay-title">{isMe ? 'My Profile' : (player?.name || 'Guest Profile')}</span>
        <div style={{ width: 44 }} />
      </header>

      <div className="overlay-scroll">
        {!loaded && <p className="muted center pad">Loading profile...</p>}
        {loaded && !player && <p className="error center pad">Guest not found.</p>}

        {player && (
          <div className="profile-card">
            <div className="profile-hero luxury-card" style={{ marginTop: 8 }}>
              <Avatar player={player} size={96} />

              <h1 className="profile-name" style={{ fontFamily: 'var(--font-heading)' }}>
                {player.name}
              </h1>
              <p className="profile-presence-tag">{isAdmin && player.is_admin ? 'ADMIN' : 'CONFIRMED ATTENDEE'}</p>
            </div>

            {/* Team Alliance Card & Peek Section */}
            <div className="profile-team-card luxury-card" style={{ marginTop: 14 }}>
              <div className="profile-team-header">
                <span className="section-caption-tag" style={{ color: 'var(--gold)' }}>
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
                      <h3 className="profile-team-name" style={{ color: playerTeam.color }}>
                        {playerTeam.name}
                      </h3>
                      <span className="profile-team-meta">
                        {playerTeam.memberCount} {playerTeam.memberCount === 1 ? 'member' : 'members'}{isAdmin ? ` · ${playerTeam.totalPoints} team pts` : ''}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-profile-team-action"
                    onClick={() => openTeamPeek(playerTeam.id)}
                  >
                    <IconTeams size={15} />
                    {isMe ? 'Peek Teams' : `Peek ${playerTeam.name}`}
                  </button>
                </div>
              ) : (
                <div className="profile-no-team-box">
                  <p className="no-team-warn">
                    {isMe
                      ? "You haven't been put in a team yet. The admin will put you on a team."
                      : `${player.name} hasn't been assigned a team yet.`}
                  </p>
                  {isMe && (
                    <button
                      type="button"
                      className="btn-luxury-gold"
                      style={{ marginTop: 10, width: '100%' }}
                      onClick={() => openTeamPeek(null)}
                    >
                      PEEK THE TEAMS →
                    </button>
                  )}
                </div>
              )}
            </div>

            <h2 className="section-label">Connect on Socials</h2>
            <SocialButtons player={player} />

            <div className="profile-cta">
              {isMe ? (
                <div className="this-is-you">
                  THIS IS YOUR PROFILE
                </div>
              ) : player.instagram ? (
                <a
                  href={`https://www.instagram.com/${player.instagram.replace(/^@+/, '')}/?hl=en`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-luxury-gold"
                  style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                >
                  FOLLOW ON INSTAGRAM →
                </a>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Team roster peek (read-only: teams are assigned by an admin) */}
      {teamsState && (
        <TeamModal
          isOpen={showTeamModal}
          onClose={() => setShowTeamModal(false)}
          teamsState={teamsState}
          initialTeamId={modalFocusTeamId}
          onOpenProfile={onOpenProfile}
          isAdmin={isAdmin}
        />
      )}
    </div>
  )
}
