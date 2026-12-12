// Plain helpers for the quest pop-up (no components here, so this file stays hot-reload friendly).
import { myPointsFor, teamPointsFor } from '../questCatalogue'

// mm:ss for a number of seconds (null while there is no clock yet)
export function fmtClock(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '--:--'
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const timeOf = (iso) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : null
}

// The time window the countdown bar drains over: offered -> expires, accepted -> deadline.
export function questWindow(active) {
  if (!active) return null
  if (active.status === 'offered') {
    const start = timeOf(active.offered_at)
    const end = timeOf(active.expires_at)
    return start != null && end != null && end > start ? { start, end } : null
  }
  const end = timeOf(active.deadline_at)
  if (end == null) return null
  let start = timeOf(active.accepted_at)
  if (start == null) start = end - (Number(active.time_limit_s) > 0 ? Number(active.time_limit_s) : 600) * 1000
  return end > start ? { start, end } : null
}

// What to tell the guest when a quest ends. Returns null when there is nothing to say (the guest
// skipped it themself, or the quest was cancelled).
export function describeResult(lastResult, { playerId, team, players }) {
  const a = lastResult?.assignment
  if (!a) return null
  switch (lastResult.status) {
    case 'completed': {
      const mine = myPointsFor(a, playerId)
      const teamPts = teamPointsFor(a)
      return {
        tone: 'good',
        title: mine > 0 ? `+${mine} quest points` : 'Quest done',
        detail: teamPts > 0 && team?.name ? `+${teamPts} for ${team.name}` : null,
      }
    }
    case 'expired':
      return { tone: 'sad', title: a.accepted_at ? "Time's up" : 'That quest has gone', detail: null }
    case 'skipped': {
      if (!a.skipped_by || a.skipped_by === playerId) return null
      const name = (players || []).find((p) => p.id === a.skipped_by)?.name || 'Someone'
      return { tone: 'sad', title: `${name} skipped this one.`, detail: null }
    }
    default:
      return null
  }
}
