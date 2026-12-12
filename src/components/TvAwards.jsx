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

const BAR_ROWS = 5
const EASE = [0.16, 1, 0.3, 1]

// the same unit tv.css calls --u (1% of the width on 16:9), in pixels, for the avatar sizes
function unitOf(size) {
  const w = Number(size?.w) || 1920
  const h = Number(size?.h) || 1080
  return Math.min(w / 100, h * 0.017778)
}

// rows: [{ id, name, player, value }] best first
function BarsView({ rows, u, noun, empty, total }) {
  const top = withRanks(rows.slice(0, BAR_ROWS), (r) => r.value)
  const max = Math.max(1, ...top.map((r) => r.value))
  const avatar = Math.round(u * 3.6)
  if (rows.length === 0) {
    return (
      <div className="tv-awards-wait">
        <i className="status-dot-pulse" aria-hidden="true" />
        <p>{empty}</p>
      </div>
    )
  }
  return (
    <>
      <ul className="tv-awards-bars">
        <AnimatePresence mode="popLayout">
          {top.map((r) => (
            <motion.li
              key={r.id}
              layout="position"
              className={`tv-awards-bar ${r.rank === 1 ? 'is-first' : ''}`}
              initial={{ opacity: 0, x: -50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50 }}
              transition={{ duration: 0.45, ease: EASE, layout: { type: 'spring', stiffness: 240, damping: 30 } }}
            >
              <span className="tv-awards-rank">{r.rank}</span>
              <Avatar player={r.player} size={avatar} />
              <div className="tv-awards-bar-main">
                <div className="tv-awards-bar-head">
                  <strong>{r.name}</strong>
                  <motion.span
                    key={r.value}
                    className="tv-awards-bar-value"
                    initial={{ scale: 1.35 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: 0.35, ease: EASE }}
                  >
                    {r.value}
                  </motion.span>
                </div>
                <div className="tv-awards-bar-track">
                  <motion.span
                    className="tv-awards-bar-fill"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
                    transition={{ duration: 0.8, ease: EASE }}
                  />
                </div>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <p className="tv-awards-total">
        {total} {total === 1 ? noun.one : noun.many} so far
      </p>
    </>
  )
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

function RatingView({ stats }) {
  const { average, count, histogram } = stats
  if (average == null) {
    return (
      <div className="tv-awards-wait">
        <i className="status-dot-pulse" aria-hidden="true" />
        <p>Waiting for the first ratings...</p>
      </div>
    )
  }
  const peak = Math.max(1, ...histogram)
  return (
    <div className="tv-awards-rating">
      <div className="tv-awards-score" aria-label={`Average ${average.toFixed(1)} out of 10`}>
        <motion.strong
          key={average.toFixed(1)}
          initial={{ scale: 1.12, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.4, ease: EASE }}
        >
          {average.toFixed(1)}
        </motion.strong>
        <span>/ 10</span>
      </div>
      <p className="tv-awards-total">
        {count} {count === 1 ? 'rating' : 'ratings'} so far
      </p>
      <div className="tv-awards-histo" aria-hidden="true">
        {histogram.map((n, i) => (
          <div className="tv-awards-histo-col" key={i}>
            <span className="tv-awards-histo-n">{n || ''}</span>
            <div className="tv-awards-histo-track">
              <motion.span
                className="tv-awards-histo-fill"
                initial={{ height: 0 }}
                animate={{ height: n ? `${Math.max(4, (n / peak) * 100)}%` : 0 }}
                transition={{ duration: 0.7, ease: EASE }}
              />
            </div>
            <span className="tv-awards-histo-label">{i + 1}</span>
          </div>
        ))}
      </div>
    </div>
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
  const total = rows.reduce((sum, r) => sum + r.value, 0)
  const showPodium = def.hasPodium && step === 'podium'

  let body
  if (def.type === 'rating') body = <RatingView stats={stats} />
  else if (def.type === 'yes') body = <YesView yes={yes} u={u} />
  else if (showPodium) {
    body = <PodiumView rows={rows} points={isQuest} empty={isQuest ? 'No quest points yet' : 'No votes yet'} />
  } else {
    body = (
      <BarsView
        rows={rows}
        u={u}
        total={total}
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
