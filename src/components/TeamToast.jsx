import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import TeamSymbol from './TeamSymbol'

// "You're on Team X" pop-up for when an admin puts a guest into a team (or moves them).
// It also fires on the next app open if it happened while the app was closed: the last team a
// guest was told about is remembered per player on this device. Stays 10 s; swipe up or tap × to
// close it sooner.
const SHOW_MS = 10000
const KEY = (playerId) => `seshmas_seen_team_${playerId}`

function readSeen(playerId) {
  try {
    return localStorage.getItem(KEY(playerId))
  } catch {
    return null
  }
}

// Onboarding already shows a new guest their team, so it marks it as seen.
export function markTeamSeen(playerId, teamId) {
  if (!playerId) return
  try {
    localStorage.setItem(KEY(playerId), teamId || '')
  } catch {
    // private mode / storage full: worst case the toast shows once more
  }
}

export default function TeamToast({ playerId, team, loaded }) {
  const teamId = team?.id || null
  const [shownId, setShownId] = useState(null)

  // compare the live team with the last one this guest was told about
  useEffect(() => {
    if (!loaded || !playerId) return
    const seen = readSeen(playerId)
    if (teamId && seen !== teamId) setShownId(teamId)
    if (!teamId) setShownId(null)
    if (seen !== (teamId || '')) markTeamSeen(playerId, teamId)
  }, [loaded, playerId, teamId])

  useEffect(() => {
    if (!shownId) return undefined
    const t = setTimeout(() => setShownId(null), SHOW_MS)
    return () => clearTimeout(t)
  }, [shownId])

  const open = !!shownId && team?.id === shownId
  const close = () => setShownId(null)

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key={shownId}
          className="team-toast"
          role="status"
          aria-live="polite"
          style={{ '--team': team.color || 'var(--gold)' }}
          initial={{ y: -140, opacity: 0, x: '-50%' }}
          animate={{ y: 0, opacity: 1, x: '-50%' }}
          exit={{ y: -140, opacity: 0, x: '-50%' }}
          transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.9, bottom: 0.1 }}
          onDragEnd={(_, info) => {
            if (info.offset.y < -36 || info.velocity.y < -300) close()
          }}
        >
          <TeamSymbol team={team} className="team-toast-badge" ring />
          <div className="team-toast-text">
            <span className="team-toast-kicker">YOU&apos;RE ON A TEAM</span>
            <strong className="team-toast-name">{team.name}</strong>
            <span className="team-toast-sub">
              {team.memberCount} {team.memberCount === 1 ? 'member' : 'members'}
              {team.tagline ? ` · ${team.tagline}` : ''}
            </span>
          </div>
          <button type="button" className="team-toast-close" onClick={close} aria-label="Close">
            ×
          </button>
          <span className="team-toast-timer" aria-hidden="true" />
          <span className="team-toast-grip" aria-hidden="true" />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
