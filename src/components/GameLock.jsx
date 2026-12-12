import { AnimatePresence, motion } from 'framer-motion'
import Avatar from './Avatar'
import { IconLemon } from './Icons'
import Quiz from './Quiz'
import TeamSymbol from './TeamSymbol'
import { PENALTY_LABEL, penaltyOf } from '../gameLogic'

// Full-screen takeover for guests while an admin-run round is on (countdown, live, results).
// It sits above everything and hides the tab bar. No points anywhere.

// "PGLA PRESENTS · SeshMas" at the top of every lock screen.
function LockBrand() {
  return (
    <div className="gl-brand" aria-label="PGLA presents SeshMas">
      <span className="gl-brand-presents">PGLA PRESENTS</span>
      <span className="gl-brand-name">SeshMas</span>
    </div>
  )
}

function ShotIcon({ size = 64 }) {
  return (
    <svg viewBox="0 0 48 56" width={size} height={(size * 56) / 48} aria-hidden="true">
      <path d="M8 6h32l-4.5 44a3 3 0 0 1-3 2.7h-17a3 3 0 0 1-3-2.7z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M11.5 22h25l-2.6 26.5a2 2 0 0 1-2 1.8H16.1a2 2 0 0 1-2-1.8z" fill="currentColor" opacity="0.35" />
    </svg>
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
      <LockBrand />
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

// Round over: the verdict for THIS guest is the main thing on screen (WINNER / LOSER, and YOU DRINK
// or TAKE A LEMON SHOT when they were drawn), then who else was drawn and what they take.
function RoundOver({ game, players, teams, playerId, loser, winner, picked, drawKey }) {
  const meRow = players.find((p) => p.id === playerId)
  const myTeam = (teams || []).find((t) => t.id === meRow?.team_id) || null
  const iAmDrawn = picked.some((p) => p.id === playerId)
  const myPenalty = penaltyOf(meRow)
  const verdict = !myTeam ? 'none' : myTeam.id === winner?.id ? 'win' : myTeam.id === loser.id ? 'lose' : 'safe'
  const others = picked.filter((p) => p.id !== playerId)

  const heroColor = verdict === 'win' ? winner.color : myTeam?.color || 'var(--gold)'
  return (
    <div className="gl-over" key={drawKey}>
      <motion.section
        className={`gl-verdict is-${verdict} ${iAmDrawn ? 'is-drawn' : ''}`}
        style={{ '--team': heroColor }}
        initial={{ opacity: 0, scale: 0.85, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 230, damping: 17 }}
      >
        <span className="gl-verdict-kicker">ROUND OVER · {game.title}</span>
        {verdict === 'win' && <h1 className="gl-verdict-word">WINNER</h1>}
        {verdict === 'lose' && <h1 className="gl-verdict-word is-lose">LOSER</h1>}
        {verdict === 'safe' && <h1 className="gl-verdict-word">SAFE</h1>}
        {verdict === 'none' && <h1 className="gl-verdict-word">ROUND OVER</h1>}
        {myTeam && (
          <p className="gl-verdict-team">
            <TeamSymbol team={myTeam} />
            <span style={{ color: myTeam.color }}>{myTeam.name}</span>
          </p>
        )}
        {iAmDrawn ? (
          <motion.div
            className={`gl-verdict-drink is-${myPenalty}`}
            role="status"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.45, type: 'spring', stiffness: 260, damping: 13 }}
          >
            {myPenalty === 'lemon' ? <IconLemon size={36} /> : <ShotIcon size={34} />}
            <span>{myPenalty === 'lemon' ? 'TAKE A LEMON SHOT' : 'YOU DRINK'}</span>
          </motion.div>
        ) : verdict === 'win' ? (
          <p className="gl-verdict-sub">Your team won. Sit back and enjoy the show!</p>
        ) : verdict === 'lose' ? (
          <p className="gl-verdict-sub">Your team lost, but you weren&apos;t drawn. Phew!</p>
        ) : verdict === 'safe' ? (
          <p className="gl-verdict-sub">Your team is off the hook this round.</p>
        ) : null}
      </motion.section>

      <p className="gl-over-line">
        Losing team <TeamSymbol team={loser} />
        <strong style={{ color: loser.color }}>{loser.name}</strong>
      </p>
      {winner && verdict !== 'win' && (
        <p className="gl-over-line">
          Winners <TeamSymbol team={winner} />
          <strong style={{ color: winner.color }}>{winner.name}</strong>
        </p>
      )}

      {others.length > 0 && (
        <section className="gl-over-drinkers">
          <span className="gl-over-label">{iAmDrawn ? 'DRAWN WITH YOU' : 'DRAWN FROM THE LOSING TEAM'}</span>
          <motion.div
            className="gl-over-people"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.7, duration: 0.4 }}
          >
            {others.map((p) => {
              const penalty = penaltyOf(p)
              return (
                <span key={p.id} className={`gl-over-person is-${penalty}`}>
                  <Avatar player={p} size={34} />
                  <span className="gl-over-person-name">{p.name}</span>
                  <span className={`gl-over-tag is-${penalty}`}>
                    {penalty === 'lemon' && <IconLemon size={12} />}
                    {PENALTY_LABEL[penalty]}
                  </span>
                </span>
              )
            })}
          </motion.div>
        </section>
      )}

    </div>
  )
}

function Results({ game, players, teams, playerId }) {
  const { round, title } = game
  const loser = round?.loser_team_id ? teams.find((t) => t.id === round.loser_team_id) : null
  const winner = round?.winner_team_id ? teams.find((t) => t.id === round.winner_team_id) : null
  const ids = round?.picked_player_ids || []
  const picked = ids.map((id) => players.find((p) => p.id === id)).filter(Boolean)
  // changes on every (re-)draw so the reveal plays again
  const drawKey = ids.join(',')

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

  return <RoundOver game={game} players={players} teams={teams} playerId={playerId} loser={loser} winner={winner} picked={picked} drawKey={drawKey} />
}

export default function GameLock({ game, quiz, players, teams, playerId, onClose }) {
  const { status } = game
  const quizLive = status === 'live' && game.kind === 'quiz' && quiz.available

  let body
  if (status === 'countdown') body = <Countdown game={game} />
  else if (status === 'results') body = <Results game={game} players={players} teams={teams} playerId={playerId} />
  else if (quizLive) body = <Quiz quiz={quiz} isAdmin={false} playerId={playerId} embedded />
  else body = <Live game={game} />

  return (
    <div className="game-lock" role="dialog" aria-modal="true" aria-label="Game in progress">
      {!quizLive && <LockBrand />}
      <div className={`game-lock-body ${quizLive ? 'is-quiz' : ''}`}>
        {body}
        {onClose && (
          <button type="button" className="btn-luxury-gold gl-close" onClick={onClose}>
            Got it
          </button>
        )}
      </div>
    </div>
  )
}
