import { useState, useCallback, useRef, useEffect } from 'react'
import { loadJoinDraft, saveJoinDraft } from '../session'
import { motion, AnimatePresence } from 'framer-motion'
import { normalizeHandle } from '../socials'
import { MOCK_PARTY_CODE } from '../mockData'
import { supabase, PARTY_CODE, DEMO_MODE } from '../supabase'
import { IconInstagram, IconCamera, IconCheck, IconBack } from './Icons'
import { compressImage, blobToDataUrl, uploadSelfie, SELFIE_LIMITS } from '../media'

// Gold sparkle burst: little stars fly out from the centre once when mounted.
const BURST = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2
  const dist = 62 + (i % 3) * 16
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, d: 0.05 * (i % 5), s: 6 + (i % 3) * 3 }
})

function SparkleBurst() {
  return (
    <div className="sparkle-burst" aria-hidden="true">
      {BURST.map((b, i) => (
        <motion.span
          key={i}
          className="sparkle-burst-dot"
          style={{ width: b.s, height: b.s }}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
          animate={{ x: b.x, y: b.y, scale: [0, 1.2, 0.6], opacity: [1, 1, 0] }}
          transition={{ duration: 1.1, delay: 0.15 + b.d, ease: [0.16, 1, 0.3, 1] }}
        />
      ))}
    </div>
  )
}

// Slow twinkling stars scattered around a card.
const TWINKLES = [
  { top: '12%', left: '7%', d: 0 },
  { top: '22%', left: '90%', d: 0.8 },
  { top: '70%', left: '5%', d: 1.6 },
  { top: '80%', left: '93%', d: 0.4 },
  { top: '8%', left: '62%', d: 1.2 },
  { top: '88%', left: '40%', d: 2 },
]

function Twinkles() {
  return (
    <div className="twinkle-layer" aria-hidden="true">
      {TWINKLES.map((t, i) => (
        <span key={i} className="twinkle-star" style={{ top: t.top, left: t.left, animationDelay: `${t.d}s` }}>
          ✦
        </span>
      ))}
    </div>
  )
}

// Static Christmas trimmings for the selfie card: holly corners, baubles, candy canes, snowflakes.
function Holly({ x, y, r = 0, s = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <path d="M0,0 C-14,-9 -19,-2 -16,7 C-11,11 -5,9 0,4 Z" fill="#1C5D38" stroke="#0D331E" strokeWidth="0.8" />
      <path d="M0,0 C-7,-2 -11,2 -9,4" stroke="#48B875" strokeWidth="0.7" fill="none" />
      <path d="M0,0 C14,-9 19,-2 16,7 C11,11 5,9 0,4 Z" fill="#1E653D" stroke="#0D331E" strokeWidth="0.8" />
      <path d="M0,0 C7,-2 11,2 9,4" stroke="#48B875" strokeWidth="0.7" fill="none" />
      <circle cx="-4" cy="5" r="4" fill="#D90429" stroke="#5E000D" strokeWidth="0.8" />
      <circle cx="4" cy="5" r="4" fill="#EF233C" stroke="#5E000D" strokeWidth="0.8" />
      <circle cx="0" cy="9" r="4.2" fill="#BA181B" stroke="#5E000D" strokeWidth="0.8" />
      <circle cx="-5" cy="3.6" r="1.2" fill="#FFA5B2" />
      <circle cx="3" cy="3.6" r="1.2" fill="#FFA5B2" />
    </g>
  )
}

function Bauble({ x, y, r = 7, color = '#D90429', hang = 14 }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <line x1="0" y1={-hang} x2="0" y2={-r} stroke="#DDA83A" strokeWidth="0.8" />
      <rect x="-2.5" y={-r - 3} width="5" height="3.5" rx="1" fill="#DDA83A" />
      <circle cx="0" cy="0" r={r} fill={color} stroke="rgba(0,0,0,0.35)" strokeWidth="0.6" />
      <path d={`M${-r * 0.75},${-r * 0.1} Q0,${r * 0.35} ${r * 0.75},${-r * 0.1}`} stroke="#F4DB8D" strokeWidth="0.9" fill="none" opacity="0.85" />
      <circle cx={-r * 0.35} cy={-r * 0.35} r={r * 0.22} fill="#fff" opacity="0.55" />
    </g>
  )
}

function Snowflake({ x, y, s = 1, o = 0.8 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke="#F4DB8D" strokeWidth="1.1" strokeLinecap="round" opacity={o}>
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <line x1="0" y1="-8" x2="0" y2="8" />
          <line x1="-2.5" y1="-5.5" x2="0" y2="-3.5" />
          <line x1="2.5" y1="-5.5" x2="0" y2="-3.5" />
          <line x1="-2.5" y1="5.5" x2="0" y2="3.5" />
          <line x1="2.5" y1="5.5" x2="0" y2="3.5" />
        </g>
      ))}
    </g>
  )
}

function SelfieTrimmings() {
  return (
    <svg className="selfie-trimmings" viewBox="0 0 400 320" preserveAspectRatio="none" aria-hidden="true">
      {/* holly in the top corners, one bauble each side, two snowflakes */}
      <Holly x={22} y={22} r={-30} s={1.05} />
      <Holly x={378} y={22} r={30} s={1.05} />
      <Bauble x={58} y={30} r={7} color="#D90429" hang={30} />
      <Bauble x={342} y={30} r={7} color="#D90429" hang={30} />
      <Snowflake x={48} y={200} s={0.9} o={0.55} />
      <Snowflake x={352} y={200} s={0.9} o={0.55} />
    </svg>
  )
}

function ChristmasWreathDecoration() {
  return (
    <svg
      className="festive-wreath-svg"
      viewBox="0 0 160 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Outer Garland / Twinkle Ring */}
      <circle cx="80" cy="80" r="56" stroke="url(#goldWreathGrad)" strokeWidth="2.5" strokeDasharray="3 4" opacity="0.9" />
      <circle cx="80" cy="80" r="61" stroke="rgba(221, 168, 58, 0.35)" strokeWidth="1" />

      {/* Top Winter Holly & Berries */}
      <g className="wreath-holly-top" transform="translate(80, 15)">
        {/* Left leaf */}
        <path d="M0,0 C-12,-8 -16,-2 -14,6 C-10,10 -4,8 0,4 Z" fill="#1C5D38" stroke="#0D331E" strokeWidth="0.8" />
        <path d="M0,0 C-6,-2 -10,2 -8,4" stroke="#48B875" strokeWidth="0.7" fill="none" />
        {/* Right leaf */}
        <path d="M0,0 C12,-8 16,-2 14,6 C10,10 4,8 0,4 Z" fill="#1E653D" stroke="#0D331E" strokeWidth="0.8" />
        <path d="M0,0 C6,-2 10,2 8,4" stroke="#48B875" strokeWidth="0.7" fill="none" />
        {/* Red Berries */}
        <circle cx="-4" cy="5" r="4" fill="#D90429" stroke="#5E000D" strokeWidth="0.8" />
        <circle cx="-5" cy="3.5" r="1.2" fill="#FFA5B2" />
        <circle cx="4" cy="5" r="4" fill="#EF233C" stroke="#5E000D" strokeWidth="0.8" />
        <circle cx="3" cy="3.5" r="1.2" fill="#FFA5B2" />
        <circle cx="0" cy="8" r="4.2" fill="#BA181B" stroke="#5E000D" strokeWidth="0.8" />
        <circle cx="-1" cy="6.5" r="1.2" fill="#FFA5B2" />
      </g>

      {/* Festive Gold Sparkles */}
      <path d="M22,48 L24,40 L32,38 L24,36 L22,28 L20,36 L12,38 L20,40 Z" fill="#F4DB8D" opacity="0.95" />
      <path d="M138,48 L140,40 L148,38 L140,36 L138,28 L136,36 L128,38 L136,40 Z" fill="#F4DB8D" opacity="0.95" />
      <path d="M24,116 L26,110 L32,108 L26,106 L24,100 L22,106 L16,108 L22,110 Z" fill="#DDA83A" opacity="0.85" />
      <path d="M136,116 L138,110 L144,108 L138,106 L136,100 L134,106 L128,108 L134,110 Z" fill="#DDA83A" opacity="0.85" />

      {/* Golden & Crimson Christmas Baubles */}
      <circle cx="32" cy="78" r="3.6" fill="url(#goldBaubleGrad)" />
      <circle cx="128" cy="78" r="3.6" fill="url(#goldBaubleGrad)" />
      <circle cx="46" cy="136" r="3" fill="#D90429" />
      <circle cx="114" cy="136" r="3" fill="#DDA83A" />

      {/* Twinkling Fairy Lights */}
      <circle cx="40" cy="32" r="2.2" fill="#FFF8E7" className="wreath-light-pulse-1" />
      <circle cx="120" cy="32" r="2.2" fill="#FFF8E7" className="wreath-light-pulse-2" />
      <circle cx="134" cy="92" r="2.2" fill="#FFD166" className="wreath-light-pulse-3" />
      <circle cx="26" cy="92" r="2.2" fill="#FFD166" className="wreath-light-pulse-2" />
      <circle cx="80" cy="148" r="2.5" fill="#EF233C" opacity="0.85" />

      <defs>
        <linearGradient id="goldWreathGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF2B2" />
          <stop offset="50%" stopColor="#DDA83A" />
          <stop offset="100%" stopColor="#8A5A1A" />
        </linearGradient>
        <radialGradient id="goldBaubleGrad" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFF7CC" />
          <stop offset="40%" stopColor="#DDA83A" />
          <stop offset="100%" stopColor="#6E450E" />
        </radialGradient>
      </defs>
    </svg>
  )
}

// Escape LIKE wildcards so a username matches literally (case-insensitively).
const likeExact = (s) => s.replace(/[\\%_]/g, '\\$&')

async function findPlayerByUsername(username) {
  return supabase
    .from('players')
    .select('id,name')
    .ilike('name', likeExact(username))
    .order('created_at', { ascending: true })
    .limit(1)
}

export default function JoinFlow({ onJoined }) {
  // 'code' -> 'choice' -> 'login' | 'signup'
  // A refresh mid-flow resumes where the guest was (code already accepted, typed fields, selfie).
  const [draft] = useState(() => loadJoinDraft() || {})
  const [currentStep, setCurrentStep] = useState(draft.step || 'code')
  const [loginName, setLoginName] = useState(draft.loginName || '')

  const [partyCodeInput, setPartyCodeInput] = useState(draft.partyCodeInput || '')
  const [name, setName] = useState(draft.name || '')
  const [instagram, setInstagram] = useState(draft.instagram || '')
  const [noDrink, setNoDrink] = useState(!!draft.noDrink)
  const [flyerOpen, setFlyerOpen] = useState(false)
  const [selfie, setSelfie] = useState(draft.selfie || null)

  useEffect(() => {
    saveJoinDraft({ step: currentStep, loginName, partyCodeInput, name, instagram, noDrink, selfie })
  }, [currentStep, loginName, partyCodeInput, name, instagram, noDrink, selfie])
  const [selfieError, setSelfieError] = useState('')

  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const fileInputRef = useRef(null)
  const captureSeq = useRef(0)
  const partyCode = DEMO_MODE ? MOCK_PARTY_CODE : PARTY_CODE

  const fillDemoCode = () => {
    setPartyCodeInput(partyCode)
    setError('')
  }

  // Handle party code submission (Step 1 -> Step 2)
  const handleVerifyCode = (e) => {
    e.preventDefault()
    setError('')

    const trimmed = partyCodeInput.trim().toUpperCase()
    if (!trimmed) {
      setError('Please enter your party access code.')
      return
    }

    const accepted = [partyCode.toUpperCase(), 'SESHMAS', 'SESHMAS26', 'SESHMAS24']
    if (!accepted.includes(trimmed)) {
      setError('Invalid party code. Please check your invitation.')
      return
    }

    // Code is valid -> choose login or sign up
    setCurrentStep('choice')
  }

  const goTo = (step) => {
    setError('')
    setSelfieError('')
    setCurrentStep(step)
  }

  const handleLoginSubmit = async (e) => {
    e.preventDefault()
    setError('')
    const trimmed = loginName.trim()
    if (!trimmed) {
      setError('Please enter your username.')
      return
    }
    setIsSubmitting(true)
    try {
      const { data, error: err } = await findPlayerByUsername(trimmed)
      if (err) {
        setError(err.message)
      } else if (!data?.length) {
        setError('No guest found with that username. Check the spelling or sign up.')
      } else {
        onJoined(data[0].id, data[0].name)
        return
      }
    } catch {
      setError('Failed to log in. Please try again.')
    }
    setIsSubmitting(false)
  }

  // Handle Selfie capture: shrink it to a small JPEG. The draft and the preview keep it as a data
  // URL; the picture itself goes to storage when the guest taps Join (see handleProfileSubmit).
  const handlePhotoCapture = async (e) => {
    setSelfieError('')
    const input = e.target
    const file = input.files?.[0]
    // let the same file be chosen again after a failed attempt
    input.value = ''
    if (!file) return

    const seq = ++captureSeq.current
    const { blob, error: pickErr } = await compressImage(file, SELFIE_LIMITS)
    if (seq !== captureSeq.current) return
    if (pickErr) {
      setSelfieError(pickErr) // the previous selfie (if any) stays
      return
    }
    const dataUrl = await blobToDataUrl(blob)
    if (seq !== captureSeq.current) return
    if (!dataUrl) {
      setSelfieError('That photo could not be read. Please try another one.')
      return
    }
    setSelfie(dataUrl)
  }

  // Handle final submission (Step 2)
  const handleProfileSubmit = useCallback(async (e) => {
    e.preventDefault()
    setError('')
    setSelfieError('')

    const trimmedName = name.trim()

    if (!trimmedName) {
      setError('Please choose a username.')
      return
    }

    if (!selfie) {
      setSelfieError('A party selfie is mandatory to enter SeshMas.')
      return
    }

    setIsSubmitting(true)

    try {
      const { data: taken, error: lookupErr } = await findPlayerByUsername(trimmedName)
      if (lookupErr) {
        setError(lookupErr.message)
        setIsSubmitting(false)
        return
      }
      if (taken?.length) {
        setError('That username is taken. Pick another, or log in if it’s you.')
        setIsSubmitting(false)
        return
      }

      const cleanInstagram = normalizeHandle(instagram) || null
      // The row goes in first, without the picture: the picture is stored as a file and the row
      // only keeps its link (never the base64 itself).
      const { data, error: err } = await supabase
        .from('players')
        .insert({
          name: trimmedName,
          instagram: cleanInstagram,
          no_drink: noDrink,
        })
        .select('id,name')
        .single()

      if (err) {
        setError(err.message)
        setIsSubmitting(false)
        return
      }

      // A storage problem (SQL not run yet, offline, a policy error, a slow upload) must never
      // stop the join: then the small 400px picture itself is kept in avatar_url instead.
      let avatar = selfie
      try {
        const up = await uploadSelfie(supabase, data.id, selfie, { timeoutMs: 10000 })
        if (!up.error && up.url) avatar = up.url
      } catch {
        // keep the data URL
      }
      try {
        await supabase.from('players').update({ avatar_url: avatar }).eq('id', data.id)
      } catch {
        // the guest is in; the avatar can be changed later from My QR
      }

      onJoined(data.id, trimmedName, { isNew: true })
    } catch {
      setError('Failed to join. Please try again.')
      setIsSubmitting(false)
    }
  }, [name, instagram, noDrink, selfie, onJoined])

  return (
    <div className="join-screen-container">
      <div className="join-scrollable-content">
        {/* Brand Header */}
        <header className="join-brand-header">
          <span className="brand-presents-text">PGLA PRESENTS</span>
          <h1 className="brand-title-gold">SeshMas</h1>
          <div className="brand-gold-divider" />
          <p className="brand-tagline-text">Private Christmas Experience</p>
        </header>

        <AnimatePresence mode="wait">
          {currentStep === 'code' ? (
            /* =================================================== */
            /* STEP 1: PARTY CODE ONLY                             */
            /* =================================================== */
            <motion.form
              key="step-code"
              className="join-unified-form"
              onSubmit={handleVerifyCode}
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="form-section-card luxury-card">
                <div className="section-header-row">
                  <span className="section-number">01</span>
                  <div>
                    <h2 className="section-heading">Enter Party Code</h2>
                    <p className="section-subtext">Enter the private access code from your invitation</p>
                  </div>
                </div>

                <div className="input-field-wrap">
                  <input
                    value={partyCodeInput}
                    onChange={(e) => {
                      setError('')
                      setPartyCodeInput(e.target.value)
                    }}
                    placeholder="ENTER PARTY CODE"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    className="party-code-input"
                    autoFocus
                  />

                  {DEMO_MODE && (
                    <button
                      type="button"
                      className="demo-code-pill"
                      onClick={fillDemoCode}
                    >
                      Fill Demo: <strong>{partyCode}</strong>
                    </button>
                  )}
                </div>
              </div>

              {error && (
                <motion.div
                  className="join-error-banner"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                >
                  <span>{error}</span>
                </motion.div>
              )}

              <div className="form-submit-area">
                <button type="submit" className="btn-luxury-gold">
                  CONTINUE →
                </button>
              </div>

              <footer className="join-footer-credit">
                <span>PRESENTED BY PGLA · ALL RIGHTS RESERVED</span>
              </footer>
            </motion.form>
          ) : currentStep === 'choice' ? (
            /* =================================================== */
            /* STEP 2: LOGIN OR SIGN UP                            */
            /* =================================================== */
            <motion.div
              key="step-choice"
              className="join-unified-form"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn-luxury-outline"
                  onClick={() => goTo('code')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px' }}
                >
                  <IconBack size={14} /> Back
                </button>
              </div>

              <div className="grand-card choice-lobby-card">
                <Twinkles />
                <motion.div
                  className="grand-emblem"
                  initial={{ scale: 0, rotate: -90, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 220, damping: 14, delay: 0.1 }}
                >
                  <span className="grand-emblem-ring" />
                  <svg className="grand-emblem-star" viewBox="-12 -12 24 24" width="28" height="28" aria-hidden="true">
                    <path d="M0,-11 C1,-3 3,-1 11,0 C3,1 1,3 0,11 C-1,3 -3,1 -11,0 C-3,-1 -1,-3 0,-11 Z" fill="#F4DB8D" />
                  </svg>
                  <SparkleBurst />
                </motion.div>
                <motion.span
                  className="brand-presents-text grand-kicker"
                  initial={{ opacity: 0, letterSpacing: '0.6em' }}
                  animate={{ opacity: 1, letterSpacing: '0.32em' }}
                  transition={{ duration: 0.9, delay: 0.35 }}
                >
                  CODE ACCEPTED
                </motion.span>
                <motion.h2
                  className="grand-title"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
                >
                  <span className="grand-title-small">Welcome to the</span>
                  <span className="grand-title-big">SeshMas Lobby</span>
                </motion.h2>
                <motion.div
                  className="grand-divider"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, delay: 0.75 }}
                >
                  <span className="grand-divider-gem">✦</span>
                </motion.div>
                <motion.ul
                  className="grand-facts"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.6, delay: 0.9 }}
                >
                  <li>Private PGLA party</li>
                  <li>Invite-only access</li>
                </motion.ul>
                {/* The party flyer inside the welcome card: tap to see it full screen */}
                <button type="button" className="lobby-flyer" onClick={() => setFlyerOpen(true)} aria-label="View the SeshMas invite">
                  <img src="/seshmas-flyer.jpg" alt="SeshMas invite: 12th December, 2pm to 10pm, Christmas themed dress code" />
                  <span className="lobby-flyer-hint">Tap to view the invite</span>
                </button>
              </div>

              <div className="form-submit-area choice-actions">
                <button type="button" className="btn-luxury-gold" onClick={() => goTo('signup')}>
                  SIGN UP
                </button>
                <button type="button" className="choice-login-link" onClick={() => goTo('login')}>
                  Already signed up? Log back in
                </button>
              </div>

              <AnimatePresence>
                {flyerOpen && (
                  <motion.div
                    className="lobby-flyer-full"
                    role="dialog"
                    aria-modal="true"
                    aria-label="SeshMas invite"
                    onClick={() => setFlyerOpen(false)}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <motion.img
                      src="/seshmas-flyer.jpg"
                      alt="SeshMas invite"
                      initial={{ scale: 0.9 }}
                      animate={{ scale: 1 }}
                      exit={{ scale: 0.9 }}
                      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                    />
                    <span className="lobby-flyer-close">Tap anywhere to close</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <footer className="join-footer-credit">
                <span>PRESENTED BY PGLA · ALL RIGHTS RESERVED</span>
              </footer>
            </motion.div>
          ) : currentStep === 'login' ? (
            /* =================================================== */
            /* LOGIN: USERNAME ONLY                                */
            /* =================================================== */
            <motion.form
              key="step-login"
              className="join-unified-form"
              onSubmit={handleLoginSubmit}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn-luxury-outline"
                  onClick={() => goTo('choice')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px' }}
                >
                  <IconBack size={14} /> Back
                </button>
                <span className="section-caption-tag" style={{ color: 'var(--gold)' }}>
                  Login
                </span>
              </div>

              <div className="form-section-card luxury-card">
                <div className="section-header-row">
                  <span className="section-number">01</span>
                  <div>
                    <h2 className="section-heading">Your Username</h2>
                    <p className="section-subtext">The username you signed up with</p>
                  </div>
                </div>

                <div className="input-field-wrap">
                  <input
                    value={loginName}
                    onChange={(e) => {
                      setError('')
                      setLoginName(e.target.value)
                    }}
                    placeholder="Enter your username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="luxury-text-input"
                    autoFocus
                  />
                </div>
              </div>

              {error && (
                <motion.div
                  className="join-error-banner"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                >
                  <span>{error}</span>
                </motion.div>
              )}

              <div className="form-submit-area">
                <button
                  type="submit"
                  className="btn-luxury-gold"
                  disabled={isSubmitting || !loginName.trim()}
                >
                  {isSubmitting ? 'FINDING YOUR PASS...' : 'LOGIN'}
                </button>
              </div>

              <footer className="join-footer-credit">
                <span>PRESENTED BY PGLA · ALL RIGHTS RESERVED</span>
              </footer>
            </motion.form>
          ) : (
            /* =================================================== */
            /* STEP 2: ALL-IN-ONE PROFILE (NAME + SELFIE + IG)     */
            /* =================================================== */
            <motion.form
              key="step-profile"
              className="join-unified-form"
              onSubmit={handleProfileSubmit}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              {/* Back to code button */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <button
                  type="button"
                  className="btn-luxury-outline"
                  onClick={() => goTo('choice')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '12px' }}
                >
                  <IconBack size={14} /> Back
                </button>
                <span className="section-caption-tag" style={{ color: 'var(--gold)' }}>
                  Sign Up
                </span>
              </div>

              {/* 1. Name Input */}
              <div className="form-section-card luxury-card">
                <div className="section-header-row">
                  <span className="section-number">01</span>
                  <div>
                    <h2 className="section-heading">Username</h2>
                    <p className="section-subtext">You’ll use this to log back in, and it’s what other guests see</p>
                  </div>
                </div>

                <div className="input-field-wrap">
                  <input
                    value={name}
                    onChange={(e) => {
                      setError('')
                      setName(e.target.value)
                    }}
                    placeholder="Choose a username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="luxury-text-input"
                    autoFocus
                  />
                </div>
              </div>

              {/* 2. Mandatory Selfie Capture */}
              <div className="form-section-card luxury-card" style={{ borderColor: !selfie ? 'rgba(221, 168, 58, 0.4)' : undefined }}>
                <div className="section-header-row">
                  <span className="section-number">02</span>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <h2 className="section-heading">Take Your Selfie</h2>
                      <span className="mandatory-badge">REQUIRED</span>
                    </div>
                    <p className="section-subtext">Mandatory party photo for your VIP pass & guest badge</p>
                  </div>
                </div>

                {/* Hidden native camera/file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="user"
                  onChange={handlePhotoCapture}
                  style={{ display: 'none' }}
                />

                <div className="selfie-capture-wrapper">
                  {selfie ? (
                    <div className="selfie-preview-box centered selfie-grand">
                      <SelfieTrimmings />
                      <div className="selfie-festive-wreath-wrap">
                        <ChristmasWreathDecoration />
                        <div className="selfie-preview-container">
                          <div className="selfie-preview-frame">
                            <img src={selfie} alt="Selfie preview" className="selfie-img" />
                          </div>
                          <span className="selfie-verified-circle" title="Verified">
                            <IconCheck size={13} />
                          </span>
                        </div>
                      </div>
                      <div className="selfie-action-info centered">
                        <span className="brand-presents-text selfie-grand-kicker">VIP PASS PHOTO</span>
                        <strong className="selfie-ready-text">Selfie Captured</strong>
                        <span className="selfie-grand-sub">Looking festive. You&apos;re red-carpet ready.</span>
                        <button
                          type="button"
                          className="btn-retake-selfie"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <IconCamera size={12} /> Retake Photo
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="selfie-placeholder-box festive"
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="placeholder-festive-stars">
                        <span>✦</span>
                        <span>✦</span>
                      </div>
                      <div className="selfie-cam-ring">
                        <IconCamera size={28} />
                      </div>
                      <strong className="selfie-cta-title">Tap to Take Party Selfie</strong>
                      <span className="selfie-cta-sub">Opens your front camera instantly</span>
                    </div>
                  )}

                  {selfieError && (
                    <div className="selfie-error-text">
                      {selfieError}
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Instagram Handle */}
              <div className="form-section-card luxury-card">
                <div className="section-header-row">
                  <span className="section-number">03</span>
                  <div>
                    <h2 className="section-heading">Instagram Profile</h2>
                    <p className="section-subtext">Guests will scan your VIP QR code to follow your Instagram</p>
                  </div>
                </div>

                <div className="social-inputs-stack">
                  <div className="social-input-group">
                    <span className="social-icon-badge instagram">
                      <IconInstagram size={16} />
                    </span>
                    <div className="social-input-inner">
                      <span className="input-prefix-tag">@</span>
                      <input
                        value={instagram}
                        onChange={(e) => setInstagram(e.target.value)}
                        placeholder="your.instagram"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Small print: guests who don't drink take a lemon shot if they are drawn */}
              <label className={`no-drink-fine ${noDrink ? 'is-on' : ''}`}>
                <input type="checkbox" checked={noDrink} onChange={(e) => setNoDrink(e.target.checked)} />
                <span className="no-drink-fine-box" aria-hidden="true">
                  {noDrink && <IconCheck size={9} />}
                </span>
                <span>I don&apos;t drink</span>
              </label>
              {noDrink && (
                <p className="no-drink-fine-note" role="status">
                  If your team loses and you&apos;re picked, you take a lemon shot instead.
                </p>
              )}

              {/* Error Message */}
              {error && (
                <motion.div
                  className="join-error-banner"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  role="alert"
                >
                  <span>{error}</span>
                </motion.div>
              )}

              {/* Submit CTA */}
              <div className="form-submit-area">
                <button
                  type="submit"
                  className="btn-luxury-gold"
                  disabled={isSubmitting || !name.trim() || !selfie}
                >
                  {isSubmitting
                    ? 'GRANTING ALL-ACCESS PASS...'
                    : !selfie
                    ? 'TAKE SELFIE TO JOIN'
                    : 'JOIN THE PARTY'}
                </button>
              </div>

              <footer className="join-footer-credit">
                <span>PRESENTED BY PGLA · ALL RIGHTS RESERVED</span>
              </footer>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
