import { useEffect, useRef, useState } from 'react'
import { IconBack } from './Icons'
import AdminGames from './admin/AdminGames'
import AdminScores from './admin/AdminScores'
import AdminTeams from './admin/AdminTeams'
import AdminGuests from './admin/AdminGuests'
import AdminQuiz from './admin/AdminQuiz'
import AdminTv from './admin/AdminTv'
import AdminQuests from './admin/AdminQuests'
import AdminGallery from './admin/AdminGallery'
import AdminAwards from './admin/AdminAwards'

const SECTIONS = [
  { id: 'games', label: 'Games' },
  { id: 'scores', label: 'Scores' },
  { id: 'teams', label: 'Teams' },
  { id: 'guests', label: 'Guests' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'quests', label: 'Quests' },
  { id: 'gallery', label: 'Photos' },
  { id: 'awards', label: 'Awards' },
  { id: 'tv', label: 'TV' },
]

// The admin side: run games, see scores, manage teams and guests, run the quiz.
// Only rendered for players whose players.is_admin is true.
export default function AdminPanel({
  isAdmin,
  game,
  quiz,
  teamsState,
  players,
  playerId,
  onBack,
  onOpenQuiz,
  onOpenQuizEditor,
  onOpenProfile,
}) {
  const [section, setSection] = useState('games')
  const [toast, setToast] = useState(null) // { text, error }
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  function notify(text, error = false) {
    clearTimeout(timer.current)
    setToast({ text, error })
    timer.current = setTimeout(() => setToast(null), error ? 6000 : 3500)
  }

  const header = (
    <header className="overlay-head">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
        <IconBack size={22} />
      </button>
      <span className="overlay-title">Admin</span>
      <div style={{ width: 44, flex: 'none' }} />
    </header>
  )

  if (!isAdmin) {
    return (
      <div className="profile-view host-view">
        {header}
        <div className="overlay-scroll">
          <div className="host-body">
            <div className="host-card luxury-card">
              <p className="host-note">This account is not an admin.</p>
              <button type="button" className="btn-luxury-outline host-btn-block" onClick={onBack}>
                Back
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="profile-view host-view">
      {header}

      <div className="overlay-scroll">
        <div className="host-body">
          <div className="admin-tabs" role="tablist" aria-label="Admin sections">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={section === s.id}
                className={`admin-tab ${section === s.id ? 'active' : ''}`}
                onClick={() => setSection(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>

          {toast && (
            <div
              className={`team-toast-banner host-toast ${toast.error ? 'is-error' : ''}`}
              role={toast.error ? 'alert' : 'status'}
            >
              {toast.text}
            </div>
          )}

          {section === 'games' && (
            <AdminGames
              game={game}
              quiz={quiz}
              teamsState={teamsState}
              players={players}
              notify={notify}
              onOpenQuiz={onOpenQuiz}
            />
          )}
          {section === 'scores' && (
            <AdminScores teamsState={teamsState} players={players} notify={notify} />
          )}
          {section === 'teams' && (
            <AdminTeams teamsState={teamsState} players={players} notify={notify} onOpenProfile={onOpenProfile} />
          )}
          {section === 'guests' && (
            <AdminGuests players={players} teamsState={teamsState} playerId={playerId} notify={notify} onOpenProfile={onOpenProfile} />
          )}
          {section === 'quests' && <AdminQuests players={players} notify={notify} />}
          {section === 'gallery' && <AdminGallery notify={notify} />}
          {section === 'awards' && <AdminAwards game={game} players={players} playerId={playerId} notify={notify} />}
          {section === 'tv' && <AdminTv game={game} notify={notify} />}
          {section === 'quiz' && (
            <AdminQuiz quiz={quiz} onOpenQuiz={onOpenQuiz} onOpenQuizEditor={onOpenQuizEditor} />
          )}
        </div>
      </div>
    </div>
  )
}
