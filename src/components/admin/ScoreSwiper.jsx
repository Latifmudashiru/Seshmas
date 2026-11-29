import { useEffect, useRef, useState } from 'react'
import TeamSymbol from '../TeamSymbol'
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform } from 'framer-motion'
import { supabase } from '../../supabase'
import { addTeamPoints } from '../../gameActions'

// Fast, phone-first scoring. Every team is one card:
//   swipe right = +1 (long swipe +5), swipe left = -1 (long swipe -5), or tap the big - / + buttons.
// Taps and swipes stack up on the card ("+3") and save together a moment after you stop,
// so a run of quick taps is one write and nothing waits on the network.
const SAVE_AFTER_MS = 900
const SMALL = 60 // px of swipe for 1 point
const BIG = 150 // px of swipe for 5 points

const swipePoints = (dx) => {
  const a = Math.abs(dx)
  if (a < SMALL) return 0
  return Math.sign(dx) * (a >= BIG ? 5 : 1)
}

const buzz = () => {
  try {
    navigator.vibrate?.(12)
  } catch {
    /* no haptics */
  }
}

function TeamScoreCard({ team, rank, onAdd, pending, saving }) {
  const x = useMotionValue(0)
  const [hint, setHint] = useState(0)
  useMotionValueEvent(x, 'change', (v) => setHint(swipePoints(v)))
  const plusOpacity = useTransform(x, [0, SMALL], [0, 1])
  const minusOpacity = useTransform(x, [-SMALL, 0], [1, 0])
  const shown = team.totalPoints + pending

  return (
    <li className="score-swipe-item" style={{ '--team': team.color || '#DDA83A' }}>
      <motion.div className="score-swipe-hint is-plus" style={{ opacity: plusOpacity }} aria-hidden="true">
        {hint > 0 ? `+${hint}` : '+1'}
      </motion.div>
      <motion.div className="score-swipe-hint is-minus" style={{ opacity: minusOpacity }} aria-hidden="true">
        {hint < 0 ? hint : '-1'}
      </motion.div>

      <motion.div
        className={`score-swipe-card ${hint > 0 ? 'is-plus' : hint < 0 ? 'is-minus' : ''}`}
        style={{ x }}
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.9}
        dragMomentum={false}
        onDragEnd={(_, info) => {
          const pts = swipePoints(info.offset.x)
          if (pts) onAdd(team.id, pts)
          animate(x, 0, { type: 'spring', stiffness: 500, damping: 35 })
        }}
      >
        <button type="button" className="score-step is-minus" onClick={() => onAdd(team.id, -1)} aria-label={`Take 1 point from ${team.name}`}>
          −
        </button>

        <div className="score-swipe-mid">
          <span className="score-swipe-rank">#{rank}</span>
          <strong className="score-swipe-name"><TeamSymbol team={team} />{team.name}</strong>
          <span className="score-swipe-total">
            <motion.span key={shown} initial={{ scale: 1.25 }} animate={{ scale: 1 }} transition={{ duration: 0.2 }}>
              {shown}
            </motion.span>
            <small>pts</small>
          </span>
          {(pending !== 0 || saving) && (
            <span className={`score-swipe-status ${pending ? 'is-pending' : ''}`}>
              {pending ? `${pending > 0 ? '+' : ''}${pending} saving…` : 'Saving…'}
            </span>
          )}
        </div>

        <button type="button" className="score-step is-plus" onClick={() => onAdd(team.id, 1)} aria-label={`Give ${team.name} 1 point`}>
          +
        </button>
      </motion.div>
    </li>
  )
}

export default function ScoreSwiper({ teams, notify }) {
  // points tapped/swiped but not yet sent, and points sent but not yet back from realtime
  const [pending, setPending] = useState({})
  const [inflight, setInflight] = useState({})
  const pendingRef = useRef({})
  const timers = useRef({})

  // once a team's total changes on the server, the in-flight points are in it
  const totalsKey = teams.map((t) => `${t.id}:${t.totalPoints}`).join(',')
  useEffect(() => {
    setInflight({})
  }, [totalsKey])

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), [])

  async function flush(teamId) {
    const delta = pendingRef.current[teamId] || 0
    delete pendingRef.current[teamId]
    setPending({ ...pendingRef.current })
    if (!delta) return
    setInflight((m) => ({ ...m, [teamId]: (m[teamId] || 0) + delta }))
    const res = await addTeamPoints(supabase, teamId, delta)
    if (res.error) {
      setInflight((m) => ({ ...m, [teamId]: (m[teamId] || 0) - delta }))
      notify(res.error, true)
    }
  }

  function add(teamId, pts) {
    buzz()
    pendingRef.current[teamId] = (pendingRef.current[teamId] || 0) + pts
    setPending({ ...pendingRef.current })
    clearTimeout(timers.current[teamId])
    timers.current[teamId] = setTimeout(() => flush(teamId), SAVE_AFTER_MS)
  }

  // rank by live total, but keep the cards in a fixed order so nothing jumps under your thumb
  const live = (t) => t.totalPoints + (pending[t.id] || 0) + (inflight[t.id] || 0)
  const ranked = [...teams].sort((a, b) => live(b) - live(a))
  const rankOf = (t) => ranked.findIndex((r) => live(r) === live(t)) + 1

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Live scoring</h2>
        <span className="section-caption-tag">SWIPE OR TAP</span>
      </div>
      <ul className="score-swipe-list">
        {teams.map((t) => (
          <TeamScoreCard
            key={t.id}
            team={{ ...t, totalPoints: t.totalPoints + (inflight[t.id] || 0) }}
            rank={rankOf(t)}
            pending={pending[t.id] || 0}
            saving={!!inflight[t.id]}
            onAdd={add}
          />
        ))}
      </ul>
    </div>
  )
}
