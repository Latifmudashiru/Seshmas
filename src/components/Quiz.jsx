import { useEffect, useRef, useState } from 'react'
import TeamSymbol from './TeamSymbol'
import { useQuestionClock } from '../useQuestionClock'
import { useNextQuestionCountdown } from '../useQuiz'
import { OPTION_LETTERS, quizPoints } from '../quizLogic'
import Avatar from './Avatar'
import Podium from './Podium'
import QuizSetToggle from './QuizSetToggle'
import { playerPodiumEntries } from '../podiumData'
import { IconBack, IconCheck, IconFlame } from './Icons'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// ---------- small shared pieces ----------

function OptionBody({ index, text, trail }) {
  return (
    <>
      <span className={`quiz-badge quiz-badge-${index}`} aria-hidden="true">
        {OPTION_LETTERS[index]}
      </span>
      <span className="quiz-option-text">{text}</span>
      {trail}
    </>
  )
}

function QuestionHead({ quiz, clock, showTimer }) {
  const { questionNumber, runQuestionCount, currentQuestion } = quiz
  const secs = Math.ceil(clock.remainingMs / 1000)
  const low = clock.remainingMs <= 5000
  return (
    <div className="quiz-head">
      <div className="quiz-head-row">
        <span className="quiz-pill">
          Question {questionNumber} of {runQuestionCount || '?'}
        </span>
        {showTimer && (
          <span className={`quiz-timer ${low ? 'is-low' : ''}`} role="timer" aria-label="Time left">
            {secs}s
          </span>
        )}
      </div>
      {showTimer && (
        <div className={`quiz-timebar ${low ? 'is-low' : ''}`} aria-hidden="true">
          <span className="quiz-timebar-fill" style={{ width: `${Math.round(clock.fraction * 1000) / 10}%` }} />
        </div>
      )}
      {currentQuestion && <h2 className="quiz-prompt">{currentQuestion.prompt}</h2>}
    </div>
  )
}

// "Next question in N..." line for a Kahoot reveal (null when the run does not advance by itself).
function NextInLine({ quiz, className = 'quiz-status' }) {
  const left = useNextQuestionCountdown(quiz)
  if (left == null) return null
  const last = quiz.runQuestionCount > 0 && quiz.questionNumber >= quiz.runQuestionCount
  return (
    <p className={className} role="timer" aria-live="off">
      {last ? 'Final results' : 'Next question'} in {left}...
    </p>
  )
}

function HostControls({ quiz, mode, notify }) {
  const { actions, busy, questionNumber, runQuestionCount } = quiz
  const isLast = runQuestionCount > 0 && questionNumber >= runQuestionCount

  async function run(fn) {
    const res = await fn()
    if (res?.error) notify(res.error)
  }

  function handleEnd() {
    const text =
      mode === 'question'
        ? "End the quiz now? This question won't count."
        : 'End the quiz now? Points so far stay on the leaderboard.'
    if (window.confirm(text)) run(actions.end)
  }

  async function toggleAuto() {
    const res = await actions.setAutoAdvance(!quiz.autoAdvance)
    if (res?.error) notify(`Couldn't change auto-advance: ${res.error}. Run PART 13 of supabase/schema.sql.`)
  }

  return (
    <div className="quiz-host-controls">
      {quiz.isKahoot && mode === 'reveal' && <NextInLine quiz={quiz} />}
      {quiz.isKahoot && !quiz.autoAdvance && (
        <p className="quiz-status is-locked">Auto-advance is paused. Use the buttons to move on.</p>
      )}
      {mode === 'question' ? (
        <button type="button" className="btn-luxury-gold" onClick={() => run(actions.reveal)} disabled={busy}>
          Reveal answer
        </button>
      ) : (
        <button type="button" className="btn-luxury-gold" onClick={() => run(actions.next)} disabled={busy}>
          {isLast ? 'Show final results' : 'Next question'}
        </button>
      )}
      {quiz.isKahoot && (
        <button type="button" className="btn-luxury-outline quiz-btn-block" onClick={toggleAuto} aria-pressed={!quiz.autoAdvance}>
          {quiz.autoAdvance ? 'Pause auto-advance' : 'Resume auto-advance'}
        </button>
      )}
      <button type="button" className="link danger quiz-end-link" onClick={handleEnd} disabled={busy}>
        End quiz
      </button>
    </div>
  )
}

// Admin only. Points belong to teams, so the standings are per team.
function TeamRows({ rows }) {
  return rows.map((t) => (
    <div className="rank-row" key={t.team_id}>
      <span className="rank-num">{t.rank}</span>
      <span className="rank-who">
        <span className="team-color-dot" style={{ backgroundColor: t.color }} />
        <strong style={{ color: t.color }}><TeamSymbol team={t} />{t.name}</strong>
      </span>
      <span className="score">{t.points}</span>
    </div>
  ))
}

// Admin only. This quiz's individual points (guests only ever see their own, see OwnResult).
function PlayerRows({ rows, onOpenProfile }) {
  return rows.map((r) => (
    <div className="rank-row" key={r.player_id}>
      <span className="rank-num">{r.rank}</span>
      <button type="button" className="rank-who" onClick={() => onOpenProfile?.(r.player_id)}>
        <Avatar player={r.player || { id: r.player_id, name: r.name }} size={36} />
        <strong>{r.name}</strong>
      </button>
      <span className="score">{r.points}</span>
    </div>
  ))
}

// Kahoot finale: which team wins the team point. Admins also see the high scorers with their points.
function KahootFinale({ quiz, isAdmin, onOpenProfile }) {
  const { kahootResult: r, teamStandings, myStanding } = quiz
  if (!r) return null
  const teamOf = new Map(teamStandings.map((t) => [t.team_id, t]))
  const winners = r.winners.map((w) => ({ ...w, team: teamOf.get(w.team_id) })).filter((w) => w.team)
  const count = winners[0]?.count || 0
  const names = winners.map((w, i) => (
    <span key={w.team_id}>
      {i > 0 && (i === winners.length - 1 ? ' and ' : ', ')}
      <strong style={{ color: w.team.color }}>
        <TeamSymbol team={w.team} />
        {w.team.name}
      </strong>
    </span>
  ))
  const meHigh = !isAdmin && !!myStanding && r.highScorers.some((h) => h.player_id === myStanding.player_id)
  return (
    <div className="quiz-standings luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Team point</h2>
        <span className="section-caption-tag">MOST HIGH SCORERS</span>
      </div>
      {winners.length === 0 ? (
        <p className="quiz-muted">No team had a high scorer, so nobody wins the point.</p>
      ) : (
        <p className="quiz-kahoot-win">
          {names} {winners.length > 1 ? 'both' : ''} win the point — {plural(count, 'high scorer', 'high scorers')}
        </p>
      )}
      {meHigh && <p className="quiz-muted">You were one of the high scorers.</p>}
      {isAdmin && r.highScorers.length > 0 && (
        <>
          <p className="quiz-muted">High scorers: the top {r.size} of {r.answered} players.</p>
          <PlayerRows rows={r.highScorers} onOpenProfile={onOpenProfile} />
        </>
      )}
    </div>
  )
}

// A guest's OWN quiz numbers, never anybody else's.
function OwnResult({ standing, insight, label }) {
  if (!standing) return null
  const move = insight?.move
  return (
    <div className="quiz-result luxury-card is-right" role="status">
      <strong className="quiz-result-title">
        {label}: {standing.points} pts · #{standing.rank}
        {move > 0 && <span className="quiz-own-move is-up"> ▲{move}</span>}
        {move < 0 && <span className="quiz-own-move is-down"> ▼{-move}</span>}
      </strong>
      {insight?.streak >= 2 && (
        <span className="quiz-own-streak">
          <IconFlame size={13} /> {insight.streak} in a row
        </span>
      )}
    </div>
  )
}

// ---------- phases ----------

function IdleView({ quiz, isAdmin, onOpenEditor, notify }) {
  const { questions, actions, busy } = quiz
  const n = questions.length

  async function handleStart() {
    const res = await actions.start()
    if (res?.error) notify(res.error)
  }

  return (
    <div className="quiz-hero luxury-card">
      <span className="brand-presents-text">PGLA PRESENTS</span>
      <h1 className="quiz-hero-title">{quiz.quizTitle}</h1>
      <p className="quiz-hero-text">
        {quiz.isKahoot
          ? isAdmin
            ? 'General knowledge, every player for themselves. Correct answers score 5 points plus up to 5 for speed. When it ends, the team with the most high scorers wins a team point.'
            : 'General knowledge, every player for themselves. Answer right and answer fast.'
          : isAdmin
            ? 'Live trivia on your phone. Correct answers score 5 points plus up to 5 for speed, added to the player and to their team.'
            : 'Live trivia on your phone. Answer right and answer fast.'}
      </p>
      {isAdmin ? (
        <div className="quiz-hero-actions">
          <QuizSetToggle value={quiz.selectedSet} onChange={quiz.setSelectedSet} disabled={busy} />
          <p className="quiz-count">{plural(n, 'question', 'questions')} ready</p>
          <button type="button" className="btn-luxury-gold" onClick={handleStart} disabled={busy || n === 0}>
            Start {quiz.quizTitle}
          </button>
          <button type="button" className="btn-luxury-outline quiz-btn-block" onClick={onOpenEditor}>
            Edit questions
          </button>
        </div>
      ) : (
        <p className="quiz-waiting" role="status">
          <i className="status-dot-pulse" aria-hidden="true" />
          Waiting for an admin to start...
        </p>
      )}
    </div>
  )
}

function GuestQuestion({ quiz, clock, notify }) {
  const { currentQuestion: q, myAnswer, actions } = quiz
  const limitMs = (q.time_limit_s || 20) * 1000
  const answered = !!myAnswer
  const timedOut = !answered && clock.expired
  const locked = answered || timedOut

  async function pick(choice) {
    if (locked) return
    const ms = clock.getElapsedMs()
    if (ms >= limitMs) return
    const res = await actions.answer(choice, ms)
    if (res?.error && !res.duplicate) notify(res.error)
  }

  return (
    <>
      <QuestionHead quiz={quiz} clock={clock} showTimer />
      <div className="quiz-options" role="group" aria-label="Answer options">
        {q.options.map((text, i) => {
          const chosen = myAnswer?.choice === i
          return (
            <button
              key={i}
              type="button"
              className={`quiz-option quiz-option-btn ${chosen ? 'is-chosen' : ''} ${locked && !chosen ? 'is-dim' : ''}`}
              aria-pressed={chosen}
              disabled={locked}
              onClick={() => pick(i)}
            >
              <OptionBody index={i} text={text} />
            </button>
          )
        })}
      </div>
      <p className={`quiz-status ${locked ? 'is-locked' : ''}`} aria-live="polite">
        {answered
          ? 'Answer locked · waiting for the reveal'
          : timedOut
            ? "Time's up · waiting for an admin"
            : 'Tap an answer. Speed counts.'}
      </p>
    </>
  )
}

function HostQuestion({ quiz, clock }) {
  const { currentQuestion: q, answeredCount, totalPlayers } = quiz
  const [showKey, setShowKey] = useState(false)
  const pct = totalPlayers > 0 ? Math.min(100, Math.round((answeredCount / totalPlayers) * 100)) : 0

  return (
    <>
      <QuestionHead quiz={quiz} clock={clock} showTimer />
      <ul className="quiz-options">
        {q.options.map((text, i) => {
          const isKey = showKey && q.correct_index === i
          return (
            <li key={i} className={`quiz-option is-readonly ${isKey ? 'is-key' : ''}`}>
              <OptionBody
                index={i}
                text={text}
                trail={
                  isKey ? (
                    <span className="quiz-option-trail">
                      <IconCheck size={20} />
                      <span className="quiz-sr">Correct answer</span>
                    </span>
                  ) : null
                }
              />
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        className="btn-luxury-outline quiz-btn-block quiz-key-toggle"
        aria-pressed={showKey}
        onClick={() => setShowKey((v) => !v)}
      >
        {showKey ? 'Hide answer key' : 'Answer key'}
      </button>
      <div className="quiz-answered luxury-card">
        <strong className="quiz-answered-count">
          {totalPlayers > 0 ? `${answeredCount} / ${totalPlayers} answered` : `${answeredCount} answered`}
        </strong>
        <div
          className="quiz-answered-bar"
          role="progressbar"
          aria-label="Answers received"
          aria-valuemin={0}
          aria-valuemax={Math.max(totalPlayers, 1)}
          aria-valuenow={Math.min(answeredCount, Math.max(totalPlayers, 1))}
        >
          <span style={{ width: `${pct}%` }} />
        </div>
        <p className="quiz-note">
          {quiz.isKahoot && !quiz.autoAdvance
            ? 'Auto-advance is paused: reveal with the button.'
            : 'Auto-reveals when time runs out or everyone has answered.'}
        </p>
      </div>
    </>
  )
}

function QuestionPhase({ quiz, isAdmin, clock, notify }) {
  if (!quiz.currentQuestion) {
    return (
      <>
        <div className="quiz-card luxury-card">
          <span className="quiz-pill">
            Question {quiz.questionNumber} of {quiz.runQuestionCount || '?'}
          </span>
          <p className="quiz-muted">This question is no longer available.</p>
        </div>
        {isAdmin && <HostControls quiz={quiz} mode="question" notify={notify} />}
      </>
    )
  }
  return (
    <>
      {isAdmin ? <HostQuestion quiz={quiz} clock={clock} /> : <GuestQuestion quiz={quiz} clock={clock} notify={notify} />}
      {isAdmin && <HostControls quiz={quiz} mode="question" notify={notify} />}
    </>
  )
}

function RevealPhase({ quiz, isAdmin, onOpenProfile, notify }) {
  // standings are for admins only: a guest sees whether they were right and their OWN points and rank
  const { currentQuestion: q, myAnswer, currentOptionCounts, teamStandings, standings, myStanding } = quiz

  let result = null
  if (!isAdmin && q) {
    if (!myAnswer) {
      result = { kind: 'none', title: 'No answer this time.' }
    } else if (myAnswer.choice === q.correct_index) {
      result = { kind: 'right', title: `Correct! +${quizPoints(myAnswer, q)} points` }
    } else {
      result = {
        kind: 'wrong',
        title: 'Not this time.',
        detail: `The answer was ${OPTION_LETTERS[q.correct_index]} · ${q.options[q.correct_index]}`,
      }
    }
  }

  return (
    <>
      <div className="quiz-head">
        <div className="quiz-head-row">
          <span className="quiz-pill">
            Question {quiz.questionNumber} of {quiz.runQuestionCount || '?'}
          </span>
          <span className="quiz-pill is-soft">Answer revealed</span>
        </div>
        {q ? <h2 className="quiz-prompt">{q.prompt}</h2> : <p className="quiz-muted">This question is no longer available.</p>}
      </div>

      {q && (
        <ul className="quiz-options">
          {q.options.map((text, i) => {
            const isCorrect = q.correct_index === i
            const mine = !isAdmin && myAnswer?.choice === i
            const wrongPick = mine && !isCorrect
            const n = currentOptionCounts[i] || 0
            const cls = isCorrect ? 'is-correct' : wrongPick ? 'is-wrong' : 'is-dim'
            return (
              <li key={i} className={`quiz-option is-readonly ${cls}`}>
                <OptionBody
                  index={i}
                  text={text}
                  trail={
                    <span className="quiz-option-trail">
                      {isCorrect && (
                        <>
                          <IconCheck size={20} />
                          <span className="quiz-sr">Correct answer</span>
                        </>
                      )}
                      {wrongPick && <span className="quiz-tag">Your pick</span>}
                      <span className="quiz-option-count">{plural(n, 'pick', 'picks')}</span>
                    </span>
                  }
                />
              </li>
            )
          })}
        </ul>
      )}

      {result && (
        <div className={`quiz-result luxury-card is-${result.kind}`} role="status">
          <strong className="quiz-result-title">{result.title}</strong>
          {result.detail && <span className="quiz-result-detail">{result.detail}</span>}
        </div>
      )}

      {!isAdmin && <OwnResult standing={myStanding} insight={quiz.myInsight} label="You" />}

      {isAdmin && (
        <>
          {!quiz.isKahoot && (
            <div className="quiz-standings luxury-card">
              <div className="section-title-row">
                <h2 className="dash-section-title">Team standings</h2>
                <span className="section-caption-tag">SO FAR</span>
              </div>
              {teamStandings.length === 0 || teamStandings.every((t) => t.points === 0) ? (
                <p className="quiz-muted">No points yet.</p>
              ) : (
                <TeamRows rows={teamStandings} />
              )}
            </div>
          )}
          <div className="quiz-standings luxury-card">
            <div className="section-title-row">
              <h2 className="dash-section-title">Top players</h2>
              <span className="section-caption-tag">SO FAR</span>
            </div>
            {standings.filter((r) => r.points > 0).length === 0 ? (
              <p className="quiz-muted">No points yet.</p>
            ) : (
              <PlayerRows rows={standings.filter((r) => r.points > 0).slice(0, 5)} onOpenProfile={onOpenProfile} />
            )}
          </div>
        </>
      )}

      {isAdmin ? (
        <HostControls quiz={quiz} mode="reveal" notify={notify} />
      ) : (
        <>
          <NextInLine quiz={quiz} />
          {(!quiz.isKahoot || !quiz.autoAdvance) && (
            <p className="quiz-status" aria-live="polite">
              Waiting for the next question...
            </p>
          )}
        </>
      )}
    </>
  )
}

function FinishedPhase({ quiz, isAdmin, onOpenProfile, onOpenEditor, notify }) {
  const { teamStandings, standings, myStanding, actions, busy, questionNumber, runQuestionCount } = quiz

  async function backToLobby() {
    const res = await actions.reset()
    if (res?.error) notify(res.error)
  }

  return (
    <>
      <div className="quiz-final-head">
        <span className="brand-presents-text">{quiz.quizTitle.toUpperCase()}</span>
        <h1 className="quiz-hero-title">{isAdmin ? 'Final results' : 'Quiz finished'}</h1>
        {runQuestionCount > 0 && (
          <p className="quiz-muted">
            {questionNumber < runQuestionCount
              ? `Ended early · ${plural(questionNumber, 'question', 'questions')} counted`
              : `${plural(questionNumber, 'question', 'questions')} played`}
          </p>
        )}
      </div>

      {/* top 3 of this run: everyone sees names and photos, only admins see the points */}
      <Podium
        entries={playerPodiumEntries(standings)}
        showValues={isAdmin}
        onSelect={isAdmin ? onOpenProfile : undefined}
        className="quiz-podium"
      />

      {!isAdmin ? (
        <>
          <OwnResult standing={myStanding} insight={quiz.myInsight} label="Your result" />
          {quiz.isKahoot && <KahootFinale quiz={quiz} isAdmin={false} />}
          <div className="quiz-card luxury-card">
            <p className="quiz-muted">Thanks for playing! The admins will take it from here.</p>
          </div>
        </>
      ) : teamStandings.length === 0 && standings.length === 0 ? (
        <div className="quiz-card luxury-card">
          <p className="quiz-muted">Nobody answered, so no points were scored.</p>
        </div>
      ) : (
        <>
          {quiz.isKahoot ? (
            <KahootFinale quiz={quiz} isAdmin onOpenProfile={onOpenProfile} />
          ) : (
            <div className="quiz-standings luxury-card">
              <div className="section-title-row">
                <h2 className="dash-section-title">Team standings</h2>
                <span className="section-caption-tag">THIS QUIZ</span>
              </div>
              <TeamRows rows={teamStandings} />
            </div>
          )}

          {standings.length > 3 && (
            <div className="quiz-standings luxury-card">
              <div className="section-title-row">
                <h2 className="dash-section-title">Other players</h2>
                <span className="section-caption-tag">THIS QUIZ</span>
              </div>
              <PlayerRows rows={standings.slice(3)} onOpenProfile={onOpenProfile} />
            </div>
          )}
        </>
      )}

      {isAdmin && (
        <p className="quiz-note quiz-center">
          {quiz.isKahoot
            ? 'Points were added to each player. The winning team got the team point.'
            : 'Quiz points were added to each player and their team.'}
        </p>
      )}

      {isAdmin && (
        <div className="quiz-host-controls">
          <button type="button" className="btn-luxury-gold" onClick={backToLobby} disabled={busy}>
            Back to lobby
          </button>
          <button type="button" className="btn-luxury-outline quiz-btn-block" onClick={onOpenEditor}>
            Edit questions
          </button>
        </div>
      )}
    </>
  )
}

// ---------- page ----------

export default function Quiz({ quiz, isAdmin, onBack, onOpenEditor, onOpenProfile, embedded = false }) {
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)
  const scrollRef = useRef(null)
  const { loaded, available, status, state, currentQuestion, questionNumber } = quiz

  // One clock for the on-screen question (same sessionStorage key as the host auto-reveal clock).
  const clock = useQuestionClock(
    quiz.runId,
    state?.current_question_id || null,
    currentQuestion?.time_limit_s,
    status === 'question',
  )

  useEffect(() => () => clearTimeout(toastTimer.current), [])

  // new phase or new question: start at the top
  useEffect(() => {
    scrollRef.current?.scrollTo?.(0, 0)
  }, [status, questionNumber])

  function notify(text) {
    clearTimeout(toastTimer.current)
    setToast(text)
    toastTimer.current = setTimeout(() => setToast(null), 6000)
  }

  let body
  if (!loaded) {
    body = (
      <p className="quiz-muted quiz-center" role="status">
        Loading {quiz.quizTitle}...
      </p>
    )
  } else if (!available) {
    body = (
      <div className="quiz-card luxury-card">
        <p className="quiz-muted">
          {isAdmin
            ? 'The quiz tables are missing. Run PART 4 of supabase/schema.sql in Supabase, then reload.'
            : `${quiz.quizTitle} isn't ready yet. Check back soon.`}
        </p>
      </div>
    )
  } else if (status === 'question') {
    body = <QuestionPhase quiz={quiz} isAdmin={isAdmin} clock={clock} notify={notify} />
  } else if (status === 'reveal') {
    body = <RevealPhase quiz={quiz} isAdmin={isAdmin} onOpenProfile={onOpenProfile} notify={notify} />
  } else if (status === 'finished') {
    body = (
      <FinishedPhase
        quiz={quiz}
        isAdmin={isAdmin}
        onOpenProfile={onOpenProfile}
        onOpenEditor={onOpenEditor}
        notify={notify}
      />
    )
  } else {
    body = <IdleView quiz={quiz} isAdmin={isAdmin} onOpenEditor={onOpenEditor} notify={notify} />
  }

  return (
    <div className="profile-view quiz-view">
      <header className="overlay-head">
        {embedded ? (
          <div style={{ width: 44, flex: 'none' }} />
        ) : (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
            <IconBack size={22} />
          </button>
        )}
        <span className="overlay-title">{quiz.quizTitle}</span>
        <div className="quiz-head-slot">{isAdmin && <span className="quiz-host-tag">ADMIN</span>}</div>
      </header>

      <div className="overlay-scroll" ref={scrollRef}>
        <div className="quiz-body">
          {toast && (
            <div className="team-toast-banner quiz-toast is-error" role="alert">
              {toast}
            </div>
          )}
          <div className="quiz-phase" key={`${status}-${questionNumber}`}>
            {body}
          </div>
        </div>
      </div>
    </div>
  )
}
