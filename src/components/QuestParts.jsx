import Avatar from './Avatar'
import { myPointsFor } from '../questCatalogue'
import { fmtClock, questWindow } from './QuestHelpers'

// A server-synced countdown: mm:ss and a bar that drains. `nowMs` is the server clock from the hook.
export function QuestClock({ active, secondsLeft, nowMs, label }) {
  const win = questWindow(active)
  const pct = win ? Math.min(1, Math.max(0, (win.end - nowMs) / (win.end - win.start))) : 0
  const urgent = secondsLeft != null && secondsLeft <= 30
  return (
    <div className={`quest-clock ${urgent ? 'is-urgent' : ''}`}>
      <div className="quest-clock-row">
        <span className="quest-clock-label">{label}</span>
        <span className="quest-clock-time" role="timer">
          {fmtClock(secondsLeft)}
        </span>
      </div>
      <div className="quest-clock-bar" aria-hidden="true">
        <i style={{ width: `${(pct * 100).toFixed(1)}%` }} />
      </div>
    </div>
  )
}

// Points for this guest, and in game time the team points as well.
export function QuestPoints({ active, playerId }) {
  const mine = myPointsFor(active, playerId)
  const showTeam = active.phase === 'game' && !!active.team_id
  const flat = showTeam ? Number(active.team_points) || 0 : 0
  const each = showTeam ? Number(active.team_points_per_photo) || 0 : 0
  return (
    <div className="quest-chips">
      <span className="quest-chip">+{mine} points</span>
      {flat > 0 && <span className="quest-chip is-team">+{flat} team</span>}
      {each > 0 && <span className="quest-chip is-team">+{each} team per photo</span>}
    </div>
  )
}

// The other guest on a duo quest, or the sneaky-pic target. Nothing for a solo quest.
export function QuestWho({ view }) {
  if (!view) return null
  const sneaky = view.role === 'owner' && !view.isDuo && !!view.other
  if (!view.isDuo && !sneaky) return null
  const player = view.other || { name: view.otherName }
  return (
    <div className="quest-who">
      <Avatar player={player} size={48} />
      <p className="quest-who-text">
        {view.isDuo ? (
          <>
            Together with <strong>{view.otherName}</strong>
          </>
        ) : (
          <>
            Your target: <strong>{view.otherName}</strong>. They do not know.
          </>
        )}
      </p>
    </div>
  )
}
