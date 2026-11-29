import { TEAM_SYMBOLS } from '../teamActions'

// A team's badge (public/teams/<symbol>.webp), shown just before its name everywhere the team
// appears. Keys match TEAM_SYMBOLS and what is stored in teams.symbol.
export default function TeamSymbol({ team, className = '', ring = false }) {
  const key = team?.symbol
  if (!key || !TEAM_SYMBOLS.includes(key)) return null
  return (
    <img
      className={`team-symbol ${className}`}
      src={`/teams/${key}.webp`}
      style={ring && team.color ? { color: team.color } : undefined}
      alt=""
      aria-hidden="true"
      draggable="false"
      decoding="async"
    />
  )
}
