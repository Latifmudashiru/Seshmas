import { useEffect, useRef, useState } from 'react'
import { useQuestionClock } from '../useQuestionClock'
import { OPTION_LETTERS, quizPoints } from '../quizLogic'
import Avatar from './Avatar'
import { IconBack, IconCheck } from './Icons'

const PLACES = ['gold', 'silver', 'bronze']
const ROMAN_NUMERALS = ['I', 'II', 'III']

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

  return (
    <div className="quiz-host-controls">
      {mode === 'question' ? (
        <button type="button" className="btn-luxury-gold" onClick={() => run(actions.reveal)} disabled={busy}>
          Reveal answer
        </button>
      ) : (
        <button type="button" className="btn-luxury-gold" onClick={() => run(actions.next)} disabled={busy}>
          {isLast ? 'Show final results' : 'Next question'}
        </button>
      )}
      <button type="button" className="link danger quiz-end-link" onClick={handleEnd} disabled={busy}>
        End quiz
      </button>
    </div>
  )
}

function MiniRows({ rows, playerId, onOpenProfile }) {
  return rows.map((s) => (
    <div className="rank-row" key={s.player_id}>
      <span className="rank-num">{s.rank}</span>
      <button type="button" className="rank-who" onClick={() => onOpenProfile?.(s.player_id)}>
        <Avatar player={s.player || { id: s.player_id, name: s.name }} size={36} />
        <strong>
          {s.name}
          {s.player_id === playerId ? ' (you)' : ''}
        </strong>
      </button>
      <span className="score">{s.points}</span>
    </div>
  ))
}

// ---------- phases ----------

function IdleView({ quiz, isHost, onOpenEditor, notify }) {
  const { questions, actions, busy } = quiz
  const n = questions.length

  async function handleStart() {
    const res = await actions.start()
    if (res?.error) notify(res.error)
  }

  return (
    <div className="quiz-hero luxury-card">
      <span className="brand-presents-text">PGLA PRESENTS</span>
      <h1 className="quiz-hero-title">Sesh Quiz</h1>
      <p className="quiz-hero-text">
        Live trivia on your phone. Correct answers score 5 points plus up to 5 for speed, straight onto the main
        leaderboard.
      </p>
      {isHost ? (
        <div className="quiz-hero-actions">
          <p className="quiz-count">{plural(n, 'question', 'questions')} ready</p>
          <button type="button" className="btn-luxury-gold" onClick={handleStart} disabled={busy || n === 0}>
            Start Sesh Quiz
          </button>
          <button type="button" className="btn-luxury-outline quiz-btn-block" onClick={onOpenEditor}>
            Edit questions
          </button>
        </div>
      ) : (
        <p className="quiz-waiting" role="status">
          <i className="status-dot-pulse" aria-hidden="true" />
          Waiting for the host to start...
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
            ? "Time's up · waiting for the host"
            : 'Tap an answer. Faster answers earn more points.'}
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
        <p className="quiz-note">Auto-reveals when time runs out or everyone has answered.</p>
      </div>
    </>
  )
}

function QuestionPhase({ quiz, isHost, clock, notify }) {
  if (!quiz.currentQuestion) {
    return (
      <>
        <div className="quiz-card luxury-card">
          <span className="quiz-pill">
            Question {quiz.questionNumber} of {quiz.runQuestionCount || '?'}
          </span>
          <p className="quiz-muted">This question is no longer available.</p>
        </div>
        {isHost && <HostControls quiz={quiz} mode="question" notify={notify} />}
      </>
    )
  }
  return (
    <>
      {isHost ? <HostQuestion quiz={quiz} clock={clock} /> : <GuestQuestion quiz={quiz} clock={clock} notify={notify} />}
      {isHost && <HostControls quiz={quiz} mode="question" notify={notify} />}
    </>
  )
}

function RevealPhase({ quiz, isHost, playerId, onOpenProfile, notify }) {
  const { currentQuestion: q, myAnswer, currentOptionCounts, standings, myStanding } = quiz
  const scored = standings.filter((s) => s.points > 0)
  const top = scored.slice(0, 5)
  const outside = !isHost && myStanding && !top.some((s) => s.player_id === myStanding.player_id)

  let result = null
  if (!isHost && q) {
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
            const mine = !isHost && myAnswer?.choice === i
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

      <div className="quiz-standings luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Quiz standings</h2>
          <span className="section-caption-tag">SO FAR</span>
        </div>
        {top.length === 0 ? (
          <p className="quiz-muted">No points yet.</p>
        ) : (
          <MiniRows rows={top} playerId={playerId} onOpenProfile={onOpenProfile} />
        )}
        {outside && (
          <p className="quiz-you">
            You: #{myStanding.rank} · {myStanding.points} pts
          </p>
        )}
      </div>

      {isHost ? (
        <HostControls quiz={quiz} mode="reveal" notify={notify} />
      ) : (
        <p className="quiz-status" aria-live="polite">
          Waiting for the next question...
        </p>
      )}
    </>
  )
}

function FinishedPhase({ quiz, isHost, playerId, onOpenProfile, onOpenEditor, notify }) {
  const { standings, myStanding, actions, busy, questionNumber, runQuestionCount } = quiz
  const scored = standings.filter((s) => s.points > 0)
  const podium = scored.slice(0, 3)
  const rest = scored.slice(3)

  async function backToLobby() {
    const res = await actions.reset()
    if (res?.error) notify(res.error)
  }

  return (
    <>
      <div className="quiz-final-head">
        <span className="brand-presents-text">SESH QUIZ</span>
        <h1 className="quiz-hero-title">Final results</h1>
        {runQuestionCount > 0 && (
          <p className="quiz-muted">
            {questionNumber < runQuestionCount
              ? `Ended early · ${plural(questionNumber, 'question', 'questions')} counted`
              : `${plural(questionNumber, 'question', 'questions')} played`}
          </p>
        )}
      </div>

      {scored.length === 0 ? (
        <div className="quiz-card luxury-card">
          <p className="quiz-muted">No one scored this time.</p>
        </div>
      ) : (
        <>
          <div className="podium quiz-podium">
            {podium.map((s, i) => (
              <div className={`pod pod-${i + 1} ${PLACES[i]}`} key={s.player_id}>
                <button type="button" className="pod-who" onClick={() => onOpenProfile?.(s.player_id)}>
                  <Avatar player={s.player || { id: s.player_id, name: s.name }} size={i === 0 ? 64 : 52} />
                  <strong className="pod-name">{s.name}</strong>
                </button>
                <div className="pod-block">
                  <span className="pod-place">{ROMAN_NUMERALS[s.rank - 1] || s.rank}</span>
                  <span className="score">{s.points}</span>
                  <span className="pod-pts">PTS</span>
                </div>
              </div>
            ))}
          </div>

          {rest.length > 0 && (
            <div className="list quiz-rest">
              <MiniRows rows={rest} playerId={playerId} onOpenProfile={onOpenProfile} />
            </div>
          )}
        </>
      )}

      {myStanding && (
        <div className="quiz-result luxury-card is-right" role="status">
          <strong className="quiz-result-title">
            Your result: #{myStanding.rank} · {myStanding.points} pts
          </strong>
        </div>
      )}

      <p className="quiz-note quiz-center">Quiz points have been added to the main leaderboard.</p>

      {isHost && (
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

export default function Quiz({ quiz, isHost, playerId, onBack, onOpenEditor, onOpenProfile }) {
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
        Loading Sesh Quiz...
      </p>
    )
  } else if (!available) {
    body = (
      <div className="quiz-card luxury-card">
        <p className="quiz-muted">
          {isHost
            ? 'The quiz tables are missing. Run PART 4 of supabase/schema.sql in Supabase, then reload.'
            : "Sesh Quiz isn't ready yet. Check back soon."}
        </p>
      </div>
    )
  } else if (status === 'question') {
    body = <QuestionPhase quiz={quiz} isHost={isHost} clock={clock} notify={notify} />
  } else if (status === 'reveal') {
    body = (
      <RevealPhase quiz={quiz} isHost={isHost} playerId={playerId} onOpenProfile={onOpenProfile} notify={notify} />
    )
  } else if (status === 'finished') {
    body = (
      <FinishedPhase
        quiz={quiz}
        isHost={isHost}
        playerId={playerId}
        onOpenProfile={onOpenProfile}
        onOpenEditor={onOpenEditor}
        notify={notify}
      />
    )
  } else {
    body = <IdleView quiz={quiz} isHost={isHost} onOpenEditor={onOpenEditor} notify={notify} />
  }

  return (
    <div className="profile-view quiz-view">
      <header className="overlay-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <IconBack size={22} />
        </button>
        <span className="overlay-title">Sesh Quiz</span>
        <div className="quiz-head-slot">{isHost && <span className="quiz-host-tag">HOST</span>}</div>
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
