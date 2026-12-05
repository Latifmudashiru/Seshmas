import { useEffect, useMemo, useRef, useState } from 'react'
import { IconFlame, IconHorse, IconSkull, IconTrendDown } from './Icons'
import TeamSymbol from './TeamSymbol'
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { DEMO_MODE, PARTY_CODE } from '../supabase'
import { MOCK_PARTY_CODE } from '../mockData'
import { OPTION_LETTERS, rankScores } from '../quizLogic'
import { usePlayers } from '../usePlayers'
import { useTeams } from '../useTeams'
import { useGame } from '../useGame'
import { useQuiz } from '../useQuiz'
import { useScores } from '../useScores'
import { useQuestionClock } from '../useQuestionClock'
import Avatar from './Avatar'
import Podium from './Podium'
import { teamPodiumEntries } from '../podiumData'
import { preGamePhase, useNextGameClock } from '../useNextGameClock'

// Big-screen display for a laptop plugged into a TV, opened at /?tv.
// It is a PASSIVE viewer: no login, no tab bar, read-only. It follows game_state and quiz_state
// live with the same hooks as the phones, but it is not a player and never writes anything:
// it does not answer, advance the countdown or reveal questions (that is the admins' job).

const OPTION_COLORS = ['#E63946', '#3B82F6', '#DDA83A', '#2ED573']
const IDLE_HIDE_MS = 3000

function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}

// Which screen to show. A running game always wins; a quiz started straight from the Quiz tab
// (game_state still idle) is shown too; otherwise the admin's tv_view decides.
function pickScreen(game, quiz, prePhase) {
  const gs = game.available ? game.status : 'idle'
  if (gs === 'countdown') return 'countdown'
  if (gs === 'results') return 'results'
  if (gs === 'live') return game.kind === 'quiz' && quiz.available ? 'quiz' : 'live'
  if (quiz.available && (quiz.status === 'question' || quiz.status === 'reveal')) return 'quiz'
  // the scheduled next game is seconds away (or due): count down, then show its name
  if (prePhase === 'count') return 'precount'
  if (prePhase === 'tv') return 'upnext'
  if (quiz.available && quiz.status === 'finished' && game.tvView === 'auto') return 'quiz'
  if (game.tvView === 'teams') return 'teams'
  if (game.tvView === 'quiz') return 'quizboard'
  return 'lobby'
}

// ---------- screens ----------

// Dedicated drinkers screen: two per team, shown after the game reveal.
// Until an admin presses "Choose", it waits on "Being chosen...".
// ---------- dedicated drinkers: slot-machine reels ----------
const ROLL_DELAY_MS = 3000 // screen shows the teams first, then the reels start
const ROLL_MS = 3400 // how long a reel spins before it lands
const REEL_LEN = 26 // faces on a reel strip (the last one is the real drinker)

// A reel of random faces from the team's drinkers that spins down and lands on the real one.
// A reshuffle (new `final`) spins just this reel again, straight away.
function Reel({ pool, final, delay, instant = false, onLanded }) {
  const finalId = final?.id || null
  const [landed, setLanded] = useState(false)
  const progress = useMotionValue(0)
  // the first drinker waits for the screen; a reroll (new drinker) spins straight away
  const firstId = useRef(finalId)

  const strip = useMemo(() => {
    const list = pool.length ? pool : final ? [final] : []
    if (!final || list.length < 2 || instant) return final ? [final] : []
    const out = []
    let last = null
    for (let i = 0; i < REEL_LEN - 1; i++) {
      const options = list.filter((p) => p.id !== last)
      const pick = options[Math.floor(Math.random() * options.length)] || list[0]
      out.push(pick)
      last = pick.id
    }
    out.push(final)
    return out
    // a new strip each time the reel (re)runs for a new drinker
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finalId])

  const n = strip.length
  const y = useTransform(progress, (v) => `${-(v * (n - 1) * 100) / n}%`)

  useEffect(() => {
    if (!n) return undefined
    setLanded(false)
    progress.set(0)
    if (n < 2) {
      setLanded(true)
      return undefined
    }
    const wait = finalId === firstId.current ? delay : 150
    const ctrl = animate(progress, 1, {
      duration: ROLL_MS / 1000,
      delay: wait / 1000,
      ease: [0.15, 0.55, 0.12, 1],
    })
    ctrl.then(() => {
      setLanded(true)
      onLanded?.()
    })
    return () => ctrl.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finalId])

  if (!final) return null
  return (
    <div className={`dr-slot ${landed ? 'is-landed' : 'is-rolling'}`}>
      <div className="dr-window">
        <motion.div className="dr-strip" style={{ y, height: `${n * 100}%` }}>
          {strip.map((p, i) => (
            <div key={i} className="dr-face" style={{ height: `${100 / n}%` }}>
              <Avatar player={p} size={96} />
            </div>
          ))}
        </motion.div>
        <span className="dr-window-shine" aria-hidden="true" />
      </div>
      {landed && (
        <span className="dr-burst" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i key={i} style={{ '--a': `${i * 36}deg` }} />
          ))}
        </span>
      )}
      <strong className="dr-name">{landed ? final.name : '???'}</strong>
    </div>
  )
}

// Grid that fits any number of teams on one screen (1 row up to 3 teams, 2 rows up to 6, then 3).
function drinkerGrid(count) {
  if (count <= 3) return { cols: Math.max(1, count), rows: 1 }
  if (count === 4) return { cols: 2, rows: 2 }
  if (count <= 6) return { cols: 3, rows: 2 }
  if (count <= 9) return { cols: 3, rows: 3 }
  return { cols: 4, rows: Math.ceil(count / 4) }
}

// Dedicated drinkers: two per team, picked automatically when the game starts. The teams show,
// then after a few seconds every reel spins at once and lands. Admins can reroll a slot.
function DrinkersScreen({ game, teams, keepIds = null, onDone }) {
  const rows = (teams || []).filter((t) => t.memberCount > 0)
  const chosen = rows.some((t) => t.drinkers?.length)
  const { cols, rows: gridRows } = drinkerGrid(rows.length)
  const [allLanded, setAllLanded] = useState(false)
  const rerolling = !!keepIds
  const startDelay = rerolling ? 600 : ROLL_DELAY_MS
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  useEffect(() => {
    if (!chosen) return undefined
    const landAt = startDelay + ROLL_MS + 600
    const t1 = setTimeout(() => setAllLanded(true), landAt)
    // hold on "Drink up!" for a moment, then the TV moves on to the game
    const t2 = setTimeout(() => onDoneRef.current?.(), landAt + DRINKERS_HOLD_MS)
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [chosen, startDelay])

  return (
    <div className={`tv-center dr-screen dr-rows-${Math.min(gridRows, 3)}`}>
      <motion.span
        className="tv-kicker"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        {game.title || 'GAME ON'}
      </motion.span>
      <motion.h1
        className="tv-title dr-title"
        initial={{ opacity: 0, scale: 0.85, letterSpacing: '0.3em' }}
        animate={{ opacity: 1, scale: 1, letterSpacing: '0em' }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        Dedicated Drinkers
      </motion.h1>
      <AnimatePresence mode="wait">
        <motion.span
          key={allLanded ? 'done' : 'rolling'}
          className={`dr-status ${allLanded ? 'is-done' : ''}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
        >
          {!chosen ? 'Being chosen…' : allLanded ? 'Drink up!' : 'Rolling…'}
        </motion.span>
      </AnimatePresence>

      {chosen && (
        <div className="dr-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {rows.map((t, i) => {
            const pool = t.members.filter((m) => !m.no_drink)
            return (
              <motion.div
                key={t.id}
                className="dr-team"
                style={{ '--team': t.color || '#DDA83A' }}
                initial={{ opacity: 0, y: 40, rotateX: -40 }}
                animate={{ opacity: 1, y: 0, rotateX: 0 }}
                transition={{ delay: 0.08 * i, type: 'spring', stiffness: 200, damping: 18 }}
              >
                <span className="dr-team-name"><TeamSymbol team={t} />{t.name}</span>
                <div className="dr-slots">
                  {[t.drinker_id, t.drinker2_id].map((id, slot) => {
                    const final = t.members.find((m) => m.id === id) || null
                    return final ? (
                      <Reel
                        key={slot}
                        pool={pool}
                        final={final}
                        delay={startDelay + slot * 250}
                        instant={!!keepIds?.has(final.id)}
                      />
                    ) : (
                      <div key={slot} className="dr-slot is-empty">
                        <div className="dr-window" />
                        <strong className="dr-name">No drinker</strong>
                      </div>
                    )
                  })}
                </div>
              </motion.div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Last 5 seconds before the scheduled next game.
function PreCount({ left, title }) {
  const secs = Math.max(1, Math.ceil(left / 1000))
  return (
    <div className="tv-center">
      <span className="tv-kicker">NEXT GAME IN</span>
      <div className="tv-count-wrap" role="timer" aria-label={`${secs} seconds`}>
        <AnimatePresence mode="popLayout">
          <motion.div
            key={secs}
            className="tv-count"
            initial={{ scale: 1.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            {secs}
          </motion.div>
        </AnimatePresence>
      </div>
      {title && <p className="tv-desc">Get ready…</p>}
    </div>
  )
}

// Time's up: the game's name, big, until an admin starts the round.
function UpNext({ game }) {
  return (
    <div className="tv-center">
      <motion.span
        className="tv-kicker"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        UP NEXT
      </motion.span>
      <motion.h1
        className="tv-title tv-title-xl"
        initial={{ scale: 1.5, opacity: 0, filter: 'blur(10px)' }}
        animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
        transition={{ type: 'spring', stiffness: 220, damping: 18 }}
      >
        {game?.title || 'Next game'}
      </motion.h1>
      {game?.description && (
        <motion.p className="tv-desc" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}>
          {game.description}
        </motion.p>
      )}
    </div>
  )
}

function Countdown({ game }) {
  const secs = Math.max(0, game.secondsLeft)
  return (
    <div className="tv-center">
      <span className="tv-kicker">GAME STARTING</span>
      <div className="tv-count-wrap" role="timer" aria-label={`Starting in ${secs} seconds`}>
        <AnimatePresence mode="popLayout">
          <motion.div
            key={secs}
            className={`tv-count ${secs === 0 ? 'is-go' : ''}`}
            initial={{ scale: 1.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            {secs === 0 ? 'GO' : secs}
          </motion.div>
        </AnimatePresence>
      </div>
      <h1 className="tv-title">{game.title || 'Next game'}</h1>
      {game.game?.description && <p className="tv-desc">{game.game.description}</p>}
    </div>
  )
}

const REVEAL_MS = 4000

// After the countdown: the game is revealed big for a few seconds, then the dedicated drinkers.
const DRINKERS_HOLD_MS = 4000

const drinkerIdsOf = (teams) =>
  (teams || []).flatMap((t) => [t.drinker_id, t.drinker2_id]).filter(Boolean)

function LiveGame({ game, teams }) {
  const [phase, setPhase] = useState('reveal')
  const [keepIds, setKeepIds] = useState(null)
  useEffect(() => {
    const t = setTimeout(() => setPhase('drinkers'), REVEAL_MS)
    return () => clearTimeout(t)
  }, [])

  // drinkers the TV last showed; if an admin rerolls one while the game is on, show the roll again
  const sig = drinkerIdsOf(teams).join(',')
  const shownSig = useRef(null)
  useEffect(() => {
    if (phase !== 'playing') return
    if (shownSig.current == null) {
      shownSig.current = sig
      return
    }
    if (sig !== shownSig.current) {
      setKeepIds(new Set(shownSig.current.split(',').filter((id) => sig.split(',').includes(id))))
      shownSig.current = sig
      setPhase('drinkers')
    }
  }, [sig, phase])

  function toPlaying() {
    shownSig.current = drinkerIdsOf(teams).join(',')
    setKeepIds(null)
    setPhase('playing')
  }
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={phase === 'drinkers' && keepIds ? `drinkers-${shownSig.current}` : phase}
        className="tv-live-phase"
        initial={{ opacity: 0, scale: 0.9, filter: 'blur(12px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        exit={{ opacity: 0, scale: 1.12, filter: 'blur(14px)' }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        {phase === 'reveal' ? (
          <GameReveal game={game} />
        ) : phase === 'drinkers' ? (
          <DrinkersScreen game={game} teams={teams} keepIds={keepIds} onDone={toPlaying} />
        ) : (
          <NowPlaying game={game} teams={teams} />
        )}
      </motion.div>
    </AnimatePresence>
  )
}

// The game being played, until an admin ends the round. Drinkers stay listed underneath.
function NowPlaying({ game, teams }) {
  const rows = (teams || []).filter((t) => t.memberCount > 0)
  return (
    <div className="tv-center np-screen">
      <span className="tv-pill">
        <i className="status-dot-pulse" aria-hidden="true" /> NOW PLAYING
      </span>
      <motion.h1
        className="tv-title tv-title-xl np-title"
        initial={{ y: 30, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 20 }}
      >
        {game.title || 'Game'}
      </motion.h1>
      {game.game?.description && <p className="tv-desc">{game.game.description}</p>}
      {rows.some((t) => t.drinkers?.length) && (
        <motion.div
          className="np-drinkers"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
        >
          <span className="np-drinkers-kicker">DEDICATED DRINKERS</span>
          <div className="np-drinkers-row">
            {rows.map((t) => (
              <div key={t.id} className="np-team" style={{ '--team': t.color || '#DDA83A' }}>
                <span className="np-team-name"><TeamSymbol team={t} />{t.name}</span>
                <div className="np-team-people">
                  {(t.drinkers || []).map((d) => (
                    <span key={d.id} className="np-person">
                      <Avatar player={d} size={40} />
                      <span>{d.name}</span>
                    </span>
                  ))}
                  {!t.drinkers?.length && <span className="np-none">No drinker</span>}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </div>
  )
}

function GameReveal({ game }) {
  return (
    <div className="tv-center">
      <span className="tv-pill">
        <i className="status-dot-pulse" aria-hidden="true" /> GAME ON
      </span>
      <motion.h1
        className="tv-title tv-title-xl"
        initial={{ scale: 1.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      >
        Game on: {game.title || 'Game'}
      </motion.h1>
      {game.game?.description && (
        <motion.p className="tv-desc" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          {game.game.description}
        </motion.p>
      )}
    </div>
  )
}

function Results({ game, players, teams, size }) {
  const { round, title } = game
  const loser = round?.loser_team_id ? teams.find((t) => t.id === round.loser_team_id) : null
  const winner = round?.winner_team_id ? teams.find((t) => t.id === round.winner_team_id) : null
  const ids = round?.picked_player_ids || []
  const picked = ids.map((id) => players.find((p) => p.id === id)).filter(Boolean)
  const drawKey = ids.join(',')
  const avatar = Math.round(Math.min(size.h * 0.24, (size.w * 0.8) / Math.max(picked.length, 4)))

  if (round?.ended_at && !loser) {
    const drinkTeams = teams.filter((t) => picked.some((p) => p.team_id === t.id))
    return (
      <div className="tv-center tv-results res-screen">
        <span className="tv-kicker">GAME OVER · {title}</span>
        {winner ? (
          <motion.div
            className="res-winner"
            style={{ '--team': winner.color || '#DDA83A' }}
            initial={{ scale: 0.4, opacity: 0, rotate: -6 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 220, damping: 14 }}
          >
            <span className="res-winner-label">WINNERS</span>
            <h1 className="res-winner-name">{winner.name}</h1>
          </motion.div>
        ) : (
          <h1 className="tv-title">No winner</h1>
        )}
        <motion.p
          className="res-drink-label"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 }}
        >
          {winner ? 'EVERYONE ELSE DRINKS' : 'EVERYONE DRINKS'}
        </motion.p>
        <div className="res-teams" key={drawKey}>
          {drinkTeams.map((t, i) => (
            <motion.div
              key={t.id}
              className="res-team"
              style={{ '--team': t.color || '#DDA83A' }}
              initial={{ opacity: 0, y: 40, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: 1.1 + i * 0.25, type: 'spring', stiffness: 200, damping: 15 }}
            >
              <span className="res-team-name"><TeamSymbol team={t} />{t.name}</span>
              <div className="res-team-people">
                {picked
                  .filter((p) => p.team_id === t.id)
                  .map((p) => (
                    <span key={p.id} className="res-person">
                      <Avatar player={p} size={56} />
                      <strong>{p.name}</strong>
                    </span>
                  ))}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    )
  }

  if (!round || !loser) {
    return (
      <div className="tv-center">
        <span className="tv-kicker">ROUND OVER</span>
        <h1 className="tv-title">{title || 'Round over'}</h1>
        <p className="tv-desc">The admins are drawing...</p>
      </div>
    )
  }

  return (
    <div className="tv-center tv-results">
      <span className="tv-kicker">ROUND OVER · {title}</span>
      {winner && (
        <p className="tv-winner">
          Winner <strong style={{ color: winner.color }}>{winner.name}</strong>
        </p>
      )}
      <motion.div
        key={`loser-${loser.id}`}
        initial={{ opacity: 0, y: 30, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="tv-label">LOSING TEAM</span>
        <h1 className="tv-loser" style={{ color: loser.color }}>
          {loser.name}
        </h1>
      </motion.div>
      <p className="tv-label tv-label-gold">
        {picked.length === 1 ? 'Drawn to take the forfeit' : `${picked.length} drawn to take the forfeit`}
      </p>
      <ul className="tv-picked" key={drawKey}>
        {picked.map((p, i) => (
          <motion.li
            key={p.id}
            className="tv-picked-item"
            initial={{ opacity: 0, y: 60, scale: 0.6 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.9 + i * 0.7, type: 'spring', stiffness: 200, damping: 14 }}
          >
            <Avatar player={p} size={avatar} />
            <strong>{p.name}</strong>
          </motion.li>
        ))}
      </ul>
    </div>
  )
}

function QuestionScreen({ quiz }) {
  const { currentQuestion: q, runId, state, questionNumber, runQuestionCount, answeredCount, totalPlayers } = quiz
  const clock = useQuestionClock(runId, state?.current_question_id || null, q?.time_limit_s, true)
  const secs = Math.ceil(clock.remainingMs / 1000)
  const low = clock.remainingMs <= 5000
  if (!q) return <Notice text="This question is no longer available." />
  return (
    <div className="tv-quiz">
      <div className="tv-quiz-head">
        <span className="tv-pill">
          Question {questionNumber} of {runQuestionCount || '?'}
        </span>
        <span className={`tv-timer ${low ? 'is-low' : ''}`} role="timer">
          {secs}
        </span>
      </div>
      <h1 className="tv-prompt">{q.prompt}</h1>
      <div className="tv-options">
        {q.options.map((text, i) => (
          <div key={i} className="tv-option" style={{ '--c': OPTION_COLORS[i] }}>
            <span className="tv-option-badge">{OPTION_LETTERS[i]}</span>
            <span className="tv-option-text">{text}</span>
          </div>
        ))}
      </div>
      <div className="tv-quiz-foot">
        <div className={`tv-timebar ${low ? 'is-low' : ''}`} aria-hidden="true">
          <span style={{ width: `${Math.round(clock.fraction * 1000) / 10}%` }} />
        </div>
        <span className="tv-answered">
          {answeredCount}
          {totalPlayers > 0 ? ` / ${totalPlayers}` : ''} answered
        </span>
      </div>
    </div>
  )
}

// Kahoot-style: the answer first, then the leaderboard (top 5, streaks, drops, stinkers).
const ANSWER_HOLD_MS = 5000
// Finale: star players first, then the team totals (the result that counts).
const STARS_HOLD_MS = 10000

// true once `ms` has passed since mount (quiz screens remount per question, so no reset needed)
function useAfter(ms) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setDone(true), ms)
    return () => clearTimeout(t)
  }, [ms])
  return done
}

function teamColorOf(teams) {
  const byId = new Map((teams || []).map((t) => [t.id, t.color]))
  return (p) => byId.get(p?.player?.team_id) || 'var(--text-primary)'
}

function Move({ move }) {
  if (move === null || move === undefined) return <span className="qb-move" aria-hidden="true" />
  if (move > 0) return <span className="qb-move is-up">▲{move}</span>
  if (move < 0) return <span className="qb-move is-down">▼{-move}</span>
  return <span className="qb-move is-same">–</span>
}

function Moment({ icon, title, rows, value, empty, color, delay, tone }) {
  return (
    <motion.section
      className={`qb-moment ${tone ? `is-${tone}` : ''}`}
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <h3 className="qb-moment-title">
        <span className="qb-moment-icon" aria-hidden="true">
          {icon}
        </span>{' '}
        {title}
      </h3>
      {rows.length === 0 ? (
        <p className="qb-moment-empty">{empty}</p>
      ) : (
        <ul className="qb-moment-list">
          {rows.map((p) => (
            <li key={p.player_id}>
              <span className="qb-moment-name" style={{ color: color(p) }}>
                {p.name}
              </span>
              <span className="qb-moment-val">{value(p)}</span>
            </li>
          ))}
        </ul>
      )}
    </motion.section>
  )
}

function QuizLeaderboard({ quiz, teams }) {
  const { insights, questionNumber, runQuestionCount } = quiz
  const color = teamColorOf(teams)
  const last = questionNumber >= runQuestionCount && runQuestionCount > 0
  // streaks / dark horses / drops / stinkers only mean something after a few questions
  const showMoments = insights.counted >= 3
  return (
    <div className="tv-quiz">
      <div className="tv-quiz-head">
        <span className="tv-pill">Leaderboard</span>
        <span className="tv-pill is-soft">
          {last ? 'Final question done' : `After question ${questionNumber} of ${runQuestionCount || '?'}`}
        </span>
      </div>
      <div className={`qb ${showMoments ? '' : 'is-solo'}`}>
        <ol className="qb-top">
          {insights.leaders.map((p, i) => (
            <motion.li
              key={p.player_id}
              className={i === 0 ? 'is-first' : ''}
              initial={{ opacity: 0, x: -70 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 + (insights.leaders.length - 1 - i) * 0.18, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="qb-rank">{p.rank}</span>
              <Move move={p.move} />
              <span className="qb-name" style={{ color: color(p) }}>
                {p.name}
              </span>
              {p.streak >= 2 && (
                <span className="qb-streak">
                  <IconFlame /> {p.streak}
                </span>
              )}
              {p.lastPoints > 0 && <span className="qb-gain">+{p.lastPoints}</span>}
              <span className="qb-pts">{p.points}</span>
            </motion.li>
          ))}
        </ol>
        {showMoments && (
          <div className="qb-side">
            <Moment
              icon={<IconFlame />}
              title="On a streak"
              rows={insights.streaks}
              value={(p) => `${p.streak} in a row`}
              empty="Nobody's on a run yet"
              color={color}
              delay={1.1}
              tone="hot"
            />
            <Moment
              icon={<IconHorse />}
              title="Dark horse"
              rows={insights.darkHorses}
              value={(p) => `\u25B2 ${p.climb} from #${p.worstRank}`}
              empty={insights.counted < 3 ? 'Climbing starts soon' : 'Nobody coming from the back. Yet.'}
              color={color}
              delay={1.25}
              tone="horse"
            />
            <Moment
              icon={<IconTrendDown />}
              title="Just dropped"
              rows={insights.dropped}
              value={(p) => `▼ ${-p.move} to #${p.rank}`}
              empty={insights.counted < 2 ? 'Ask again after the next one' : 'Nobody slipped. Yet.'}
              color={color}
              delay={1.35}
              tone="down"
            />
            <Moment
              icon={<IconSkull />}
              title="Absolute stinker"
              rows={insights.stinkers}
              value={(p) => `${p.points} pts · ${p.misses} missed`}
              empty="Everyone's holding it together"
              color={color}
              delay={1.6}
              tone="stink"
            />
          </div>
        )}
      </div>
    </div>
  )
}

function AnswerReveal({ quiz }) {
  const { currentQuestion: q, questionNumber, runQuestionCount, currentOptionCounts } = quiz
  return (
    <div className="tv-quiz">
      <div className="tv-quiz-head">
        <span className="tv-pill">
          Question {questionNumber} of {runQuestionCount || '?'}
        </span>
        <span className="tv-pill is-soft">Answer revealed</span>
      </div>
      <h1 className="tv-prompt tv-prompt-sm">{q.prompt}</h1>
      <div className="tv-options tv-options-reveal">
        {q.options.map((text, i) => {
          const correct = i === q.correct_index
          const n = currentOptionCounts[i] || 0
          return (
            <div key={i} className={`tv-option ${correct ? 'is-correct' : 'is-dim'}`} style={{ '--c': OPTION_COLORS[i] }}>
              <span className="tv-option-badge">{OPTION_LETTERS[i]}</span>
              <span className="tv-option-text">{text}</span>
              <span className="tv-option-count">
                {n} {n === 1 ? 'pick' : 'picks'}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function RevealScreen({ quiz, teams }) {
  const showBoard = useAfter(ANSWER_HOLD_MS)
  if (!quiz.currentQuestion) return <Notice text="This question is no longer available." />
  const board = showBoard && quiz.insights.leaders.length > 0
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={board ? 'board' : 'answer'}
        className="qb-stage"
        initial={{ opacity: 0, scale: 0.97, filter: 'blur(8px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        exit={{ opacity: 0, scale: 1.03, filter: 'blur(8px)' }}
        transition={{ duration: 0.5 }}
      >
        {board ? <QuizLeaderboard quiz={quiz} teams={teams} /> : <AnswerReveal quiz={quiz} />}
      </motion.div>
    </AnimatePresence>
  )
}

function Bars({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.points))
  if (rows.length === 0) return <p className="tv-muted">{empty}</p>
  return (
    <ul className="tv-bars">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="tv-bar-head">
            <strong style={{ color: r.color }}><TeamSymbol team={r} />{r.name}</strong>
            <span>{r.points}</span>
          </div>
          <div className="tv-bar-track">
            <motion.span
              style={{ backgroundColor: r.color }}
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(2, (Math.max(0, r.points) / max) * 100)}%` }}
              transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

function StarPlayers({ quiz, teams }) {
  const { insights } = quiz
  const color = teamColorOf(teams)
  const scored = insights.leaders.filter((s) => s.points > 0)
  const podium = scored.slice(0, 3)
  const next = scored.slice(3, 5)
  // podium order: 2nd, 1st, 3rd
  const order = [podium[1], podium[0], podium[2]]
  const worst = insights.stinkers[0]
  return (
    <div className="tv-finished">
      <div className="tv-finished-main">
        <span className="tv-kicker">{quiz.quizTitle.toUpperCase()} · STAR PLAYERS</span>
        {scored.length === 0 ? (
          <p className="tv-muted">Nobody scored this time.</p>
        ) : (
          <>
            <div className="tv-podium">
              {order.map((s, i) =>
                s ? (
                  <motion.div
                    key={s.player_id}
                    className={`tv-pod tv-pod-${s.rank <= 3 ? s.rank : 3}`}
                    initial={{ opacity: 0, y: 60 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 + (i === 1 ? 0.8 : i === 0 ? 0.4 : 0), duration: 0.6 }}
                  >
                    <span className="tv-pod-name" style={{ color: color(s) }}>
                      {s.name}
                    </span>
                    <div className="tv-pod-block">
                      <span className="tv-pod-place">{s.rank}</span>
                      <span className="tv-pod-pts">{s.points} pts</span>
                    </div>
                  </motion.div>
                ) : (
                  <div key={i} className="tv-pod tv-pod-empty" />
                ),
              )}
            </div>
            {next.length > 0 && (
              <ol className="tv-rank-list tv-rank-list-sm">
                {next.map((s) => (
                  <li key={s.player_id}>
                    <span className="tv-rank-num">{s.rank}</span>
                    <span className="tv-rank-name" style={{ color: color(s) }}>
                      {s.name}
                    </span>
                    <span className="tv-rank-pts">{s.points}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
      <div className="qb-side">
        <Moment
          icon={<IconFlame />}
          title="Longest streak"
          rows={insights.bestStreak ? [insights.bestStreak] : []}
          value={(p) => `${p.bestStreak} in a row`}
          empty="No streaks tonight"
          color={color}
          delay={1.4}
          tone="hot"
        />
        <Moment
          icon={<IconHorse />}
          title="Dark horse"
          rows={insights.darkHorse ? [insights.darkHorse] : []}
          value={(p) => `up from #${p.worstRank} to #${p.rank}`}
          empty="No comeback tonight"
          color={color}
          delay={1.6}
          tone="horse"
        />
        <Moment
          icon={<IconSkull />}
          title="Absolute stinker"
          rows={worst ? [worst] : []}
          value={(p) => `${p.points} pts · ${p.misses} missed`}
          empty="Nobody stank it out"
          color={color}
          delay={1.8}
          tone="stink"
        />
        <p className="qb-next-hint">{quiz.isKahoot ? 'The team point is coming up…' : 'Team totals coming up…'}</p>
      </div>
    </div>
  )
}

function TeamFinale({ quiz }) {
  const rows = quiz.teamStandings.map((t) => ({ id: t.team_id, name: t.name, color: t.color, symbol: t.symbol, points: t.points }))
  const top = quiz.teamStandings[0]
  const tie = top && quiz.teamStandings.filter((t) => t.rank === 1).length > 1
  return (
    <div className="tv-team-final">
      <span className="tv-kicker">{quiz.quizTitle.toUpperCase()} · FINAL TEAM TOTALS</span>
      {top && top.points > 0 && (
        <motion.h1
          className="tv-team-final-head"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 1.2, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        >
          {tie ? (
            "It's a tie at the top!"
          ) : (
            <>
              <span style={{ color: top.color }}><TeamSymbol team={top} />{top.name}</span> win the quiz
            </>
          )}
        </motion.h1>
      )}
      <div className="tv-team-final-bars">
        <Bars rows={rows} empty="No teams yet" />
      </div>
    </div>
  )
}

// Kahoot finale: no team totals. Shows who the high scorers are and which team wins the point.
const KAHOOT_TV_ROWS = 10

function KahootFinale({ quiz, teams }) {
  const r = quiz.kahootResult
  const color = teamColorOf(teams)
  if (!r) return null
  const byId = new Map((teams || []).map((t) => [t.id, t]))
  const winners = r.winners.map((w) => ({ ...w, team: byId.get(w.team_id) })).filter((w) => w.team)
  const count = winners[0]?.count || 0
  const shown = r.highScorers.slice(0, KAHOOT_TV_ROWS)
  return (
    <div className="tv-team-final">
      <span className="tv-kicker">KAHOOT · HIGH SCORERS</span>
      <motion.h1
        className="tv-team-final-head"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 1.2, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      >
        {winners.length === 0 ? (
          'No team takes the point'
        ) : (
          <>
            {winners.map((w, i) => (
              <span key={w.team_id}>
                {i > 0 && (i === winners.length - 1 ? ' and ' : ', ')}
                <span style={{ color: w.team.color }}>
                  <TeamSymbol team={w.team} />
                  {w.team.name}
                </span>
              </span>
            ))}{' '}
            win the point — {count} {count === 1 ? 'high scorer' : 'high scorers'}
          </>
        )}
      </motion.h1>
      {shown.length > 0 && (
        <ol className="tv-rank-list tv-rank-list-sm tv-kahoot-hs">
          {shown.map((s) => (
            <li key={s.player_id}>
              <span className="tv-rank-num">{s.rank}</span>
              <span className="tv-rank-name" style={{ color: color({ player: { team_id: s.team_id } }) }}>
                {s.name}
              </span>
              <span className="tv-rank-pts">{s.points}</span>
            </li>
          ))}
        </ol>
      )}
      {r.highScorers.length > shown.length && (
        <p className="tv-muted">and {r.highScorers.length - shown.length} more high scorers</p>
      )}
    </div>
  )
}

function FinishedScreen({ quiz, teams }) {
  const showTeams = useAfter(STARS_HOLD_MS)
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={showTeams ? 'teams' : 'stars'}
        className="qb-stage"
        initial={{ opacity: 0, scale: 0.97, filter: 'blur(8px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        exit={{ opacity: 0, scale: 1.03, filter: 'blur(8px)' }}
        transition={{ duration: 0.6 }}
      >
        {showTeams ? (
          quiz.isKahoot ? (
            <KahootFinale quiz={quiz} teams={teams} />
          ) : (
            <TeamFinale quiz={quiz} />
          )
        ) : (
          <StarPlayers quiz={quiz} teams={teams} />
        )}
      </motion.div>
    </AnimatePresence>
  )
}

function QuizScreen({ quiz, teams }) {
  if (quiz.status === 'question') return <QuestionScreen quiz={quiz} />
  if (quiz.status === 'reveal') return <RevealScreen quiz={quiz} teams={teams} />
  if (quiz.status === 'finished') return <FinishedScreen quiz={quiz} teams={teams} />
  return (
    <div className="tv-center">
      <span className="tv-pill">
        <i className="status-dot-pulse" aria-hidden="true" /> {quiz.quizTitle.toUpperCase()}
      </span>
      <h1 className="tv-title tv-title-xl">Quiz starting...</h1>
    </div>
  )
}

function Notice({ text }) {
  return (
    <div className="tv-center">
      <p className="tv-desc">{text}</p>
    </div>
  )
}

function useTvCountdown(atIso, offsetMs) {
  const at = atIso ? Date.parse(atIso) : null
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!at) return undefined
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [at])
  if (!at) return null
  const total = Math.max(0, Math.ceil((at - (now + (offsetMs || 0))) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (total === 0) return 'Starting now'
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s).padStart(2, '0')}`
}

function Lobby({ guestCount, nextGame, nextGameAt, offsetMs, size }) {
  const partyCode = DEMO_MODE ? MOCK_PARTY_CODE : PARTY_CODE
  const url = window.location.origin + window.location.pathname
  const shown = url.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const qr = Math.round(Math.min(size.h * 0.28, size.w * 0.2))
  const startsIn = useTvCountdown(nextGameAt, offsetMs)
  return (
    <div className="tv-lobby">
      <div className="tv-lobby-main">
        <span className="tv-kicker">PGLA PRESENTS</span>
        <h1 className="tv-brand">SeshMas</h1>
        <p className="tv-tagline">The Christmas Party · 2026</p>
        <div className="tv-next-card">
          <div className="tv-next-head">
            <span className="tv-label tv-label-gold">UP NEXT</span>
            {startsIn && nextGame && <span className="tv-next-timer">{startsIn}</span>}
          </div>
          {nextGame ? (
            <>
              <strong className="tv-next-title">{nextGame.title}</strong>
              {nextGame.description && <span className="tv-next-desc">{nextGame.description}</span>}
            </>
          ) : (
            <p className="tv-muted">Games will be announced soon</p>
          )}
        </div>
      </div>
      <aside className="tv-join tv-join-panel">
        <span className="tv-label tv-label-gold">SCAN TO JOIN</span>
        <div className="tv-qr">
          <QRCodeSVG value={url} size={qr} marginSize={0} fgColor="#0A0506" bgColor="#FFF8F0" style={{ width: qr, height: qr, display: 'block' }} />
        </div>
        <p className="tv-url">{shown}</p>
        <div className="tv-code">
          <span className="tv-label">PARTY CODE</span>
          <strong>{partyCode}</strong>
        </div>
        <p className="tv-guests">
          <strong>{guestCount}</strong> {guestCount === 1 ? 'guest' : 'guests'} in the house
        </p>
      </aside>
    </div>
  )
}

function TeamStandings({ teams }) {
  const rows = [...teams]
    .sort((a, b) => b.totalPoints - a.totalPoints || String(a.name).localeCompare(String(b.name)))
    .map((t) => ({ id: t.id, name: t.name, color: t.color, symbol: t.symbol, points: t.totalPoints }))
  const podium = teamPodiumEntries(teams)
  return (
    <div className="tv-board tv-board-teams">
      <span className="tv-kicker">TEAM STANDINGS</span>
      <div className={podium.any ? 'tv-board-split' : undefined}>
        {podium.any && <Podium entries={podium.entries} variant="team" showValues grand className="quiz-podium tv-team-podium" />}
        <Bars rows={rows} empty="No teams yet" />
      </div>
    </div>
  )
}

function QuizBoard({ rows }) {
  const top = rows.slice(0, 8)
  return (
    <div className="tv-board">
      <span className="tv-kicker">QUIZ · LEADERBOARD</span>
      {top.length === 0 ? (
        <p className="tv-muted">No quiz points yet</p>
      ) : (
        <ol className="tv-rank-list tv-rank-list-lg">
          {top.map((s) => (
            <li key={s.player_id}>
              <span className="tv-rank-num">{s.rank}</span>
              <span className="tv-rank-name">{s.name}</span>
              <span className="tv-rank-pts">{s.points}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// ---------- page ----------

export default function TvDisplay() {
  const { players, live } = usePlayers()
  const teamsState = useTeams(null)
  const game = useGame({ isAdmin: false, autoRun: true })
  const quiz = useQuiz({ playerId: null, players, teams: teamsState.teams, isAdmin: false, watchAnswers: true })
  const scoreRows = useScores()
  const size = useViewport()
  const quizBoard = useMemo(() => rankScores(scoreRows, players), [scoreRows, players])

  // fullscreen button: shown on mouse movement, hidden after a few idle seconds
  const [uiVisible, setUiVisible] = useState(true)
  const [isFull, setIsFull] = useState(() => !!document.fullscreenElement)
  const hideTimer = useRef(null)
  useEffect(() => {
    const wake = () => {
      setUiVisible(true)
      clearTimeout(hideTimer.current)
      hideTimer.current = setTimeout(() => setUiVisible(false), IDLE_HIDE_MS)
    }
    wake()
    window.addEventListener('mousemove', wake)
    window.addEventListener('keydown', wake)
    const onFs = () => setIsFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      clearTimeout(hideTimer.current)
      window.removeEventListener('mousemove', wake)
      window.removeEventListener('keydown', wake)
      document.removeEventListener('fullscreenchange', onFs)
    }
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }

  const preIdle = game.available && game.status === 'idle' && !!game.nextGame
  const preLeft = useNextGameClock(game.nextGameAt, game.serverOffsetMs, preIdle)
  const prePhase = preIdle ? preGamePhase(preLeft) : null
  const screen = pickScreen(game, quiz, prePhase)
  const teams = teamsState.teams

  let body
  if (screen === 'precount') body = <PreCount left={preLeft} title={game.nextGame?.title} />
  else if (screen === 'upnext') body = <UpNext game={game.nextGame} />
  else if (screen === 'countdown') body = <Countdown game={game} />
  else if (screen === 'live') body = <LiveGame game={game} teams={teams} />
  else if (screen === 'results') body = <Results game={game} players={players} teams={teams} size={size} />
  else if (screen === 'quiz') body = <QuizScreen quiz={quiz} teams={teamsState.teams} />
  else if (screen === 'teams') body = <TeamStandings teams={teams} />
  else if (screen === 'quizboard') body = <QuizBoard rows={quizBoard} />
  else
    body = (
      <Lobby
        guestCount={players.length}
        nextGame={game.nextGame}
        nextGameAt={game.nextGameAt}
        offsetMs={game.serverOffsetMs}
        size={size}
      />
    )

  // a new screen (or question) fades in
  const key = screen === 'quiz' ? `quiz-${quiz.status}-${quiz.questionNumber}` : screen

  return (
    <div className={`tv ${uiVisible ? '' : 'is-idle'}`}>
      <div className="tv-body">
        <AnimatePresence mode="wait">
          <motion.div
            key={key}
            className="tv-screen"
            initial={{ opacity: 0, scale: 0.94, filter: 'blur(10px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 1.06, filter: 'blur(10px)' }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            {body}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="tv-chrome">
        <span className={`tv-live ${live ? 'on' : ''}`}>{live ? 'LIVE' : 'CONNECTING'}</span>
        <button type="button" className={`tv-fs ${uiVisible ? 'show' : ''}`} onClick={toggleFullscreen} tabIndex={uiVisible ? 0 : -1}>
          {isFull ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </div>
    </div>
  )
}
