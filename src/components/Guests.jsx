import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useStandings } from '../useStandings'
import Avatar from './Avatar'
import TeamModal from './TeamModal'
import { IconSearch, IconTeams, IconShot, IconCheck } from './Icons'

// Enter / Space activate a div that acts as a button.
const onKey = (fn) => (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    fn()
  }
}

function joinedAgo(isoString) {
  if (!isoString) return null
  const diff = Date.now() - new Date(isoString).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just joined'
  if (mins < 60) return `Joined ${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `Joined ${hrs}h ago`
  return `Joined ${new Date(isoString).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
}

export default function Guests({ playerId, onOpenProfile, teamsState }) {
  const { ranked } = useStandings()
  const { teams = [], myTeam, me } = teamsState || {}

  const [q, setQ] = useState('')
  const [sectionTab, setSectionTab] = useState('all') // 'all' | 'teams'
  const [showTeamModal, setShowTeamModal] = useState(false)
  const [modalFocusTeamId, setModalFocusTeamId] = useState(null)
  const [expandedTeamId, setExpandedTeamId] = useState(null)

  const isOnline = (p) => {
    if (!p) return true
    if (p.id === playerId) return true
    return p.status !== 'offline' && !p.offline
  }

  // Map player ID to their enriched team
  const playerTeamMap = {}
  teams.forEach((t) => {
    t.members?.forEach((m) => {
      playerTeamMap[m.id] = t
    })
  })

  const onlineCount = ranked.filter(isOnline).length

  // Filtered guest list
  const filteredGuests = ranked.filter((p) => {
    const team = playerTeamMap[p.id]
    const matchesQuery =
      p.name.toLowerCase().includes(q.trim().toLowerCase()) ||
      (team?.name && team.name.toLowerCase().includes(q.trim().toLowerCase()))
    return matchesQuery
  }).sort((a, b) => {
    if (a.id === playerId) return -1
    if (b.id === playerId) return 1
    return a.name.localeCompare(b.name)
  })

  const openTeamPeek = (teamId = null) => {
    setModalFocusTeamId(teamId)
    setShowTeamModal(true)
  }

  const toggleInlineTeamPeek = (teamId) => {
    setExpandedTeamId(expandedTeamId === teamId ? null : teamId)
  }

  return (
    <section className="screen">
      <header className="screen-head">
        <h1 className="screen-title-serif">Guests & Teams</h1>
        <p>Browse party guests and peek team rosters. Teams are assigned by the host.</p>
      </header>

      {/* ======================================================== */}
      {/* 1. MANDATORY TEAM ALLIANCE STATUS / JOIN BANNER          */}
      {/* ======================================================== */}
      {!myTeam ? (
        <motion.div
          className="guest-no-team-banner luxury-card"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
        >
          <div className="banner-glow-tag">
            <span>TEAM ASSIGNMENT</span>
          </div>
          <h2 className="banner-callout-title">Waiting for Your Team</h2>
          <p className="banner-callout-sub">
            The host will shuffle every guest into a team. Your team appears here as soon as it's set.
          </p>
          <motion.button
            type="button"
            className="btn-luxury-gold"
            style={{ width: '100%', marginTop: 12 }}
            onClick={() => openTeamPeek(null)}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', damping: 20, stiffness: 400 }}
          >
            PEEK THE TEAMS →
          </motion.button>
        </motion.div>
      ) : (
        <div className="guest-my-team-pill-card luxury-card">
          <div className="my-team-pill-left">
            <span className="my-team-subtag" style={{ color: myTeam.color }}>
              YOUR CURRENT TEAM
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <span className="team-color-dot" style={{ backgroundColor: myTeam.color }} />
              <strong className="my-team-pill-name" style={{ color: myTeam.color }}>
                {myTeam.name}
              </strong>
              <span className="my-team-pill-members">
                ({myTeam.memberCount} / {myTeam.maxMembers})
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. COMBINED SECTION TABS                                */}
      {/* ======================================================== */}
      <div className="guest-filter-tabs" style={{ marginTop: 14 }}>
        <button
          type="button"
          aria-pressed={sectionTab === 'all'}
          className={`guest-filter-pill ${sectionTab === 'all' ? 'active' : ''}`}
          onClick={() => setSectionTab('all')}
        >
          All Guests ({ranked.length})
        </button>
        <button
          type="button"
          aria-pressed={sectionTab === 'teams'}
          className={`guest-filter-pill ${sectionTab === 'teams' ? 'active' : ''}`}
          onClick={() => setSectionTab('teams')}
        >
          Teams & Rosters ({teams.length})
        </button>
      </div>

      {/* ======================================================== */}
      {/* 3. TEAMS & ROSTERS VIEW (when 'teams' tab is selected)   */}
      {/* ======================================================== */}
      {sectionTab === 'teams' && (
        <div className="teams-tab-container">
          {teams.length === 0 ? (
            <div className="team-empty-placeholder luxury-card" style={{ padding: '36px 20px', textAlign: 'center' }}>
              <IconTeams size={36} style={{ opacity: 0.4, margin: '0 auto 12px', display: 'block', color: 'var(--gold)' }} />
              <h3 style={{ fontFamily: 'var(--font-heading)', color: 'var(--gold-light)', fontSize: '18px', marginBottom: '6px' }}>
                No Teams Configured Yet
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13px', margin: 0 }}>
                Teams and rosters have not been set up or assigned by the host yet.
              </p>
            </div>
          ) : (
            <div className="teams-grid-stack">
            {teams.map((team) => {
              const isMy = team.id === myTeam?.id
              const isExpanded = expandedTeamId === team.id

              return (
                <div
                  key={team.id}
                  className={`team-card-unified luxury-card ${isMy ? 'is-my-team' : ''}`}
                  style={{ borderLeftColor: team.color }}
                >
                  <div className="team-card-head-row">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="team-color-dot" style={{ backgroundColor: team.color }} />
                        <h3 className="team-title-text" style={{ color: team.color }}>
                          {team.name}
                        </h3>
                        {isMy && (
                          <span className="team-my-badge">
                            <IconCheck size={11} /> YOU
                          </span>
                        )}
                      </div>
                      <span className="team-meta-desc">
                        {team.memberCount} of {team.maxMembers} members · {team.totalPoints} points
                      </span>
                    </div>

                    {isMy && (
                      <div className="team-action-col">
                        <span className="team-status-joined">YOUR TEAM</span>
                      </div>
                    )}
                  </div>

                  {/* Dedicated Drinker notice */}
                  {team.drinker && (
                    <div className="team-drinker-strip">
                      <IconShot size={12} />
                      <span>Dedicated Drinker: <strong>{team.drinker.name}</strong></span>
                    </div>
                  )}

                  {/* Member Pfps Preview Bar */}
                  <div className="team-pfps-preview-row">
                    <span className="pfps-label">ROSTER PFPS:</span>
                    <div className="pfps-avatars-stack">
                      {team.members.length === 0 ? (
                        <span className="no-members-pill">No members yet</span>
                      ) : (
                        team.members.map((m) => (
                          <div
                            key={m.id}
                            className="pfp-thumb-wrap"
                            title={`${m.name} (${m.points} pts)`}
                            aria-label={`${m.name}, ${m.points} points`}
                            role="button"
                            tabIndex={0}
                            onClick={() => onOpenProfile(m.id)}
                            onKeyDown={onKey(() => onOpenProfile(m.id))}
                          >
                            <Avatar player={m} size={32} />
                          </div>
                        ))
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn-peek-toggle"
                      aria-expanded={isExpanded}
                      onClick={() => toggleInlineTeamPeek(team.id)}
                    >
                      {isExpanded ? 'Hide ▲' : 'Peek ▼'}
                    </button>
                  </div>

                  {/* Expanded Peeking Roster */}
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        className="team-peek-expanded-list"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                      >
                        {team.members.map((m) => (
                          <div
                            key={m.id}
                            className="peek-row-item"
                            onClick={() => onOpenProfile(m.id)}
                            onKeyDown={onKey(() => onOpenProfile(m.id))}
                            role="button"
                            tabIndex={0}
                          >
                            <Avatar player={m} size={36} />
                            <div className="peek-row-text">
                              <strong>
                                {m.name} {m.id === me?.id && '(You)'}
                              </strong>
                              <span>{m.isDrinker ? 'Dedicated Drinker · ' : ''}{m.points} pts</span>
                            </div>
                            <span className="peek-view-arrow">Profile →</span>
                          </div>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. GUEST LIST VIEW (when 'all' or 'online' is selected)   */}
      {/* ======================================================== */}
      {sectionTab !== 'teams' && (
        <>
          {/* Search Bar */}
          <div className="search">
            <IconSearch size={18} />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by attendee or team name..."
              aria-label="Search guests"
            />
            {q && (
              <button type="button" className="btn-ghost" style={{ minHeight: 'auto', padding: '4px 8px', fontSize: '12px' }} onClick={() => setQ('')}>Clear</button>
            )}
          </div>

          <div className="guest-cards-list">
            {filteredGuests.length === 0 ? (
              <div className="guest-empty-placeholder luxury-card" style={{ padding: '36px 20px', textAlign: 'center', marginTop: 8 }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>
                  {q ? `No guests matching "${q}"` : 'No guests have joined the party yet.'}
                </p>
              </div>
            ) : (
              filteredGuests.map((p, idx) => {
                const online = isOnline(p)
              const isMe = p.id === playerId
              const team = playerTeamMap[p.id]

              return (
                <motion.div
                  key={p.id}
                  className="guest-card luxury-card"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(idx * 0.02, 0.2) }}
                  onClick={() => onOpenProfile(p.id)}
                  onKeyDown={onKey(() => onOpenProfile(p.id))}
                  role="button"
                  tabIndex={0}
                >
                  <div className="guest-card-left">
                    <div style={{ position: 'relative', flexShrink: 0 }}>
                      <Avatar player={p} size={56} />
                      <span
                        className={`guest-status-indicator ${online ? 'online' : 'offline'}`}
                      />
                    </div>

                    <div className="guest-card-info">
                      <div className="guest-card-title-row">
                        <strong className="guest-card-name">
                          {p.name} {isMe && <span className="you-tag">(You)</span>}
                        </strong>
                      </div>

                      {/* Team Pill & Points */}
                      <div className="guest-card-meta-row">
                        {team ? (
                          <span
                            className="guest-team-pill"
                            style={{
                              color: team.color,
                              borderColor: `${team.color}4D`,
                              backgroundColor: `${team.color}14`,
                            }}
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation()
                              openTeamPeek(team.id)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                e.stopPropagation()
                                openTeamPeek(team.id)
                              }
                            }}
                          >
                            <span className="pill-dot" style={{ backgroundColor: team.color }} />
                            {team.name}
                          </span>
                        ) : (
                          <span
                            className="guest-team-pill unassigned"
                            style={{
                              borderStyle: 'dashed',
                              borderColor: 'rgba(221,168,58,0.35)',
                              color: 'rgba(221,168,58,0.65)',
                              background: 'rgba(221,168,58,0.05)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation()
                              openTeamPeek(null)
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                e.stopPropagation()
                                openTeamPeek(null)
                              }
                            }}
                          >
                            <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'rgba(221,168,58,0.45)', flexShrink: 0 }} />
                            Awaiting Team
                          </span>
                        )}

                        {(p.total || 0) > 0 && (
                          <span className="guest-card-points" style={{ color: 'var(--gold)', fontWeight: 700 }}>
                            {p.total} pts
                          </span>
                        )}
                      </div>

                      {/* Join time */}
                      {p.created_at && (
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)', opacity: 0.7, marginTop: 2, display: 'block', letterSpacing: '0.03em' }}>
                          {joinedAgo(p.created_at)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="guest-card-actions">
                    <span
                      style={{
                        fontSize: '11px',
                        fontFamily: 'var(--font-heading)',
                        letterSpacing: '0.08em',
                        color: 'rgba(221,168,58,0.55)',
                        border: '1px solid rgba(221,168,58,0.2)',
                        borderRadius: '999px',
                        padding: '4px 10px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      View →
                    </span>
                  </div>
                </motion.div>
              )
            })
          )}
          </div>
        </>
      )}

      {/* Team roster peek (read-only) */}
      <AnimatePresence>
        {showTeamModal && (
          <TeamModal
            isOpen={showTeamModal}
            onClose={() => setShowTeamModal(false)}
            teamsState={teamsState}
            initialTeamId={modalFocusTeamId}
            onOpenProfile={onOpenProfile}
          />
        )}
      </AnimatePresence>
    </section>
  )
}
