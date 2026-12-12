import { useEffect, useRef, useState } from 'react'
import { useAwards } from '../../useAwards'
import { AWARD_SLIDES, nextSlide, prevSlide } from '../../awardsData'

const CONFIRM_MS = 4000

const STATUS_TEXT = {
  idle: 'Not started yet. Guests cannot vote.',
  open: 'Open. Guests are voting on their phones.',
  ended: 'Ended. Voting is closed.',
}

// Admin controls for the awards show: start and end it, tap the TV through the slides, wipe the
// votes. Uses its own useAwards() so it works wherever it is mounted.
export default function AdminAwards({ game, players, playerId, notify }) {
  const awards = useAwards({ playerId })
  const { available, loaded, status, isOpen, slide, step, busy, actions } = awards
  const [confirm, setConfirm] = useState(null) // 'end' | 'reset' | null: the button waiting for a second tap
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const gameRunning = !!game?.status && game.status !== 'idle'
  const guests = (players || []).length

  function arm(which) {
    clearTimeout(timer.current)
    setConfirm(which)
    timer.current = setTimeout(() => setConfirm(null), CONFIRM_MS)
  }

  function disarm() {
    clearTimeout(timer.current)
    setConfirm(null)
  }

  // shows the outcome of an action; a tap ignored because another action is running says nothing
  function report(res, okText) {
    if (!res || res.skipped) return
    if (res.error) notify(res.error, true)
    else if (res.applied === false) notify('Someone else changed the awards at the same moment. Check the screen and try again.', true)
    else notify(okText)
  }

  async function start() {
    disarm()
    if (gameRunning) return notify('The awards cannot start while a game is running.', true)
    report(await actions.start(), 'The awards are open')
  }

  async function end() {
    if (confirm !== 'end') return arm('end')
    disarm()
    report(await actions.end(), 'The awards have ended')
  }

  async function reset() {
    if (confirm !== 'reset') return arm('reset')
    disarm()
    const res = await actions.resetVotes()
    if (res?.skipped) return
    if (res?.error) notify(res.error, true)
    else notify('All votes deleted')
  }

  async function move(dir) {
    disarm()
    const res = dir > 0 ? await actions.next() : await actions.prev()
    if (res?.noop) return
    report(res, dir > 0 ? 'Next' : 'Back')
  }

  async function jump(i, st) {
    disarm()
    report(await actions.goTo(i, st), `Showing slide ${i + 1}`)
  }

  if (!loaded) {
    return (
      <div className="host-card luxury-card admin-awards">
        <div className="section-title-row">
          <h2 className="dash-section-title">Awards show</h2>
        </div>
        <p className="host-note">Loading...</p>
      </div>
    )
  }

  if (!available) {
    return (
      <div className="host-card luxury-card admin-awards">
        <div className="section-title-row">
          <h2 className="dash-section-title">Awards show</h2>
        </div>
        <p className="host-note">
          The awards need the PART 14 SQL (supabase/part14_quests.sql) to be run in the Supabase SQL editor first. Once it
          has been run, this section comes alive by itself within a few seconds.
        </p>
      </div>
    )
  }

  const current = AWARD_SLIDES[slide]
  const canBack = isOpen && !!prevSlide({ slide, step })
  const canNext = isOpen && !!nextSlide({ slide, step })

  return (
    <div className="host-card luxury-card admin-awards">
      <div className="section-title-row">
        <h2 className="dash-section-title">Awards show</h2>
      </div>
      <p className="host-note admin-awards-status" role="status">
        {STATUS_TEXT[status] || STATUS_TEXT.idle}
        {guests > 0 ? ` ${guests} ${guests === 1 ? 'guest' : 'guests'} can vote.` : ''}
      </p>

      {!isOpen && (
        <>
          <button type="button" className="btn-luxury-gold host-btn-block" onClick={start} disabled={busy || gameRunning}>
            {status === 'ended' ? 'Start awards again' : 'Start awards'}
          </button>
          {gameRunning && (
            <p className="host-note admin-awards-hint">A game is running. Finish the round first: the awards must not run during a game.</p>
          )}
          <p className="host-note admin-awards-hint">
            Guests answer 8 questions on their phones at their own pace and can change any answer while it is open. The
            TV shows the results live.
          </p>
        </>
      )}

      {isOpen && (
        <>
          <div className="admin-awards-now" aria-live="polite">
            <span className="admin-awards-now-label">ON THE TV NOW</span>
            <strong>
              Slide {slide + 1} of {AWARD_SLIDES.length}: {current.title}
              {current.hasPodium ? ` (${step})` : ''}
            </strong>
          </div>

          <div className="admin-awards-nav">
            <button type="button" className="btn-luxury-outline admin-awards-nav-btn" onClick={() => move(-1)} disabled={busy || !canBack}>
              Back
            </button>
            <button type="button" className="btn-luxury-gold admin-awards-nav-btn" onClick={() => move(1)} disabled={busy || !canNext}>
              Next
            </button>
          </div>

          <h3 className="host-subhead">Jump to a slide</h3>
          <ol className="admin-awards-slides">
            {AWARD_SLIDES.map((s, i) => {
              const here = i === slide
              return (
                <li key={s.key} className={`admin-awards-slide ${here ? 'is-current' : ''}`}>
                  <span className="admin-awards-slide-num">{i + 1}</span>
                  <span className="admin-awards-slide-title">{s.short}</span>
                  <span className="admin-awards-slide-steps">
                    <button
                      type="button"
                      className={`admin-awards-step ${here && step === 'bars' ? 'is-on' : ''}`}
                      aria-pressed={here && step === 'bars'}
                      onClick={() => jump(i, 'bars')}
                      disabled={busy}
                    >
                      {s.hasPodium ? 'Bars' : 'Show'}
                    </button>
                    {s.hasPodium && (
                      <button
                        type="button"
                        className={`admin-awards-step ${here && step === 'podium' ? 'is-on' : ''}`}
                        aria-pressed={here && step === 'podium'}
                        onClick={() => jump(i, 'podium')}
                        disabled={busy}
                      >
                        Podium
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>

          <button
            type="button"
            className={`btn-luxury-outline host-btn-block admin-awards-danger ${confirm === 'end' ? 'is-armed' : ''}`}
            onClick={end}
            disabled={busy}
          >
            {confirm === 'end' ? 'Tap again to end the awards' : 'End awards'}
          </button>
        </>
      )}

      <button
        type="button"
        className={`btn-luxury-outline host-btn-block admin-awards-danger ${confirm === 'reset' ? 'is-armed' : ''}`}
        onClick={reset}
        disabled={busy}
      >
        {confirm === 'reset' ? 'Tap again to delete every vote' : 'Reset all votes'}
      </button>
    </div>
  )
}
