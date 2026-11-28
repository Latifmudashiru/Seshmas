import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Avatar from './Avatar'
import Quiz from './Quiz'
import { IconBack, IconInstagram, IconExternal } from './Icons'
import { normalizeHandle } from '../socials'

// Full-screen takeover for guests while an admin-run round is on (countdown, live, results).
// It sits above everything and hides the tab bar; the only other thing a guest can open from
// here is the list of Instagrams. No points anywhere.

function GuestInstagrams({ players, playerId, onBack }) {
  const sorted = useMemo(
    () => [...players].sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [players],
  )
  return (
    <div className="gl-ig">
      <header className="overlay-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to the game">
          <IconBack size={22} />
        </button>
        <span className="overlay-title">Guest Instagrams</span>
        <div style={{ width: 44, flex: 'none' }} />
      </header>
      <div className="overlay-scroll">
        <ul className="gl-ig-list">
          {sorted.length === 0 && <li className="gl-ig-empty">Nobody has joined yet.</li>}
          {sorted.map((p) => {
            const handle = normalizeHandle(p.instagram || '')
            const inner = (
              <>
                <Avatar player={p} size={44} />
                <span className="gl-ig-text">
                  <strong>
                    {p.name}
                    {p.id === playerId ? ' (you)' : ''}
                  </strong>
                  <span>{handle ? `@${handle}` : 'No Instagram'}</span>
                </span>
                {handle && (
                  <span className="gl-ig-go" aria-hidden="true">
                    <IconInstagram size={16} />
                    <IconExternal size={13} />
                  </span>
                )}
              </>
            )
            return (
              <li key={p.id}>
                {handle ? (
                  <a
                    className="gl-ig-row luxury-card"
                    href={`https://www.instagram.com/${handle}/`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {inner}
                  </a>
                ) : (
                  <div className="gl-ig-row luxury-card is-none">{inner}</div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function Countdown({ game }) {
  const { secondsLeft, title, game: g } = game
  const secs = Math.max(0, secondsLeft)
  return (
    <div className="gl-center">
      <span className="brand-presents-text">GAME STARTING</span>
      <div className="gl-count-wrap" role="timer" aria-live="polite" aria-label={`Starting in ${secs} seconds`}>
        <AnimatePresence mode="popLayout">
          <motion.div
            key={secs}
            className={`gl-count ${secs === 0 ? 'is-go' : ''}`}
            initial={{ scale: 1.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            {secs === 0 ? 'GO' : secs}
          </motion.div>
        </AnimatePresence>
      </div>
      <h1 className="gl-title">{title || 'Next game'}</h1>
      {g?.description && <p className="gl-desc">{g.description}</p>}
    </div>
  )
}

// "Look at the TV screen!" - shown on phones once a countdown hits 0, until the screen changes.
function LookAtTv({ title }) {
  return (
    <div className="gl-center gl-look-tv">
      <motion.div
        className="gl-tv-icon"
        aria-hidden="true"
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 16 }}
      >
        <svg viewBox="0 0 64 48" width="84" height="63">
          <rect x="3" y="3" width="58" height="36" rx="5" fill="none" stroke="currentColor" strokeWidth="3.5" />
          <path d="M22 46 h20" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="32" cy="21" r="5" fill="currentColor" />
        </svg>
      </motion.div>
      <motion.h1
        className="gl-look-title"
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.15, duration: 0.4 }}
      >
        Look at the TV screen!
      </motion.h1>
      {title && <p className="gl-desc">{title}</p>}
    </div>
  )
}

function Live({ game }) {
  return <LookAtTv title={game.title} />
}

// Phones in the last 5 seconds before the scheduled next game: 5..1, then "Look at the TV".
export function PreGameLock({ phase, left, title }) {
  const secs = Math.max(1, Math.ceil(left / 1000))
  return (
    <div className="game-lock" role="dialog" aria-modal="true" aria-label="Next game starting">
      <div className="game-lock-body">
        <AnimatePresence mode="wait">
          {phase === 'count' ? (
            <motion.div
              key="count"
              className="gl-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, scale: 1.1, filter: 'blur(8px)' }}
              transition={{ duration: 0.3 }}
            >
              <span className="brand-presents-text">NEXT GAME IN</span>
              <div className="gl-count-wrap" role="timer" aria-live="polite" aria-label={`${secs} seconds`}>
                <AnimatePresence mode="popLayout">
                  <motion.div
                    key={secs}
                    className="gl-count"
                    initial={{ scale: 1.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {secs}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="tv"
              className="gl-phase"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35 }}
            >
              <LookAtTv title={title} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Results({ game, players, teams, playerId }) {
  const { round, title } = game
  const loser = round?.loser_team_id ? teams.find((t) => t.id === round.loser_team_id) : null
  const winner = round?.winner_team_id ? teams.find((t) => t.id === round.winner_team_id) : null
  const ids = round?.picked_player_ids || []
  const picked = ids.map((id) => players.find((p) => p.id === id)).filter(Boolean)
  const me = picked.some((p) => p.id === playerId)
  // changes on every (re-)draw so the reveal plays again
  const drawKey = ids.join(',')

  if (round?.ended_at && !loser) {
    const myTeamWon = winner && players.find((p) => p.id === playerId)?.team_id === winner.id
    return (
      <div className="gl-center gl-results">
        <span className="brand-presents-text">GAME OVER · {title}</span>
        {winner ? (
          <motion.p
            className="gl-winner"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 240, damping: 15 }}
          >
            Winners <strong style={{ color: winner.color }}>{winner.name}</strong>
          </motion.p>
        ) : (
          <h1 className="gl-title">No winner</h1>
        )}
        {me ? (
          <motion.p
            className="gl-me"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.4, type: 'spring', stiffness: 260, damping: 14 }}
          >
            You&apos;re drinking. Bottoms up!
          </motion.p>
        ) : myTeamWon ? (
          <p className="gl-drawn-label">Your team won. Enjoy watching!</p>
        ) : null}
        <p className="gl-drawn-label">{winner ? 'Everyone else drinks' : 'Everyone drinks'}</p>
        <ul className="gl-picked" key={drawKey}>
          {picked.map((p, i) => (
            <motion.li
              key={p.id}
              initial={{ opacity: 0, y: 20, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 0.3 + i * 0.12, type: 'spring', stiffness: 240, damping: 16 }}
            >
              <Avatar player={p} size={44} />
              <strong>{p.name}</strong>
            </motion.li>
          ))}
        </ul>
        <p className="gl-hint">Look at the TV screen!</p>
      </div>
    )
  }

  if (!round || !loser) {
    return (
      <div className="gl-center">
        <span className="brand-presents-text">ROUND OVER</span>
        <h1 className="gl-title">{title || 'Round over'}</h1>
        <p className="gl-hint" role="status">
          <i className="status-dot-pulse" aria-hidden="true" /> The admins are drawing...
        </p>
      </div>
    )
  }

  return (
    <div className="gl-center gl-results">
      <span className="brand-presents-text">ROUND OVER · {title}</span>
      {winner && (
        <p className="gl-winner">
          Winner <strong style={{ color: winner.color }}>{winner.name}</strong>
        </p>
      )}
      <motion.div
        className="gl-loser"
        key={`loser-${loser.id}`}
        initial={{ opacity: 0, y: 18, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="gl-loser-label">LOSING TEAM</span>
        <h1 className="gl-loser-name" style={{ color: loser.color }}>
          {loser.name}
        </h1>
      </motion.div>

      <p className="gl-drawn-label">
        {picked.length === 1 ? 'Drawn to take the forfeit' : `${picked.length} drawn to take the forfeit`}
      </p>
      {me && (
        <motion.p
          className="gl-me"
          key={`me-${drawKey}`}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5 + picked.length * 0.25, type: 'spring', stiffness: 260, damping: 14 }}
        >
          That&apos;s you. Bottoms up!
        </motion.p>
      )}
      <ul className="gl-picked" key={drawKey}>
        {picked.map((p, i) => (
          <motion.li
            key={p.id}
            className={`gl-picked-item ${p.id === playerId ? 'is-me' : ''}`}
            initial={{ opacity: 0, y: 24, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.5 + i * 0.25, type: 'spring', stiffness: 240, damping: 16 }}
          >
            <Avatar player={p} size={72} />
            <strong>{p.name}</strong>
          </motion.li>
        ))}
      </ul>
    </div>
  )
}

export default function GameLock({ game, quiz, players, teams, playerId }) {
  const [showGuests, setShowGuests] = useState(false)
  const { status } = game
  const quizLive = status === 'live' && game.kind === 'quiz' && quiz.available

  let body
  if (status === 'countdown') body = <Countdown game={game} />
  else if (status === 'results') body = <Results game={game} players={players} teams={teams} playerId={playerId} />
  else if (quizLive) body = <Quiz quiz={quiz} isAdmin={false} playerId={playerId} embedded />
  else body = <Live game={game} />

  return (
    <div className="game-lock" role="dialog" aria-modal="true" aria-label="Game in progress">
      {showGuests ? (
        <GuestInstagrams players={players} playerId={playerId} onBack={() => setShowGuests(false)} />
      ) : (
        <>
          <div className={`game-lock-body ${quizLive ? 'is-quiz' : ''}`}>{body}</div>
          <div className="game-lock-footer">
            <button type="button" className="btn-luxury-outline gl-ig-btn" onClick={() => setShowGuests(true)}>
              <IconInstagram size={16} /> Guest Instagrams
            </button>
          </div>
        </>
      )}
    </div>
  )
}
