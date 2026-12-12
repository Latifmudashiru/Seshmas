import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import GuestPicker from './GuestPicker'
import { IconCheck } from './Icons'
import { AWARD_QUESTIONS, answeredCount, isAnswered } from '../awardsData'

// The phone voting sheet for the awards show: one question at a time, every answer is saved the
// moment it is picked and can be changed any time while the show is open.
//   awards    the object from useAwards({ playerId })
//   players   everyone who joined
//   playerId  this guest (can not vote for themselves)
//   onClose   called when the guest leaves the sheet

const SHEET_MOTION = {
  initial: { y: '100%' },
  animate: { y: 0 },
  exit: { y: '100%' },
  transition: { type: 'tween', duration: 0.28, ease: [0.16, 1, 0.3, 1] },
}

const SAVED_MS = 1800
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

export default function AwardsVote({ awards, players, playerId, onClose }) {
  const { myVotes, isOpen, lastError, actions } = awards
  const [index, setIndex] = useState(() => {
    const first = AWARD_QUESTIONS.findIndex((q) => !isAnswered(q, (myVotes || {})[q.key]))
    return first < 0 ? 0 : first
  })
  const [saved, setSaved] = useState(false)
  const timer = useRef(null)
  const sheetRef = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  // the page behind the sheet must not scroll, and the sheet takes focus for screen readers
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sheetRef.current?.focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  const question = AWARD_QUESTIONS[index]
  const mine = (myVotes || {})[question.key]
  const total = AWARD_QUESTIONS.length
  const done = answeredCount(myVotes)
  const isLast = index === total - 1

  const save = useCallback(
    async (input) => {
      clearTimeout(timer.current)
      setSaved(false)
      const res = await actions.vote({ question: question.key, ...input })
      if (res && !res.error) {
        setSaved(true)
        timer.current = setTimeout(() => setSaved(false), SAVED_MS)
      }
    },
    [actions, question.key],
  )

  const go = (i) => {
    clearTimeout(timer.current)
    setSaved(false)
    actions.clearError?.()
    setIndex(Math.max(0, Math.min(total - 1, i)))
  }

  // ---------- voting closed while the sheet was open ----------
  if (!isOpen) {
    return (
      <motion.div
        {...SHEET_MOTION}
        ref={sheetRef}
        tabIndex={-1}
        className="awards-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="SeshMas Awards voting"
      >
        <div className="awards-closed">
          <span className="awards-kicker">THE SESHMAS AWARDS</span>
          <h2 className="awards-closed-title">Voting is closed. Thank you!</h2>
          <p className="awards-closed-sub">Watch the TV for the results.</p>
          <button type="button" className="btn-luxury-gold awards-closed-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </motion.div>
    )
  }

  const picked = mine?.target_id ? (players || []).find((p) => p.id === mine.target_id) : null

  let body = null
  if (question.type === 'guest') {
    body = (
      <>
        <p className="awards-current" aria-live="polite">
          {mine?.target_id ? (
            <>
              Your vote: <strong>{picked ? picked.name : 'a guest who has left'}</strong>
            </>
          ) : (
            'Tap a guest to vote'
          )}
        </p>
        <GuestPicker
          key={question.key}
          players={players}
          value={mine?.target_id || null}
          excludeIds={[playerId]}
          onChange={(id) => {
            if (id !== mine?.target_id) save({ targetId: id })
          }}
        />
      </>
    )
  } else if (question.type === 'rating') {
    body = (
      <>
        <p className="awards-current" aria-live="polite">
          {mine?.value ? (
            <>
              Your rating: <strong>{mine.value} / 10</strong>
            </>
          ) : (
            'Tap a number'
          )}
        </p>
        <div className="awards-rating" role="group" aria-label="Rating from 1 to 10">
          {RATINGS.map((n) => (
            <button
              key={n}
              type="button"
              className={`awards-rating-btn ${mine?.value === n ? 'is-picked' : ''}`}
              aria-pressed={mine?.value === n}
              onClick={() => {
                if (mine?.value !== n) save({ value: n })
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="awards-rating-legend" aria-hidden="true">
          <span>1 = not great</span>
          <span>10 = the best</span>
        </div>
      </>
    )
  } else {
    const said = !!mine
    body = (
      <div className="awards-yes-wrap">
        <button
          type="button"
          className={`awards-yes ${said ? 'is-said' : ''}`}
          aria-pressed={said}
          onClick={() => {
            if (!said) save({})
          }}
        >
          {said ? (
            <>
              <IconCheck size={34} />
              <span>You said YES</span>
            </>
          ) : (
            <span>YES</span>
          )}
        </button>
        <p className="awards-yes-note">{said ? 'Thank you! See you next year.' : 'Tap if you would come again.'}</p>
      </div>
    )
  }

  return (
    <motion.div
      {...SHEET_MOTION}
      ref={sheetRef}
      tabIndex={-1}
      className="awards-sheet"
      role="dialog"
      aria-modal="true"
      aria-label="SeshMas Awards voting"
    >
      <header className="awards-head">
        <div className="awards-head-text">
          <span className="awards-kicker">THE SESHMAS AWARDS</span>
          <span className="awards-progress" aria-live="polite">
            {done} of {total} answered
          </span>
        </div>
        <button type="button" className="awards-close" onClick={onClose} aria-label="Close voting">
          <span aria-hidden="true">&times;</span>
        </button>
      </header>

      <div className="awards-dots" role="group" aria-label="Jump to a question">
        {AWARD_QUESTIONS.map((q, i) => {
          const answered = isAnswered(q, (myVotes || {})[q.key])
          return (
            <button
              key={q.key}
              type="button"
              className={`awards-dot ${answered ? 'is-answered' : ''} ${i === index ? 'is-current' : ''}`}
              aria-label={`Question ${i + 1}, ${q.short}, ${answered ? 'answered' : 'not answered yet'}`}
              aria-current={i === index ? 'step' : undefined}
              onClick={() => go(i)}
            >
              <span className="awards-dot-mark" aria-hidden="true" />
            </button>
          )
        })}
      </div>

      <div className={`awards-body is-${question.type}`}>
        <span className="awards-qcount">
          Question {index + 1} of {total}
        </span>
        <h2 className="awards-question">{question.text}</h2>
        {body}
      </div>

      <footer className="awards-foot">
        <p className="awards-status" role="status" aria-live="polite">
          {lastError ? (
            <span className="awards-error" role="alert">
              Could not save: {lastError}
            </span>
          ) : saved ? (
            <span className="awards-saved">
              <IconCheck size={16} /> Saved
            </span>
          ) : null}
        </p>
        <div className="awards-nav">
          <button type="button" className="btn-luxury-outline awards-nav-btn" onClick={() => go(index - 1)} disabled={index === 0}>
            Back
          </button>
          {isLast ? (
            <button type="button" className="btn-luxury-gold awards-nav-btn" onClick={onClose}>
              Done
            </button>
          ) : (
            <button type="button" className="btn-luxury-gold awards-nav-btn" onClick={() => go(index + 1)}>
              Next
            </button>
          )}
        </div>
      </footer>
    </motion.div>
  )
}
