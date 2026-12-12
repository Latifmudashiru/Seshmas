import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import AwardsVote from './AwardsVote'
import { AWARD_QUESTIONS, answeredCount } from '../awardsData'

// Phone side of the awards show. Mount it once inside the shell (not in the game lock) with
//   const awards = useAwards({ playerId })
//   <AwardsHost awards={awards} players={players} playerId={playerId} />
// While the awards are open it floats a banner above the tab bar and opens the voting sheet by
// itself ONCE per show (a reload does not open it again). It shows nothing when the awards are
// unavailable or not open, except that a sheet the guest already has open stays up so it can say
// "Voting is closed. Thank you!".
//   autoOpen  default true. Pass false (the shell passes !isAdmin) where the sheet must never open
//             by itself, e.g. on the admin's phone, where it would land on top of the admin panel they
//             are running the show from. The banner still shows and opens the sheet on tap.

const SEEN_PREFIX = 'seshmas_awards_opened_'
const AUTO_OPEN_DELAY_MS = 700

export default function AwardsHost({ awards, players, playerId, autoOpen = true }) {
  const [open, setOpen] = useState(false)
  const show = !!(awards && awards.available && awards.isOpen)
  const startedAt = awards?.state?.started_at || 'now'
  // fallback for browsers where sessionStorage is blocked (private mode): once per page load
  const openedRef = useRef(new Set())

  // a moment after the banner has slid in, open the sheet once for this show
  useEffect(() => {
    if (!show || !autoOpen) return undefined
    const t = setTimeout(() => {
      if (openedRef.current.has(startedAt)) return
      openedRef.current.add(startedAt)
      let seen = false
      try {
        seen = !!window.sessionStorage.getItem(SEEN_PREFIX + startedAt)
        window.sessionStorage.setItem(SEEN_PREFIX + startedAt, '1')
      } catch {
        // storage blocked: the in-memory set above still stops a second automatic open
      }
      if (!seen) setOpen(true)
    }, AUTO_OPEN_DELAY_MS)
    return () => clearTimeout(t)
  }, [show, startedAt, autoOpen])

  if (!awards || !awards.available) return null

  const total = AWARD_QUESTIONS.length
  const done = answeredCount(awards.myVotes)

  return (
    <>
      <AnimatePresence>
        {show && !open && (
          <motion.div
            key="awards-banner"
            className="awards-banner"
            role="status"
            initial={{ opacity: 0, y: 40, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          >
            <i className="status-dot-pulse awards-banner-dot" aria-hidden="true" />
            <div className="awards-banner-text">
              <strong>The SeshMas Awards are open</strong>
              <span>
                {done} of {total} answered
              </span>
            </div>
            <button type="button" className="awards-banner-btn" onClick={() => setOpen(true)}>
              Vote now
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {open && <AwardsVote key="awards-sheet" awards={awards} players={players} playerId={playerId} onClose={() => setOpen(false)} />}
      </AnimatePresence>
    </>
  )
}
