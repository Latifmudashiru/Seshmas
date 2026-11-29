import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { supabase, DEMO_MODE } from './supabase'
import JoinFlow from './components/JoinFlow'
import WaitingRoom from './components/WaitingRoom'
import Onboarding from './components/Onboarding'
import Shell from './components/Shell'
import DemoBanner from './components/DemoBanner'
import FestiveAtmosphere from './components/FestiveAtmosphere'
import Profile from './components/Profile'
import TvDisplay from './components/TvDisplay'
import { loadSession, saveSession, clearSession, clearJoinDraft, saveJoinDraft } from './session'

// /?tv is the big-screen display: no login, no party code, read-only.
const isTvMode = () => new URLSearchParams(window.location.search).has('tv')

export default function App() {
  if (isTvMode()) {
    return (
      <div className="app">
        <FestiveAtmosphere />
        <TvDisplay />
      </div>
    )
  }
  return (
    <div className="app">
      {DEMO_MODE && <DemoBanner />}
      <FestiveAtmosphere />
      <Main />
    </div>
  )
}

function Main() {
  const [deepLink, setDeepLink] = useState(() => new URLSearchParams(window.location.search).get('p'))
  const [playerId, setPlayerId] = useState(undefined)
  const [joining, setJoining] = useState(false)
  const [showWaiting, setShowWaiting] = useState(false)
  const [guestName, setGuestName] = useState(() => loadSession().name || '')
  // Remembered guest after a refresh / coming back: one tap "Log back in as <name>".
  const [resumeFor, setResumeFor] = useState(null)
  // fresh sign-ups see tonight's games, then their team, before the app
  const [onboarding, setOnboarding] = useState(false)

  useEffect(() => {
    const { id: stored } = loadSession()
    if (!stored) {
      setPlayerId(null)
      return
    }
    Promise.resolve(supabase.from('players').select('id,name').eq('id', stored).maybeSingle())
      .then(({ data, error }) => {
        if (!error && !data) {
          // The guest was removed from the party - forget them.
          clearSession()
          setPlayerId(null)
        } else {
          // Found (or offline - trust the device). Ask for one tap to log back in.
          const name = data?.name || loadSession().name || ''
          if (data?.name) saveSession(stored, data.name)
          if (name) setGuestName(name)
          setResumeFor({ id: stored, name })
        }
      })
      .catch(() => setResumeFor({ id: stored, name: loadSession().name || '' }))
  }, [])

  function joined(id, name, opts) {
    setOnboarding(!!opts?.isNew)
    saveSession(id, name)
    clearJoinDraft()
    if (name) setGuestName(name)
    setShowWaiting(true)
    setTimeout(() => {
      setPlayerId(id)
    }, 100)
  }

  function resume() {
    setPlayerId(resumeFor.id)
    setResumeFor(null)
  }

  function notMe() {
    clearSession()
    setResumeFor(null)
    setGuestName('')
    setPlayerId(null)
  }

  function handleWaitingReady() {
    setShowWaiting(false)
  }

  function leave() {
    clearSession()
    // they already got in with the party code: sign-out lands on "log in / sign up", not the code page
    saveJoinDraft({ step: 'choice', partyCodeInput: 'SESHMAS' })
    setPlayerId(null)
    setJoining(false)
    setDeepLink(null)
    setShowWaiting(false)
    setGuestName('')
    window.history.replaceState(null, '', window.location.pathname)
  }

  if (resumeFor) {
    return <ResumeScreen name={resumeFor.name} onContinue={resume} onNotMe={notMe} />
  }

  if (playerId === undefined) {
    return (
      <div className="splash">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="splash-content"
          style={{ textAlign: 'center' }}
        >
          <div className="splash-monogram-ring">
            <span className="splash-monogram">SM</span>
          </div>
          <span className="brand-presents-text" style={{ display: 'block', marginBottom: 6 }}>
            PGLA PRESENTS
          </span>
          <p style={{ color: 'var(--text-secondary)', fontSize: '14px', letterSpacing: '0.04em' }}>
            Preparing SeshMas Gala...
          </p>
        </motion.div>
      </div>
    )
  }

  // Waiting room
  if (showWaiting && playerId) {
    return <WaitingRoom onReady={handleWaitingReady} guestName={guestName || 'Guest'} />
  }

  if (onboarding && playerId) {
    return <Onboarding playerId={playerId} guestName={guestName} onDone={() => setOnboarding(false)} />
  }

  if (!playerId) {
    // Scanned QR without having joined
    if (deepLink && !joining) {
      return (
        <div className="solo-profile">
          <Profile playerId={deepLink} viewerId={null} onJoin={() => setJoining(true)} />
        </div>
      )
    }
    return (
      <JoinFlow
        onJoined={(id, name, opts) => {
          joined(id, name, opts)
        }}
      />
    )
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key="shell"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      >
        <Shell playerId={playerId} onLeave={leave} initialProfile={deepLink} />
      </motion.div>
    </AnimatePresence>
  )
}

function ResumeScreen({ name, onContinue, onNotMe }) {
  return (
    <div className="join-screen-container resume-screen">
      <motion.div
        className="resume-inner"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      >
        <header className="join-brand-header">
          <span className="brand-presents-text">PGLA PRESENTS</span>
          <h1 className="brand-title-gold">SeshMas</h1>
          <div className="brand-gold-divider" />
          <p className="brand-tagline-text">Welcome back</p>
        </header>

        <div className="form-section-card luxury-card resume-card">
          <p className="section-subtext">You&apos;re still on the guest list</p>
          <h2 className="section-heading resume-name">{name || 'Guest'}</h2>
          <button type="button" className="btn-luxury-gold" onClick={onContinue} autoFocus>
            LOG BACK IN AS {(name || 'GUEST').toUpperCase()} →
          </button>
          <button type="button" className="link resume-switch" onClick={onNotMe}>
            Not you? Use a different account
          </button>
        </div>
      </motion.div>
    </div>
  )
}
