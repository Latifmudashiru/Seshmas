import { useState } from 'react'
import { markTeamSeen } from './TeamToast'
import TeamSymbol from './TeamSymbol'
import { AnimatePresence, motion } from 'framer-motion'
import { useGame } from '../useGame'
import { useTeams } from '../useTeams'
import Avatar from './Avatar'

// Shown once, straight after a guest signs up:
// step 1 - tonight's running order, step 2 - the team they're on. Then into the app.
export default function Onboarding({ playerId, guestName, onDone }) {
  const [step, setStep] = useState('games')
  const game = useGame({ isAdmin: false })
  const { myTeam, loaded } = useTeams(playerId)
  const games = game.activeGames || []

  return (
    <div className="waiting-room-screen onboard-screen">
      <AnimatePresence mode="wait">
        {step === 'games' ? (
          <motion.div
            key="games"
            className="waiting-room-card luxury-card onboard-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3 }}
          >
            <span className="waiting-brand-presents">WELCOME{guestName ? `, ${guestName.toUpperCase()}` : ''}</span>
            <h1 className="onboard-title">Tonight&apos;s Games</h1>
            <p className="onboard-sub">Here&apos;s what&apos;s being played tonight, in order.</p>

            {games.length === 0 ? (
              <p className="onboard-empty">{game.loaded ? 'The line-up will be revealed soon.' : 'Loading the line-up...'}</p>
            ) : (
              <ol className="onboard-games">
                {games.map((g, i) => (
                  <li key={g.id} className="onboard-game">
                    <span className="onboard-game-num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="onboard-game-text">
                      <strong>{g.title}</strong>
                      {g.description && <span>{g.description}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <button type="button" className="btn-luxury-gold onboard-btn" onClick={() => setStep('team')}>
              NEXT →
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="team"
            className="waiting-room-card luxury-card onboard-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.3 }}
            style={myTeam?.color ? { '--team': myTeam.color } : undefined}
          >
            <span className="waiting-brand-presents">YOUR TEAM</span>
            {myTeam ? (
              <>
                <div className="onboard-team-symbol" style={{ color: myTeam.color }}>
                  <TeamSymbol team={myTeam} />
                </div>
                <h1 className="onboard-title onboard-team-name">{myTeam.name}</h1>
                {myTeam.tagline && <p className="onboard-sub">{myTeam.tagline}</p>}
                <ul className="onboard-members">
                  {myTeam.members.map((m) => (
                    <li key={m.id} className={m.id === playerId ? 'is-me' : ''}>
                      <Avatar player={m} size={40} />
                      <span>{m.id === playerId ? `${m.name} (you)` : m.name}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <h1 className="onboard-title">Team coming soon</h1>
                <p className="onboard-sub">
                  {loaded ? "The hosts will put you in a team shortly. You'll see it on your Party tab." : 'Finding your team...'}
                </p>
              </>
            )}

            <button
              type="button"
              className="btn-luxury-gold onboard-btn"
              onClick={() => {
                // they've just seen their team here, so no "You're on a team" pop-up for it
                if (myTeam) markTeamSeen(playerId, myTeam.id)
                onDone()
              }}
            >
              ENTER THE PARTY →
            </button>
            <button type="button" className="link onboard-back" onClick={() => setStep('games')}>
              Back to tonight&apos;s games
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
