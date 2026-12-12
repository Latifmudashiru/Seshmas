import { useMemo } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Avatar from './Avatar'
import Podium from './Podium'
import {
  AWARD_SLIDES,
  clampSlide,
  normalizeStep,
  questPointTotals,
  ratingStats,
  tallyGuestVotes,
  withRanks,
  yesVoters,
} from '../awardsData'

// The big-screen awards show. `awards` comes from useAwards({ watchVotes: true }); `size` is the
// { w, h } of the window (TvDisplay's useViewport). Shown while the awards are open: the admin taps
// through the slides and everything moves live as guests vote.

const EASE = [0.16, 1, 0.3, 1]

// the same unit tv.css calls --u (1% of the width on 16:9), in pixels, for the avatar sizes
function unitOf(size) {
  const w = Number(size?.w) || 1920
  const h = Number(size?.h) || 1080
  return Math.min(w / 100, h * 0.017778)
}

function PodiumView({ rows, points, empty }) {
  if (rows.length === 0) {
    return (
      <div className="tv-awards-wait">
        <p>{empty}</p>
      </div>
    )
  }
  // The shared Podium always writes "PTS" under the number (hidden in awards.css). The number and its
  // unit go in as one node, so it can say "1 VOTE" and "2 VOTES" (or "1 PT" and "5 PTS").
  const unit = (n) => (points ? (n === 1 ? 'PT' : 'PTS') : n === 1 ? 'VOTE' : 'VOTES')
  const entries = withRanks(rows.slice(0, 3), (r) => r.value).map((r) => ({
    id: r.id,
    name: r.name,
    rank: r.rank,
    value: (
      <>
        {r.value}
        <span className="tv-awards-unit">{unit(r.value)}</span>
      </>
    ),
    player: r.player,
  }))
  return (
    <motion.div
      className="tv-awards-podium-wrap"
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      <Podium entries={entries} showValues className={`tv-awards-podium ${points ? 'is-points' : 'is-votes'}`} />
    </motion.div>
  )
}

function YesView({ yes, u }) {
  const n = yes.length
  if (n === 0) {
    return (
      <div className="tv-awards-wait">
        <i className="status-dot-pulse" aria-hidden="true" />
        <p>Waiting for the first YES...</p>
      </div>
    )
  }
  const avatar = Math.round(u * (n <= 12 ? 7 : n <= 24 ? 5.6 : n <= 40 ? 4.6 : 3.8))
  const names = n <= 12
  return (
    <div className="tv-awards-yes">
      <div className="tv-awards-yes-count">
        <motion.strong
          key={n}
          initial={{ scale: 1.25, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.4, ease: EASE }}
        >
          {n}
        </motion.strong>
        <span>said YES</span>
      </div>
      <ul className="tv-awards-yes-list">
        <AnimatePresence>
          {yes.map((p) => (
            <motion.li
              key={p.id}
              className="tv-awards-yes-item"
              initial={{ opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.4 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            >
              <Avatar player={p} size={avatar} />
              {names && <span>{p.name}</span>}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  )
}

// ---------- live pie chart ----------
// A full pie drawn as one fat-stroked circle per slice (stroke-dasharray), so slices can animate
// smoothly as votes arrive or change. Top PIE_SLICES rows get their own slice, the rest are "Others".
const PIE_SLICES = 6
const PIE_COLORS = ['#E5484D', '#DDA83A', '#30A46C', '#3E8EF7', '#A855F7', '#F97316', '#6B7280']
const PIE_R = 25
const PIE_C = 2 * Math.PI * PIE_R

function pieSlices(rows) {
  const sorted = rows.filter((r) => r.value > 0)
  const top = sorted.slice(0, PIE_SLICES)
  const rest = sorted.slice(PIE_SLICES).reduce((sum, r) => sum + r.value, 0)
  const items = top.map((r, i) => ({ ...r, color: PIE_COLORS[i] }))
  if (rest > 0) items.push({ id: '__others', name: 'Others', player: null, value: rest, color: PIE_COLORS[6] })
  const total = items.reduce((sum, r) => sum + r.value, 0)
  let start = 0
  return {
    total,
    items: items.map((r) => {
      const len = total ? (r.value / total) * PIE_C : 0
      const slice = { ...r, len, start, pct: total ? Math.round((r.value / total) * 100) : 0 }
      start += len
      return slice
    }),
  }
}

function PieView({ rows, u, noun, empty, center }) {
  const { total, items } = pieSlices(rows)
  if (total === 0) {
    return (
      <div className="tv-awards-wait">
        <i className="status-dot-pulse" aria-hidden="true" />
        <p>{empty}</p>
      </div>
    )
  }
  const avatar = Math.round(u * 3.2)
  return (
    <div className="tv-awards-pie">
      <div className="tv-awards-pie-chart">
        <svg viewBox="0 0 100 100" role="img" aria-label="Live results pie chart">
          <g transform="rotate(-90 50 50)">
            {items.map((s) => (
              <motion.circle
                key={s.id}
                cx="50"
                cy="50"
                r={PIE_R}
                fill="none"
                stroke={s.color}
                strokeWidth={PIE_R * 2}
                initial={false}
                animate={{ strokeDasharray: `${s.len} ${PIE_C - s.len}`, strokeDashoffset: -s.start }}
                transition={{ duration: 0.8, ease: EASE }}
              />
            ))}
          </g>
        </svg>
        {center && <div className="tv-awards-pie-center">{center}</div>}
      </div>
      <ul className="tv-awards-pie-legend">
        <AnimatePresence mode="popLayout">
          {items.map((s, i) => (
            <motion.li
              key={s.id}
              layout="position"
              className={`tv-awards-pie-row ${i === 0 ? 'is-first' : ''}`}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 40 }}
              transition={{ duration: 0.45, ease: EASE, layout: { type: 'spring', stiffness: 240, damping: 30 } }}
            >
              <span className="tv-awards-pie-swatch" style={{ background: s.color }} />
              {s.player ? <Avatar player={s.player} size={avatar} /> : null}
              <strong>{s.name}</strong>
              <span className="tv-awards-pie-pct">{s.pct}%</span>
              <span className="tv-awards-pie-n">
                {s.value} {s.value === 1 ? noun.one : noun.many}
              </span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  )
}

function Message({ title, text }) {
  return (
    <div className="tv-center tv-awards-msg">
      <span className="tv-kicker">THE SESHMAS AWARDS</span>
      <h1 className="tv-title tv-title-xl">{title}</h1>
      {text && <p className="tv-desc">{text}</p>}
    </div>
  )
}

export default function TvAwards({ awards, players, size }) {
  const slideIndex = clampSlide(awards?.slide)
  const def = AWARD_SLIDES[slideIndex]
  const step = normalizeStep(slideIndex, awards?.step)
  const votes = awards?.votes
  const questRows = awards?.questRows
  const u = unitOf(size)

  const guestRows = useMemo(
    () => (def.type === 'guest' ? tallyGuestVotes(votes, def.key, players).map((r) => ({ ...r, value: r.votes })) : []),
    [def, votes, players],
  )
  const questRowsTotals = useMemo(
    () => (def.type === 'auto' ? questPointTotals(questRows, players).map((r) => ({ ...r, value: r.points })) : []),
    [def, questRows, players],
  )
  const stats = useMemo(() => (def.type === 'rating' ? ratingStats(votes, players) : null), [def, votes, players])
  const yes = useMemo(() => (def.type === 'yes' ? yesVoters(votes, players) : []), [def, votes, players])

  if (!awards || !awards.available || awards.status === 'idle') {
    return <Message title="Awards time" text="The SeshMas Awards are coming up." />
  }
  if (awards.status === 'ended') {
    return <Message title="That's a wrap" text="Thank you for voting. See you next year!" />
  }

  const rows = def.type === 'auto' ? questRowsTotals : guestRows
  const isQuest = def.type === 'auto'
  const showPodium = def.hasPodium && step === 'podium'

  let body
  if (def.type === 'rating') {
    const ratingRows = (stats?.histogram || []).map((n, i) => ({ id: `r${i + 1}`, name: `${i + 1} / 10`, player: null, value: n }))
      .sort((a, b) => b.value - a.value)
    body = (
      <PieView
        rows={ratingRows}
        u={u}
        noun={{ one: 'rating', many: 'ratings' }}
        empty="Waiting for the first ratings..."
        center={stats?.average != null ? <><strong>{stats.average.toFixed(1)}</strong><span>average</span></> : null}
      />
    )
  }
  else if (def.type === 'yes') body = <YesView yes={yes} u={u} />
  else if (showPodium) {
    body = <PodiumView rows={rows} points={isQuest} empty={isQuest ? 'No quest points yet' : 'No votes yet'} />
  } else {
    body = (
      <PieView
        rows={rows}
        u={u}
        noun={isQuest ? { one: 'quest point', many: 'quest points' } : { one: 'vote', many: 'votes' }}
        empty={isQuest ? 'No quest points yet' : 'Waiting for the first votes...'}
      />
    )
  }

  return (
    <div className="tv-awards">
      <div className="tv-awards-head">
        <div className="tv-awards-head-row">
          <span className="tv-kicker">THE SESHMAS AWARDS</span>
          <span className="tv-pill">
            {slideIndex + 1} of {AWARD_SLIDES.length}
          </span>
          {def.hasPodium && (
            <span className={`tv-pill ${showPodium ? '' : 'is-soft'}`}>{showPodium ? 'THE WINNERS' : 'LIVE RESULTS'}</span>
          )}
        </div>
        <h1 className="tv-awards-title">{def.title}</h1>
      </div>
      <AnimatePresence mode="wait">
        <motion.div
          key={`${def.key}-${showPodium ? 'podium' : 'bars'}`}
          className="tv-awards-stage"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -24 }}
          transition={{ duration: 0.35, ease: EASE }}
        >
          {body}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
