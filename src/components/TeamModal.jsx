import { useEffect, useState } from 'react'
import TeamSymbol from './TeamSymbol'
import { motion, AnimatePresence } from 'framer-motion'
import Avatar from './Avatar'
import { IconShot, IconCheck, IconTrophy } from './Icons'

// Enter / Space activate a div that acts as a button.
const onKey = (fn) => (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    fn()
  }
}

export default function TeamModal({ isOpen, onClose, teamsState, onOpenProfile, initialTeamId = null, isAdmin = false }) {
  const { teams = [], myTeam, me } = teamsState || {}
  const [expandedTeamId, setExpandedTeamId] = useState(initialTeamId)
  const [wasOpen, setWasOpen] = useState(isOpen)

  // The modal stays mounted, so useState(initialTeamId) alone would only ever read the first
  // value. Re-apply it each time the modal opens.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) setExpandedTeamId(initialTeamId)
  }

  useEffect(() => {
    if (!isOpen) return undefined
    const onEsc = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const open = (id) => () => {
    onClose()
    onOpenProfile?.(id)
  }

  function togglePeek(teamId) {
    setExpandedTeamId(expandedTeamId === teamId ? null : teamId)
  }

  return (
    <motion.div
      className="team-modal-backdrop"
      onClick={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="team-modal-sheet luxury-card"
        role="dialog"
        aria-modal="true"
        aria-label="Team rosters"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 50, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 50, scale: 0.95 }}
        transition={{ type: 'spring', damping: 26, stiffness: 320 }}
      >
        {/* Modal Header */}
        <div className="team-modal-header">
          <div>
            <span className="brand-presents-text" style={{ fontSize: '8px' }}>
              TOURNAMENT ALLIANCES
            </span>
            <h2 className="team-modal-title">Team Rosters</h2>
            <p className="team-modal-subtitle">
              Peek rosters and member profiles. Teams are set by the admin.
            </p>
          </div>
          <button type="button" className="team-modal-close" onClick={onClose} aria-label="Close team rosters">
            ✕
          </button>
        </div>

        {/* Teams List */}
        <div className="team-modal-body">
          {teams.length === 0 ? (
            <div className="team-empty-placeholder luxury-card" style={{ padding: '36px 20px', textAlign: 'center', margin: '16px 0' }}>
              <IconTrophy size={36} style={{ color: 'var(--gold)', margin: '0 auto 12px', display: 'block' }} />
              <h3 style={{ fontFamily: 'var(--font-heading)', color: 'var(--gold-light)', fontSize: '18px', marginBottom: '6px' }}>
                No Teams Yet
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', lineHeight: '1.5', margin: '0 auto', maxWidth: '280px' }}>
                The admin hasn't created any teams yet. Please check back shortly.
              </p>
            </div>
          ) : (
            teams.map((team) => {
            const isMyTeam = team.id === myTeam?.id
            const isExpanded = expandedTeamId === team.id

            return (
              <div
                key={team.id}
                className={`team-option-card ${isMyTeam ? 'active-team' : ''}`}
                style={{
                  borderLeftColor: team.color,
                  boxShadow: isMyTeam ? `0 0 16px ${team.color}26` : undefined,
                }}
              >
                {/* Team Card Header */}
                <div className="team-option-main">
                  <div className="team-option-meta">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="team-color-dot" style={{ backgroundColor: team.color }} />
                      <h3 className="team-option-name" style={{ color: team.color }}>
                        <TeamSymbol team={team} />
                        {team.name}
                      </h3>
                      {isMyTeam && (
                        <span className="team-joined-badge">
                          <IconCheck size={11} /> YOUR TEAM
                        </span>
                      )}
                    </div>
                    <div className="team-option-tags">
                      <span className="team-capacity-pill">
                        {team.memberCount} {team.memberCount === 1 ? 'Member' : 'Members'}
                      </span>
                      {isAdmin && <span className="team-score-pill">{team.totalPoints} PTS</span>}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="team-option-actions">
                    <button
                      type="button"
                      className="btn-peek-team"
                      aria-expanded={isExpanded}
                      onClick={() => togglePeek(team.id)}
                    >
                      {isExpanded ? 'Hide Roster ▲' : `Peek Team (${team.memberCount}) ▼`}
                    </button>

                    {isMyTeam && <span className="btn-team-current">CURRENT ALLIANCE</span>}
                  </div>
                </div>

                {/* Peeking Roster Section (Expanded View with Pfps & Names) */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      className="team-peek-roster-box"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                    >
                      <div className="peek-roster-header">
                        <span className="peek-roster-label">TEAM MEMBERS & ROSTER</span>
                        {isAdmin && team.drinkers?.length > 0 && (
                          <span className="peek-drinker-badge">
                            <IconShot size={12} /> Drinkers: <strong>{team.drinkerNames}</strong>
                          </span>
                        )}
                      </div>

                      {team.members.length === 0 ? (
                        <p className="peek-empty-text">No guests in this team yet.</p>
                      ) : (
                        <div className="peek-members-grid">
                          {team.members.map((member) => (
                            <div
                              key={member.id}
                              className="peek-member-item"
                              {...(onOpenProfile
                                ? {
                                    role: 'button',
                                    tabIndex: 0,
                                    onClick: open(member.id),
                                    onKeyDown: onKey(open(member.id)),
                                  }
                                : { style: { cursor: 'default' } })}
                            >
                              <div className="peek-member-avatar-wrap">
                                <Avatar player={member} size={42} />
                                {isAdmin && member.isDrinker && (
                                  <span className="drinker-icon-tag" title="Designated Drinker">
                                    <IconShot size={10} />
                                  </span>
                                )}
                              </div>
                              <div className="peek-member-info">
                                <span className="peek-member-name">
                                  {member.name} {member.id === me?.id && '(You)'}
                                </span>
                                <span className="peek-member-sub">
                                  {isAdmin && member.isDrinker ? 'Dedicated Drinker' : 'Team member'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          }))}
        </div>
      </motion.div>
    </motion.div>
  )
}
