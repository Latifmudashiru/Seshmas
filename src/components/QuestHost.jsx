import { useEffect, useRef, useState } from 'react'
import QuestCard from './QuestCard'
import { QuestResultNote, QuestSnapNote } from './QuestNotes'
import { IconQuest } from './QuestIcons'
import { describeResult, fmtClock } from './QuestHelpers'

const RESULT_SHOW_MS = 4000 // a result toast closes by itself after this long
const RESULT_STALE_MS = 15000 // a result older than this is not worth showing any more

const isFresh = (result) => !!result && Date.now() - (Number(result.at) || 0) <= RESULT_STALE_MS

// Everything quest-shaped the guest sees on top of the app: the quest card, the pill it shrinks to,
// the "quest done" toast and the "you got snapped" notice.
//
//   quests   the useQuests() result
//   players  everybody at the party (names and photos)
//   playerId this guest
//   team     this guest's team object (name) or null
//   hidden   render nothing (a game round is on); the camera is released too
//   calm     a quiz is live: the card shrinks to the pill once, and new offers stay a pill
//   lifted   a full-width banner sits above the tab bar: lift the pill clear of it
export default function QuestHost({ quests, players, playerId, team, hidden = false, calm = false, lifted = false }) {
  const active = quests?.active || null
  const activeId = active?.id || null
  const offered = active?.status === 'offered'
  const hasActive = !!active
  const result = quests?.lastResult || null
  const clearResult = quests?.clearResult
  const isCalm = !!calm

  // ---- card or pill ----
  // A new quest starts open (a pill while a quiz is live); no quest resets it. State that follows a
  // prop is adjusted while rendering, so there is no extra render with the wrong value.
  const [minimised, setMinimised] = useState(isCalm)
  const [seenId, setSeenId] = useState(activeId)
  if (seenId !== activeId) {
    setSeenId(activeId)
    setMinimised(activeId ? isCalm : false)
  }
  // a quiz went live: tuck the card away once
  const [seenCalm, setSeenCalm] = useState(isCalm)
  if (seenCalm !== isCalm) {
    setSeenCalm(isCalm)
    if (isCalm) setMinimised(true)
  }

  // one light buzz for a new offer (not for a quest that was already there when the app opened)
  const latest = useRef({ offered, hidden })
  useEffect(() => {
    latest.current = { offered, hidden }
  })
  const buzzedFor = useRef(activeId)
  useEffect(() => {
    if (buzzedFor.current === activeId) return
    buzzedFor.current = activeId
    if (!activeId || !latest.current.offered || latest.current.hidden) return
    try {
      navigator.vibrate?.([120, 60, 120])
    } catch {
      // no vibration on this device
    }
  }, [activeId])

  // ---- the result toast ----
  // Each result is judged once, the first time it could be shown: worth telling and not stale.
  const info = describeResult(result, { playerId, team, players })
  const [verdict, setVerdict] = useState({ result: null, ok: false })
  const canJudge = !!result && !hidden && !hasActive
  let judged = verdict
  if (canJudge && verdict.result !== result) {
    judged = { result, ok: !!info && isFresh(result) }
    setVerdict(judged)
  }
  const showResult = canJudge && judged.result === result && judged.ok
  const dropResult = canJudge && !showResult // nothing to say, or too old: clear it silently

  useEffect(() => {
    if (dropResult) clearResult?.()
  }, [dropResult, clearResult])

  useEffect(() => {
    if (!showResult) return undefined
    const id = setTimeout(() => clearResult?.(), RESULT_SHOW_MS)
    return () => clearTimeout(id)
  }, [showResult, result, clearResult])

  if (!quests?.available || hidden) return null

  if (active) {
    if (!minimised) {
      return <QuestCard key={activeId} quests={quests} players={players} playerId={playerId} onMinimise={() => setMinimised(true)} />
    }
    const urgent = quests.secondsLeft != null && quests.secondsLeft <= 30
    return (
      <div className={`quest-pill-wrap ${lifted ? 'is-lifted' : ''}`}>
        <button
          type="button"
          className={`quest-pill ${offered ? 'is-offer' : ''} ${urgent ? 'is-urgent' : ''}`}
          onClick={() => setMinimised(false)}
          aria-label={`Open quest: ${active.label || 'Quest'}, ${fmtClock(quests.secondsLeft)} left`}
        >
          <IconQuest size={18} />
          <span className="quest-pill-label">{active.label || 'Quest'}</span>
          <span className="quest-pill-time">{fmtClock(quests.secondsLeft)}</span>
        </button>
      </div>
    )
  }

  if (showResult) return <QuestResultNote info={info} onDismiss={() => clearResult?.()} />

  // one "you got snapped" notice at a time, never over a quiz
  const snap = !isCalm && !result && quests.snaps?.length ? quests.snaps[0] : null
  if (snap) {
    const photo = (quests.photos || []).find((p) => p.assignment_id === snap.id) || null
    return <QuestSnapNote snap={snap} photo={photo} onDismiss={() => quests.dismissSnap(snap.id)} />
  }
  return null
}
