import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Avatar from './Avatar'
import Quiz from './Quiz'
import TeamSymbol from './TeamSymbol'

// Full-screen takeover for guests while an admin-run round is on (countdown, live, results).
// It sits above everything and hides the tab bar. No points anywhere.

// When the TV has finished rolling the dedicated drinkers (game reveal 4 s + reels ~7 s after the
// game goes live), so a drinker's phone never gives it away before the TV does.
const DRINKER_REVEAL_MS = 11000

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

// Big "you're drinking" screen for the logged-in guest. `when` = 'game' (they are their team's
// dedicated drinker for this game) or 'now' (the game is over and their team lost).
function YouDrink({ team, title, when }) {
  return (
    <motion.div
      className="gl-you-drink"
      style={{ '--team': team?.color || 'var(--gold)' }}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 220, damping: 16 }}
    >
      <motion.div
        className="gl-you-drink-icon"
        animate={{ rotate: [0, -10, 10, -6, 6, 0] }}
        transition={{ delay: 0.5, duration: 0.9 }}
      >
        <ShotIcon size={64} />
      </motion.div>
      <span className="gl-you-drink-kicker">{when === 'now' ? 'BOTTOMS UP' : 'DEDICATED DRINKER'}</span>
      <h1 className="gl-you-drink-title">{when === 'now' ? "You're drinking!" : "You're drinking this game"}</h1>
      {team && (
        <p className="gl-you-drink-team">
          <TeamSymbol team={team} />
          <span style={{ color: team.color }}>{team.name}</span>
        </p>
      )}
      <p className="gl-you-drink-sub">
        {when === 'now'
          ? 'Your team didn\u2019t win. Drink up!'
          : `If your team doesn\u2019t win ${title || 'this game'}, you drink. Look at the TV!`}
      </p>
    </motion.div>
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

function Live({ game, teams, playerId }) {
  const myTeam = (teams || []).find((t) => t.members?.some((m) => m.id === playerId)) || null
  const isDrinker = !!myTeam && (myTeam.drinker_id === playerId || myTeam.drinker2_id === playerId)
  const st = game.state
  const liveAt = st?.started_at ? Date.parse(st.started_at) + (Number(st.countdown_s) || 0) * 1000 : null
  const revealAt = liveAt != null ? liveAt + DRINKER_REVEAL_MS : null
  const serverNow = () => Date.now() + (game.serverOffsetMs || 0)
  const [, tick] = useState(0)
  const waiting = isDrinker && revealAt != null && serverNow() < revealAt
  useEffect(() => {
    if (!waiting) return undefined
    const t = setTimeout(() => tick((n) => n + 1), Math.max(50, revealAt - serverNow()))
    return () => clearTimeout(t)
  })
  if (isDrinker && !waiting) return <YouDrink team={myTeam} title={game.title} when="game" />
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

// Game over (winner mode): the verdict for THIS guest is the main thing on screen
// (WINNER / LOSER, and YOU DRINK when they are drinking), then who else is drinking, by team.
function GameOver({ game, players, teams, playerId, winner, picked, drawKey }) {
  const meRow = players.find((p) => p.id === playerId)
  const myTeam = (teams || []).find((t) => t.id === meRow?.team_id) || null
  const iDrink = picked.some((p) => p.id === playerId)
  const myTeamWon = !!winner && myTeam?.id === winner.id
  const verdict = myTeamWon ? 'win' : myTeam ? 'lose' : 'none'

  // the other drinkers, grouped under their team
  const others = picked.filter((p) => p.id !== playerId)
  const groups = (teams || [])
    .map((t) => ({ team: t, people: others.filter((p) => p.team_id === t.id) }))
    .filter((g) => g.people.length > 0)
  const loose = others.filter((p) => !(teams || []).some((t) => t.id === p.team_id))
  if (loose.length) groups.push({ team: null, people: loose })

  const heroColor = verdict === 'win' ? winner.color : myTeam?.color || 'var(--gold)'
  return (
    <div className="gl-over" key={drawKey}>
      <motion.section
        className={`gl-verdict is-${verdict} ${iDrink ? 'is-drinking' : ''}`}
        style={{ '--team': heroColor }}
        initial={{ opacity: 0, scale: 0.85, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 230, damping: 17 }}
      >
        <span className="gl-verdict-kicker">GAME OVER · {game.title}</span>
        {verdict === 'win' && <h1 className="gl-verdict-word">WINNER</h1>}
        {verdict === 'lose' && <h1 className="gl-verdict-word is-lose">{winner ? 'LOSER' : 'NO WINNER'}</h1>}
        {verdict === 'none' && <h1 className="gl-verdict-word">{winner ? 'GAME OVER' : 'NO WINNER'}</h1>}
        {myTeam && (
          <p className="gl-verdict-team">
            <TeamSymbol team={myTeam} />
            <span style={{ color: myTeam.color }}>{myTeam.name}</span>
          </p>
        )}
        {iDrink ? (
          <motion.div
            className="gl-verdict-drink"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.45, type: 'spring', stiffness: 260, damping: 13 }}
          >
            <ShotIcon size={34} />
            <span>YOU DRINK</span>
          </motion.div>
        ) : verdict === 'win' ? (
          <p className="gl-verdict-sub">Your team won. Sit back and enjoy the show!</p>
        ) : verdict === 'lose' ? (
          <p className="gl-verdict-sub">Your team&apos;s drinkers are drinking.</p>
        ) : null}
      </motion.section>

      {winner && !myTeamWon && (
        <p className="gl-over-winner">
          Winners <TeamSymbol team={winner} />
          <strong style={{ color: winner.color }}>{winner.name}</strong>
        </p>
      )}

      {groups.length > 0 && (
        <section className="gl-over-drinkers">
          <span className="gl-over-label">{iDrink ? 'DRINKING WITH YOU' : winner ? 'EVERYONE ELSE DRINKS' : 'EVERYONE DRINKS'}</span>
          <div className="gl-over-teams">
            {groups.map((g, gi) => (
              <motion.div
                key={g.team?.id || 'none'}
                className="gl-over-team"
                style={{ '--team': g.team?.color || 'var(--gold)' }}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.7 + gi * 0.12, duration: 0.4 }}
              >
                {g.team && (
                  <span className="gl-over-team-name">
                    <TeamSymbol team={g.team} />
                    {g.team.name}
                  </span>
                )}
                <div className="gl-over-people">
                  {g.people.map((p) => (
                    <span key={p.id} className="gl-over-person">
                      <Avatar player={p} size={34} />
                      <span>{p.name}</span>
                    </span>
                  ))}
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      <p className="gl-hint">Look at the TV screen!</p>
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
    return <GameOver game={game} players={players} teams={teams} playerId={playerId} winner={winner} picked={picked} drawKey={drawKey} />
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
  const { status } = game
  const quizLive = status === 'live' && game.kind === 'quiz' && quiz.available

  let body
  if (status === 'countdown') body = <Countdown game={game} />
  else if (status === 'results') body = <Results game={game} players={players} teams={teams} playerId={playerId} />
  else if (quizLive) body = <Quiz quiz={quiz} isAdmin={false} playerId={playerId} embedded />
  else body = <Live game={game} teams={teams} playerId={playerId} />

  return (
    <div className="game-lock" role="dialog" aria-modal="true" aria-label="Game in progress">
      {!quizLive && <LockBrand />}
      <div className={`game-lock-body ${quizLive ? 'is-quiz' : ''}`}>{body}</div>
    </div>
  )
}
