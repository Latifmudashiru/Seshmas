import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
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
function pickScreen(game, quiz) {
  const gs = game.available ? game.status : 'idle'
  if (gs === 'countdown') return 'countdown'
  if (gs === 'results') return 'results'
  if (gs === 'live') return game.kind === 'quiz' && quiz.available ? 'quiz' : 'live'
  if (quiz.available && (quiz.status === 'question' || quiz.status === 'reveal')) return 'quiz'
  if (quiz.available && quiz.status === 'finished' && game.tvView === 'auto') return 'quiz'
  if (game.tvView === 'teams') return 'teams'
  if (game.tvView === 'quiz') return 'quizboard'
  return 'lobby'
}

// ---------- screens ----------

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

function LiveGame({ game }) {
  return (
    <div className="tv-center">
      <span className="tv-pill">
        <i className="status-dot-pulse" aria-hidden="true" /> GAME ON
      </span>
      <h1 className="tv-title tv-title-xl">Game on: {game.title || 'Game'}</h1>
      {game.game?.description && <p className="tv-desc">{game.game.description}</p>}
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

function RevealScreen({ quiz }) {
  const { currentQuestion: q, questionNumber, runQuestionCount, currentOptionCounts, standings } = quiz
  const top = standings.filter((s) => s.points > 0).slice(0, 5)
  if (!q) return <Notice text="This question is no longer available." />
  return (
    <div className="tv-quiz">
      <div className="tv-quiz-head">
        <span className="tv-pill">
          Question {questionNumber} of {runQuestionCount || '?'}
        </span>
        <span className="tv-pill is-soft">Answer revealed</span>
      </div>
      <h1 className="tv-prompt tv-prompt-sm">{q.prompt}</h1>
      <div className="tv-reveal">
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
        <aside className="tv-panel">
          <h2 className="tv-panel-title">Top players</h2>
          {top.length === 0 ? (
            <p className="tv-muted">No points yet</p>
          ) : (
            <ol className="tv-rank-list">
              {top.map((s) => (
                <li key={s.player_id}>
                  <span className="tv-rank-num">{s.rank}</span>
                  <span className="tv-rank-name">{s.name}</span>
                  <span className="tv-rank-pts">{s.points}</span>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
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
            <strong style={{ color: r.color }}>{r.name}</strong>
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

function FinishedScreen({ quiz }) {
  const { standings, teamStandings } = quiz
  const scored = standings.filter((s) => s.points > 0)
  const podium = scored.slice(0, 3)
  const next = scored.slice(3, 8)
  // podium order: 2nd, 1st, 3rd
  const order = [podium[1], podium[0], podium[2]]
  const teamRows = teamStandings.map((t) => ({ id: t.team_id, name: t.name, color: t.color, points: t.points }))
  return (
    <div className="tv-finished">
      <div className="tv-finished-main">
        <span className="tv-kicker">SESH QUIZ · FINAL RESULTS</span>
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
                    transition={{ delay: 0.2 + (i === 1 ? 0.8 : i === 0 ? 0.4 : 0) , duration: 0.6 }}
                  >
                    <span className="tv-pod-name">{s.name}</span>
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
                    <span className="tv-rank-name">{s.name}</span>
                    <span className="tv-rank-pts">{s.points}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>
      <aside className="tv-panel">
        <h2 className="tv-panel-title">Team quiz standings</h2>
        <Bars rows={teamRows} empty="No teams yet" />
      </aside>
    </div>
  )
}

function QuizScreen({ quiz }) {
  if (quiz.status === 'question') return <QuestionScreen quiz={quiz} />
  if (quiz.status === 'reveal') return <RevealScreen quiz={quiz} />
  if (quiz.status === 'finished') return <FinishedScreen quiz={quiz} />
  return (
    <div className="tv-center">
      <span className="tv-pill">
        <i className="status-dot-pulse" aria-hidden="true" /> SESH QUIZ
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
    .map((t) => ({ id: t.id, name: t.name, color: t.color, points: t.totalPoints }))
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
      <span className="tv-kicker">SESH QUIZ · LEADERBOARD</span>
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
  const game = useGame({ isAdmin: false })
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

  const screen = pickScreen(game, quiz)
  const teams = teamsState.teams

  let body
  if (screen === 'countdown') body = <Countdown game={game} />
  else if (screen === 'live') body = <LiveGame game={game} />
  else if (screen === 'results') body = <Results game={game} players={players} teams={teams} size={size} />
  else if (screen === 'quiz') body = <QuizScreen quiz={quiz} />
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
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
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
