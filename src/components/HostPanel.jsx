import { useEffect, useRef, useState } from 'react'
import { useHost } from '../useHost'
import { orderTeams } from '../teamShuffle'
import Avatar from './Avatar'
import { IconBack } from './Icons'

function quizStatusLine(q) {
  if (!q) return "Live trivia on every guest's phone."
  if (!q.available) return 'Not set up yet (run PART 4 of supabase/schema.sql)'
  const of = q.runQuestionCount || q.questionCount
  switch (q.status) {
    case 'question':
      return `Live · Question ${q.questionNumber} of ${of}`
    case 'reveal':
      return `Showing answer · Question ${q.questionNumber} of ${of}`
    case 'finished':
      return 'Finished'
    default:
      return `Ready · ${q.questionCount} questions`
  }
}

export default function HostPanel({
  teamsState,
  quizSummary,
  onBack,
  onOpenQuiz,
  onOpenQuizEditor,
  onOpenProfile,
}) {
  const { isHost, exit } = useHost()
  const [busy, setBusy] = useState(null) // 'shuffle' | 'assign' | null
  const [toast, setToast] = useState(null) // { text, error }
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  function showToast(text, error = false) {
    clearTimeout(timer.current)
    setToast({ text, error })
    timer.current = setTimeout(() => setToast(null), error ? 6000 : 4000)
  }

  const header = (
    <header className="overlay-head">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
        <IconBack size={22} />
      </button>
      <span className="overlay-title">Host Controls</span>
      <div style={{ width: 44, flex: 'none' }} />
    </header>
  )

  if (!isHost) {
    return (
      <div className="profile-view host-view">
        {header}
        <div className="overlay-scroll">
          <div className="host-body">
            <div className="host-card luxury-card">
              <p className="host-note">Host mode is off on this device.</p>
              <button type="button" className="btn-luxury-outline host-btn-block" onClick={onBack}>
                Back
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const {
    teams = [],
    unassigned = [],
    playerCount = 0,
    teamsReady = false,
    shuffleTeams,
    assignUnassigned,
  } = teamsState || {}
  const ordered = orderTeams(teams)
  const k = unassigned.length

  async function handleShuffle() {
    const ok = window.confirm(
      `Shuffle all ${playerCount} guests into ${teams.length} teams? Current teams and drinkers will be replaced.`,
    )
    if (!ok) return
    setBusy('shuffle')
    const res = await shuffleTeams()
    setBusy(null)
    if (res?.error) {
      showToast(res.error, true)
    } else {
      const counts = (res?.sizes || []).map((s) => s.count).join(' / ')
      showToast(`Teams shuffled · ${counts}`)
    }
  }

  async function handleAssign() {
    setBusy('assign')
    const res = await assignUnassigned()
    setBusy(null)
    if (res?.error) {
      showToast(res.error, true)
    } else {
      const n = res?.assigned ?? 0
      showToast(n === 0 ? 'Everyone is already on a team' : `Added ${n} ${n === 1 ? 'player' : 'players'} to the smallest teams`)
    }
  }

  function handleExit() {
    if (window.confirm('Exit host mode on this device?')) {
      exit()
      onBack()
    }
  }

  return (
    <div className="profile-view host-view">
      {header}

      <div className="overlay-scroll">
        <div className="host-body">
          {/* Intro */}
          <div className="host-card luxury-card">
            <span className="brand-presents-text">HOST MODE</span>
            <p className="host-intro">
              Shuffle teams, add late arrivals and run the Sesh Quiz. Only devices with the host code see this.
            </p>
          </div>

          {toast && (
            <div
              className={`team-toast-banner host-toast ${toast.error ? 'is-error' : ''}`}
              role={toast.error ? 'alert' : 'status'}
            >
              {toast.text}
            </div>
          )}

          {/* Teams */}
          <div className="host-card luxury-card">
            <div className="section-title-row">
              <h2 className="dash-section-title">Teams</h2>
              <span className="section-caption-tag">{playerCount} guests</span>
            </div>

            {!teamsReady ? (
              <p className="host-note">No teams in the database yet. Run PART 3 of supabase/schema.sql.</p>
            ) : (
              <>
                <ul className="host-team-list">
                  {ordered.map((t) => (
                    <li key={t.id} className="host-team-row">
                      <span className="team-color-dot" style={{ backgroundColor: t.color }} />
                      <div className="host-team-text">
                        <strong className="host-team-name" style={{ color: t.color }}>
                          {t.name}
                        </strong>
                        <span className="host-team-drinker">Drinker: {t.drinker?.name || 'none'}</span>
                      </div>
                      <span className="host-team-count">
                        {t.memberCount} {t.memberCount === 1 ? 'member' : 'members'}
                      </span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className="btn-luxury-gold"
                  onClick={handleShuffle}
                  disabled={busy !== null || playerCount === 0}
                >
                  {busy === 'shuffle' ? 'Shuffling...' : 'Shuffle teams'}
                </button>

                <div className="host-subhead">Unassigned ({k})</div>
                {k > 0 ? (
                  <>
                    <ul className="host-person-list">
                      {unassigned.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            className="host-person-row"
                            onClick={() => onOpenProfile?.(p.id)}
                          >
                            <Avatar player={p} size={34} />
                            <span className="host-person-name">{p.name}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="btn-luxury-outline host-btn-block"
                      onClick={handleAssign}
                      disabled={busy !== null}
                    >
                      {busy === 'assign' ? 'Adding...' : `Add unassigned players (${k})`}
                    </button>
                  </>
                ) : (
                  <p className="host-note">Everyone is on a team.</p>
                )}
              </>
            )}
          </div>

          {/* Sesh Quiz */}
          <div className="host-card luxury-card">
            <div className="section-title-row">
              <h2 className="dash-section-title">Sesh Quiz</h2>
            </div>
            <p className="host-quiz-status">{quizStatusLine(quizSummary)}</p>
            <button type="button" className="btn-luxury-gold" onClick={onOpenQuiz}>
              Open quiz controls
            </button>
            <button type="button" className="btn-luxury-outline host-btn-block" onClick={onOpenQuizEditor}>
              Edit questions
            </button>
          </div>

          {/* Footer */}
          <div className="host-footer">
            <button type="button" className="link danger" onClick={handleExit}>
              Exit host mode
            </button>
            <p className="host-fineprint">Host mode is stored on this device only.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
