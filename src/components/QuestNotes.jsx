import Avatar from './Avatar'

// A short toast for the end of a quest. Tap to dismiss; the host closes it after a few seconds.
export function QuestResultNote({ info, onDismiss }) {
  return (
    <div className="quest-note-wrap">
      <button type="button" className={`quest-result is-${info.tone}`} onClick={onDismiss} role="status">
        <span className="quest-result-title">{info.title}</span>
        {info.detail && <span className="quest-result-detail">{info.detail}</span>}
      </button>
    </div>
  )
}

// "You got snapped by <name>": the target of a sneaky pic finds out afterwards.
export function QuestSnapNote({ snap, photo, onDismiss }) {
  return (
    <div className="quest-note-wrap">
      <div className="quest-snap luxury-card" role="status">
        <Avatar player={snap.by || { name: snap.byName }} size={48} />
        <div className="quest-snap-text">
          <strong>You got snapped by {snap.byName}</strong>
          <span>Smile next time!</span>
        </div>
        {photo && <img className="quest-snap-photo" src={photo.thumb_url || photo.url} alt="The sneaky photo" loading="lazy" />}
        <button type="button" className="btn-luxury-outline quest-snap-ok" onClick={onDismiss}>
          OK
        </button>
      </div>
    </div>
  )
}
