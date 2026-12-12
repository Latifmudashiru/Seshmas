import { useEffect, useRef, useState } from 'react'
import { usePlayers } from '../usePlayers'
import { useTeams } from '../useTeams'
import { useAdmin } from '../useAdmin'
import { useGame } from '../useGame'
import { useKahootAutoRun, useQuiz } from '../useQuiz'
import { useQuests } from '../useQuests'
import { useQuestDriver } from '../useQuestDriver'
import { useQuestPresence } from '../useQuestPresence'
import { useAwards } from '../useAwards'
import Dashboard from './Dashboard'
import Guests from './Guests'
import Leaderboard from './Leaderboard'
import MyQR from './MyQR'
import Profile from './Profile'
import AdminPanel from './AdminPanel'
import GameLock, { PreGameLock } from './GameLock'
import TeamToast from './TeamToast'
import { preGamePhase, useNextGameClock } from '../useNextGameClock'
import Quiz from './Quiz'
import QuizEditor from './QuizEditor'
import QuizLiveBanner from './QuizLiveBanner'
import QuestHost from './QuestHost'
import AwardsHost from './AwardsHost'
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
  const [view, setView] = useState(() => {
    if (initialProfile) return { tab: 'guests', stack: [{ type: 'profile', id: initialProfile }] }
    // After a refresh, land back on the tab the guest was on.
    const tab = window.history.state?.view?.tab
    return TABS.some((t) => t.id === tab) ? { tab, stack: [] } : ROOT
  })
  const firstView = useRef(view)
  const [closedRound, setClosedRound] = useState(null)
  const { players, live: playersLive } = usePlayers()
  const teamsState = useTeams(playerId)
  const { isAdmin } = useAdmin(playerId)
  const game = useGame({ isAdmin })
  const quiz = useQuiz({
    playerId,
    players,
    teams: teamsState.teams,
    isAdmin,
    offsetMs: game.serverOffsetMs,
    clockReady: game.clockReady,
  })
  useKahootAutoRun(quiz, isAdmin)
  const quests = useQuests({ playerId, players, offsetMs: game.serverOffsetMs, clockReady: game.clockReady })
  // "this phone is open" heartbeat for the quest scheduler; admin phones also drive the scheduler
  useQuestPresence({ playerId, enabled: !!playerId, offsetMs: game.serverOffsetMs })
  useQuestDriver({ enabled: isAdmin, game, quiz })
  const awards = useAwards({ playerId })

  const me = players.find((p) => p.id === playerId)

  // When a Kahoot Sesh round goes live, an admin device starts the quiz for everybody (the quiz
  // start is compare-and-set, so two admins doing it at once is fine). Once per round.
  const quizStartedFor = useRef(null)
  const { actions: quizActions, available: quizAvailable, status: quizStatus } = quiz
  const roundId = game.state?.round_id || null
  useEffect(() => {
    if (!isAdmin || game.status !== 'live' || game.kind !== 'quiz' || !roundId) return
    if (!quizAvailable || (quizStatus !== 'idle' && quizStatus !== 'finished')) return
    if (quizStartedFor.current === roundId) return
    quizStartedFor.current = roundId
    // On an error (e.g. no questions yet) we don't retry: the admin starts it from the Quiz section.
    quizActions.start().then((res) => {
      if (res?.skipped) quizStartedFor.current = null
    })
  }, [isAdmin, game.status, game.kind, roundId, quizAvailable, quizStatus, quizActions])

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

  // team whose roster the Guests tab should open on (from "View team roster" on the Party tab)
  const [rosterFocus, setRosterFocus] = useState(null)

  function setTab(tab, opts = {}) {
    // If navigation targets 'teams', route smoothly to 'guests' tab
    const targetTab = tab === 'teams' ? 'guests' : tab
    setRosterFocus(opts.openTeamId || null)
    const next = { tab: targetTab, stack: [] }
    window.history.replaceState({ view: next, depth: depthNow() }, '')
    setView(next)
    window.scrollTo(0, 0)
  }

  const openProfile = (id) => push({ type: 'profile', id })
  const openQuiz = () => push({ type: 'quiz' })
  const showQuizBanner = quiz.isLive && top?.type !== 'quiz'
  const openAdmin = () => push({ type: 'admin' })

  // Last 5 seconds before the scheduled next game: guests count down, then "Look at the TV".
  // Only Kahoot Sesh (a quiz game) locks phones; party games leave the app usable.
  const preIdle = game.available && game.status === 'idle' && !isAdmin && game.nextGame?.kind === 'quiz'
  const preLeft = useNextGameClock(game.nextGameAt, game.serverOffsetMs, preIdle)
  const prePhase = preIdle ? preGamePhase(preLeft) : null
  // "You're on Team X" when an admin puts this guest into a team, on every screen
  const teamToast = <TeamToast playerId={playerId} team={teamsState.myTeam} loaded={teamsState.loaded} />
  if (prePhase) {
    return (
      <div className="shell">
        {teamToast}
        <PreGameLock phase={prePhase} left={preLeft} title={game.nextGame?.title} />
      </div>
    )
  }

  // Guests are locked to the game screen for the whole round, but only for Kahoot Sesh.
  if (game.available && game.status !== 'idle' && !isAdmin && game.kind === 'quiz') {
    return (
      <div className="shell">
        {teamToast}
        <GameLock game={game} quiz={quiz} players={players} teams={teamsState.teams} playerId={playerId} />
      </div>
    )
  }

  const adminBanner = isAdmin && game.available && game.status !== 'idle'
  // Party games: the round result (who drinks) pops up as a card the guest can close.
  const roundKey = game.state?.round_id || null
  const showRoundCard =
    !isAdmin && game.available && game.status === 'results' && game.kind !== 'quiz' && !!roundKey && closedRound !== roundKey
  const showAwardsBanner = awards.available && awards.isOpen

  return (
    <div className={`shell ${showQuizBanner ? 'has-quiz-banner' : ''} ${showAwardsBanner ? 'has-awards-banner' : ''}`}>
      {teamToast}
      {/* Top Header - Pure writing branding */}
      <header className="topbar">
        <div className="topbar-in">
          <div className="topbar-brand-wrap">
            <span className="brand-presents-text topbar-presents" aria-label="PGLA presents">
              {'PGLA PRESENTS'.split('').map((ch, i) => (
                <span key={i} aria-hidden="true">
                  {ch === ' ' ? ' ' : ch}
                </span>
              ))}
            </span>
            <span className="logo" style={{ fontSize: '22px' }}>SeshMas</span>
          </div>
          <div className="host-topbar-right">
            {isAdmin && (
              <button type="button" className="host-chip" onClick={openAdmin} aria-label="Open admin controls">
                ADMIN
              </button>
            )}
            {(view.tab === 'guests' || view.tab === 'teams') ? (
              <span className="live on" style={{ fontSize: '11px', letterSpacing: '0.06em' }}>
                <i className="live-dot" /> {players.length} {players.length === 1 ? 'GUEST' : 'GUESTS'}
              </span>
            ) : (
              <LiveDot live={playersLive} />
            )}
          </div>
        </div>
      </header>

      {adminBanner && (
        <button type="button" className="admin-game-banner" onClick={openAdmin}>
          <i className="status-dot-pulse" aria-hidden="true" />
          <span className="admin-game-banner-text">
            <strong>{game.title || 'Game'}</strong>
            <span>
              {game.status === 'countdown' && `Countdown · ${game.secondsLeft}s`}
              {game.status === 'live' && 'Round live · tap to end it'}
              {game.status === 'results' && 'Results on every phone'}
            </span>
          </span>
          <span className="admin-game-banner-go">Admin</span>
        </button>
      )}

      <main className="content">
        {view.tab === 'home' && (
          <Dashboard
            guestName={me?.name}
            guestCount={players.length}
            onNavigate={setTab}
            teamsState={teamsState}
            isAdmin={isAdmin}
            onOpenAdmin={openAdmin}
            game={game}
          />
        )}
        {(view.tab === 'guests' || view.tab === 'teams') && (
          <Guests
            key={rosterFocus || 'guests'}
            playerId={playerId}
            onOpenProfile={openProfile}
            teamsState={teamsState}
            isAdmin={isAdmin}
            focusTeamId={rosterFocus}
          />
        )}
        {view.tab === 'board' && <Leaderboard game={game} teamsState={teamsState} isAdmin={isAdmin} onOpenAdmin={openAdmin} />}
        {view.tab === 'qr' && (
          <MyQR
            playerId={playerId}
            onLeave={onLeave}
            teamsState={teamsState}
            quests={quests}
          />
        )}
        {showQuizBanner && !top && <div className="quiz-banner-spacer" aria-hidden="true" />}
        {showAwardsBanner && !top && <div className="awards-banner-spacer" aria-hidden="true" />}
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
        <QuizLiveBanner summary={quiz.summary} isAdmin={isAdmin} raised={!top} onOpen={openQuiz} />
      )}

      <QuestHost
        quests={quests}
        players={players}
        playerId={playerId}
        team={teamsState.myTeam}
        hidden={game.available && game.status !== 'idle'}
        calm={quiz.isLive}
        lifted={showQuizBanner}
      />

      <AwardsHost awards={awards} players={players} playerId={playerId} autoOpen={!isAdmin} />

      {showRoundCard && (
        <GameLock
          game={game}
          quiz={quiz}
          players={players}
          teams={teamsState.teams}
          playerId={playerId}
          onClose={() => setClosedRound(roundKey)}
        />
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
              isAdmin={isAdmin}
            />
          )}
          {top.type === 'admin' && (
            <AdminPanel
              isAdmin={isAdmin}
              game={game}
              quiz={quiz}
              teamsState={teamsState}
              players={players}
              playerId={playerId}
              onBack={back}
              onOpenQuiz={openQuiz}
              onOpenQuizEditor={() => push({ type: 'quiz-editor' })}
              onOpenProfile={openProfile}
            />
          )}
          {top.type === 'quiz' && (
            <Quiz
              quiz={quiz}
              isAdmin={isAdmin}
              playerId={playerId}
              onBack={back}
              onOpenEditor={() => push({ type: 'quiz-editor' })}
              onOpenProfile={openProfile}
            />
          )}
          {top.type === 'quiz-editor' && <QuizEditor quiz={quiz} isAdmin={isAdmin} onBack={back} />}
        </div>
      )}
    </div>
  )
}
