// Turns ranked data into the `entries` the Podium component takes.
// Ranking is standard competition ranking (1, 1, 3). The podium LAYOUT stays stable: the first
// entry is always the centre block, the second the left one, the third the right one, even on a tie.

const competitionRanks = (values) => values.map((v, i) => values.findIndex((x) => x === v) + 1 || i + 1)

// Top 3 individuals of one quiz run (output of quizStandings, already sorted). Players with 0
// points are not on the podium.
export function playerPodiumEntries(standings) {
  return (standings || [])
    .filter((s) => s.points > 0)
    .slice(0, 3)
    .map((s) => ({
      id: s.player_id,
      name: s.name,
      player: s.player || { id: s.player_id, name: s.name },
      value: s.points,
      rank: s.rank,
    }))
}

// Top 3 teams by team points. `any` is true when at least one team has points (otherwise show an
// empty state instead of a podium of zeros).
export function teamPodiumEntries(teams) {
  const sorted = [...(teams || [])].sort(
    (a, b) => b.totalPoints - a.totalPoints || String(a.name).localeCompare(String(b.name)),
  )
  const ranks = competitionRanks(sorted.map((t) => t.totalPoints))
  const entries = sorted.slice(0, 3).map((t, i) => ({
    id: t.id,
    name: t.name,
    color: t.color,
    symbol: t.symbol,
    value: t.totalPoints,
    rank: ranks[i],
  }))
  return { entries, any: sorted.some((t) => t.totalPoints > 0) }
}
