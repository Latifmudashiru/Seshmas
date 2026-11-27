import { useEffect, useRef, useState } from 'react'
import { useInbox } from '../useInbox'
import { useStandings } from '../useStandings'
import { useTeams } from '../useTeams'
import { useHost } from '../useHost'
import { useQuiz, useQuizAutoReveal } from '../useQuiz'
import Dashboard from './Dashboard'
import Guests from './Guests'
import Leaderboard from './Leaderboard'
import MyQR from './MyQR'
import Profile from './Profile'
import HostPanel from './HostPanel'
import Quiz from './Quiz'
import QuizEditor from './QuizEditor'
import QuizLiveBanner from './QuizLiveBanner'
import LiveDot from './LiveDot'
import { IconHome, IconTrophy, IconGuests, IconQR } from './Icons'

// 4 clean, perfectly spaced tabs for all mobile screens
const TABS = [
  { id: 'home', label: 'Party', Icon: IconHome },
  { id: 'guests', label: 'Guests', Icon: IconGuests },
  { id: 'board', label: 'Games', Icon: IconTrophy },
  { id: 'qr', label: 'My QR', Icon: IconQR },
]

const ROOT = { tab: 'home', stack: [] }
const depthNow = () => window.history.state?.depth || 0

export default function Shell({ playerId, onLeave, initialProfile }) {
  const [view, setView] = useState(() =>
    initialProfile ? { tab: 'guests', stack: [{ type: 'profile', id: initialProfile }] } : ROOT,
  )
  const firstView = useRef(view)
  const inbox = useInbox(playerId)
  const { ranked } = useStandings()
  const teamsState = useTeams(playerId)
  const { isHost } = useHost()
  const quiz = useQuiz({ playerId, players: ranked, isHost })
  useQuizAutoReveal(quiz, isHost)

  const me = ranked.find((p) => p.id === playerId)
  const onlineCount = ranked.filter((p) => p.status !== 'offline' && !p.offline).length

  useEffect(() => {
    window.history.replaceState({ view: firstView.current, depth: 0 }, '', window.location.pathname)
    const onPop = (e) => setView(e.state?.view || ROOT)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const { stack } = view
  const top = stack[stack.length - 1]

  function push(entry) {
    const next = { ...view, stack: [...stack, entry] }
    window.history.pushState({ view: next, depth: depthNow() + 1 }, '')
    setView(next)
  }

  function replaceTop(entry) {
    const next = { ...view, stack: [...stack.slice(0, -1), entry] }
    window.history.replaceState({ view: next, depth: depthNow() }, '')
    setView(next)
  }

  function back() {
    if (depthNow() > 0) {
      window.history.back()
    } else {
      const next = { ...view, stack: stack.slice(0, -1) }
      window.history.replaceState({ view: next, depth: 0 }, '')
      setView(next)
    }
  }

  function setTab(tab) {
    // If navigation targets 'teams', route smoothly to 'guests' tab
    const targetTab = tab === 'teams' ? 'guests' : tab
    const next = { tab: targetTab, stack: [] }
    window.history.replaceState({ view: next, depth: depthNow() }, '')
    setView(next)
    window.scrollTo(0, 0)
  }

  const openProfile = (id) => push({ type: 'profile', id })
  const openQuiz = () => push({ type: 'quiz' })
  const showQuizBanner = quiz.isLive && top?.type !== 'quiz'

  return (
    <div className={`shell ${showQuizBanner ? 'has-quiz-banner' : ''}`}>
      {/* Top Header - Pure writing branding */}
      <header className="topbar">
        <div className="topbar-in">
          <div className="topbar-brand-wrap">
            <span className="brand-presents-text" style={{ fontSize: '8px', letterSpacing: '0.28em' }}>
              PGLA PRESENTS
            </span>
            <span className="logo" style={{ fontSize: '22px' }}>SeshMas</span>
          </div>
          <div className="host-topbar-right">
            {isHost && (
              <button
                type="button"
                className="host-chip"
                onClick={() => push({ type: 'host' })}
                aria-label="Open host controls"
              >
                HOST
              </button>
            )}
            {(view.tab === 'guests' || view.tab === 'teams') ? (
              <span className="live on" style={{ fontSize: '11px', letterSpacing: '0.06em' }}>
                <i className="live-dot" /> {onlineCount} ACTIVE
              </span>
            ) : (
              <LiveDot live={inbox.live} />
            )}
          </div>
        </div>
      </header>

      <main className="content">
        {view.tab === 'home' && (
          <Dashboard
            guestName={me?.name}
            guestCount={ranked.length}
            onlineCount={onlineCount}
            onNavigate={setTab}
            teamsState={teamsState}
            isHost={isHost}
            onOpenHost={() => push({ type: 'host' })}
            quizSummary={quiz.summary}
            onOpenQuiz={openQuiz}
          />
        )}
        {(view.tab === 'guests' || view.tab === 'teams') && (
          <Guests
            playerId={playerId}
            onOpenProfile={openProfile}
            teamsState={teamsState}
          />
        )}
        {view.tab === 'board' && (
          <Leaderboard
            onOpenProfile={openProfile}
            teamsState={teamsState}
            playerId={playerId}
            quizSummary={quiz.summary}
            onOpenQuiz={openQuiz}
          />
        )}
        {view.tab === 'qr' && (
          <MyQR
            playerId={playerId}
            onLeave={onLeave}
            teamsState={teamsState}
            onOpenHost={() => push({ type: 'host' })}
          />
        )}
        {showQuizBanner && !top && <div className="quiz-banner-spacer" aria-hidden="true" />}
      </main>

      {/* Bottom 4-Tab Bar: No wrap, equal distribution */}
      <nav className="tabbar" aria-label="Main navigation">
        <div className="tabbar-in four-tabs">
          {TABS.map(({ id, label, Icon }) => {
            const isActive = view.tab === id || (id === 'guests' && view.tab === 'teams')
            return (
              <button
                key={id}
                className={`tab ${isActive ? 'active' : ''}`}
                onClick={() => setTab(id)}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="tab-ico">
                  <Icon size={22} />
                </span>
                <span className="tab-label">{label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {showQuizBanner && (
        <QuizLiveBanner summary={quiz.summary} isHost={isHost} raised={!top} onOpen={openQuiz} />
      )}

      {top && (
        <div className="overlay" key={`${top.type}-${top.id}-${stack.length}`}>
          {top.type === 'profile' && (
            <Profile
              playerId={top.id}
              viewerId={playerId}
              onBack={back}
              onOpenProfile={openProfile}
              teamsState={teamsState}
            />
          )}
          {top.type === 'host' && (
            <HostPanel
              teamsState={teamsState}
              quizSummary={quiz.summary}
              onBack={back}
              onOpenQuiz={openQuiz}
              onOpenQuizEditor={() => push({ type: 'quiz-editor' })}
              onOpenProfile={openProfile}
            />
          )}
          {top.type === 'quiz' && (
            <Quiz
              quiz={quiz}
              isHost={isHost}
              playerId={playerId}
              onBack={back}
              onOpenEditor={() => push({ type: 'quiz-editor' })}
              onOpenProfile={openProfile}
            />
          )}
          {top.type === 'quiz-editor' && <QuizEditor quiz={quiz} isHost={isHost} onBack={back} />}
        </div>
      )}
    </div>
  )
}
