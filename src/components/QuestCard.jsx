import { useEffect, useId, useMemo, useRef, useState } from 'react'
import GuestPicker from './GuestPicker'
import QuestVideo from './QuestVideo'
import { QuestClock, QuestPoints, QuestWho } from './QuestParts'
import { IconCamera, IconCheck, IconLemon, IconShot } from './Icons'
import { IconChevronDown, IconImages } from './QuestIcons'

// The full-screen-ish quest card: slides up over the app, holds the offer ("Let's go" / "Skip")
// and then the step that finishes the quest (photo, video, shot, done, pick).
export default function QuestCard({ quests, players, playerId, onMinimise }) {
  const { active, view, actions, busy, lastError } = quests
  const titleId = useId()
  const cardRef = useRef(null)

  // keyboard and screen-reader focus lands on the card; the page behind stops scrolling
  useEffect(() => {
    const el = cardRef.current
    try {
      el?.focus({ preventScroll: true })
    } catch {
      // focus is only a nicety
    }
    let prev = ''
    try {
      prev = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    } catch {
      // ignore
    }
    return () => {
      try {
        document.body.style.overflow = prev
      } catch {
        // ignore
      }
    }
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onMinimise()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onMinimise])

  if (!active || !view) return null
  const offered = active.status === 'offered'

  // every action starts by clearing the last error
  const run = (fn) => {
    quests.clearError()
    return fn()
  }

  const partnerIn =
    !offered && active.accepted_by && active.accepted_by !== playerId
      ? players?.find((p) => p.id === active.accepted_by)?.name || view.otherName
      : null

  const info = (
    <>
      <div className="quest-top">
        <span className="quest-label">{active.label || 'Quest'}</span>
        <QuestPoints active={active} playerId={playerId} />
      </div>
      <h2 id={titleId} className={`quest-title ${!offered && active.kind === 'shot' ? 'is-shout' : ''}`}>
        {view.title}
      </h2>
      {view.instructions && <p className="quest-text">{view.instructions}</p>}
      <QuestWho view={view} />
      {partnerIn && <p className="quest-in">{partnerIn} is in.</p>}
    </>
  )

  const error = lastError ? (
    <div className="quest-error" role="alert">
      {lastError}
    </div>
  ) : null

  const clock = (
    <QuestClock
      active={active}
      secondsLeft={quests.secondsLeft}
      nowMs={quests.nowMs}
      label={offered ? 'Time to say yes' : 'Time left'}
    />
  )

  const skipLink = (
    <button type="button" className="quest-link" onClick={() => run(actions.skip)} disabled={busy}>
      Skip this quest
    </button>
  )

  let content
  if (offered) {
    content = (
      <>
        <div className="quest-body">
          {info}
          {clock}
          {error}
        </div>
        <div className="quest-foot">
          <button type="button" className="btn-luxury-gold quest-btn" onClick={() => run(actions.accept)} disabled={busy}>
            {busy ? 'One moment...' : "Let's go"}
          </button>
          <button type="button" className="btn-luxury-outline quest-btn" onClick={() => run(actions.skip)} disabled={busy}>
            Skip
          </button>
        </div>
      </>
    )
  } else if (active.kind === 'photo') {
    content = <QuestPhotoStep key={active.id} {...{ info, clock, error, skipLink, quests, run }} />
  } else if (active.kind === 'video') {
    content = (
      <QuestVideo onDone={() => run(() => actions.complete())} busy={busy}>
        {({ preview, controls }) => (
          <>
            <div className="quest-body">
              {info}
              {clock}
              {preview}
              {error}
            </div>
            <div className="quest-foot">
              {controls}
              {skipLink}
            </div>
          </>
        )}
      </QuestVideo>
    )
  } else if (active.kind === 'pick') {
    content = <QuestPickStep key={active.id} {...{ info, clock, error, skipLink, quests, players, playerId, run }} />
  } else {
    // 'shot' and 'done': a big Done button
    const isShot = active.kind === 'shot'
    content = (
      <>
        <div className="quest-body">
          {isShot && (
            <div className={`quest-shot-icon ${view.lemon ? 'is-lemon' : ''}`}>
              {view.lemon ? <IconLemon size={64} /> : <IconShot size={64} />}
            </div>
          )}
          {info}
          {clock}
          {error}
        </div>
        <div className="quest-foot">
          <button type="button" className="btn-luxury-gold quest-btn quest-btn-big" onClick={() => run(() => actions.complete())} disabled={busy}>
            <IconCheck size={22} />
            <span>{busy ? 'Saving...' : 'Done'}</span>
          </button>
          {skipLink}
        </div>
      </>
    )
  }

  return (
    <div className="quest-layer">
      <div className="quest-backdrop" aria-hidden="true" />
      <section
        ref={cardRef}
        className={`quest-card ${offered ? 'is-offer' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="quest-head">
          <span className="quest-head-tag">{offered ? 'New quest' : 'Your quest'}</span>
          <button type="button" className="quest-hide" onClick={onMinimise}>
            <IconChevronDown size={18} />
            <span>Hide for now</span>
          </button>
        </header>
        {content}
      </section>
    </div>
  )
}

// ---- photo ----

function QuestPhotoStep({ info, clock, error, skipLink, quests, run }) {
  const { active, actions, busy } = quests
  const max = Math.max(1, Number(active.max_photos) || 1)
  const count = Math.max(0, Number(active.photo_count) || 0)
  const multi = max > 1
  const full = count >= max
  const mine = useMemo(() => quests.photos.filter((p) => p.assignment_id === active.id), [quests.photos, active.id])

  const onPick = (e) => {
    const input = e.target
    const file = input.files?.[0]
    input.value = '' // so the same picture can be chosen again
    if (!file) return
    run(() => actions.addPhoto(file))
  }

  const off = busy || full
  return (
    <>
      <div className="quest-body">
        {info}
        {clock}
        {multi && (
          <div className="quest-count" aria-live="polite">
            <strong>
              {count} of {max}
            </strong>
            <span> photos</span>
          </div>
        )}
        {multi && mine.length > 0 && (
          <ul className="quest-thumbs">
            {mine.map((p) => (
              <li key={p.id}>
                <img src={p.thumb_url || p.url} alt="" loading="lazy" />
              </li>
            ))}
          </ul>
        )}
        {error}
      </div>
      <div className="quest-foot">
        <label className={`btn-luxury-gold quest-btn quest-file ${off ? 'is-disabled' : ''}`}>
          <IconCamera size={20} />
          <span>{busy ? 'Uploading...' : 'Take photo'}</span>
          <input type="file" accept="image/*" capture="environment" onChange={onPick} disabled={off} className="quest-file-input" />
        </label>
        <div className="quest-btn-row">
          <label className={`btn-luxury-outline quest-btn quest-file ${off ? 'is-disabled' : ''}`}>
            <IconImages size={18} />
            <span>Choose from library</span>
            <input type="file" accept="image/*" onChange={onPick} disabled={off} className="quest-file-input" />
          </label>
          {multi && count >= 1 && (
            <button type="button" className="btn-luxury-outline quest-btn quest-btn-side" onClick={() => run(() => actions.complete())} disabled={busy}>
              <IconCheck size={18} />
              <span>Done</span>
            </button>
          )}
        </div>
        {skipLink}
      </div>
    </>
  )
}

// ---- pick a guest ----

function QuestPickStep({ info, clock, error, skipLink, quests, players, playerId, run }) {
  const { actions, busy } = quests
  const [picked, setPicked] = useState(null)
  return (
    <>
      <div className="quest-body">
        {info}
        {clock}
        <div className="quest-pick">
          <GuestPicker
            players={players}
            value={picked}
            onChange={setPicked}
            excludeIds={[playerId]}
            placeholder="Search guests"
            emptyText="No guests found"
            maxHeight="min(300px, 36dvh)"
          />
        </div>
        {error}
      </div>
      <div className="quest-foot">
        <button type="button" className="btn-luxury-gold quest-btn quest-btn-big" onClick={() => run(() => actions.complete({ pickedPlayerId: picked }))} disabled={busy || !picked}>
          <IconCheck size={22} />
          <span>{busy ? 'Saving...' : 'Done'}</span>
        </button>
        {skipLink}
      </div>
    </>
  )
}
