import { useState, useCallback, useMemo } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { shuffleTeams as runShuffleTeams, assignUnassigned as runAssignUnassigned, orderTeams } from './teamShuffle'
import { TEAM_SYMBOLS, symbolColor } from './teamActions'

// Every team shows the colour of its badge. Teams made before badges existed get a stable stand-in
// badge (from the id) that no other team has.
function withSymbols(teams) {
  const used = new Set(teams.map((t) => t.symbol).filter((s) => TEAM_SYMBOLS.includes(s)))
  return teams.map((t) => {
    if (TEAM_SYMBOLS.includes(t.symbol)) return { ...t, color: symbolColor(t.symbol) }
    let h = 0
    for (const ch of String(t.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    let symbol = TEAM_SYMBOLS[h % TEAM_SYMBOLS.length]
    for (let i = 0; i < TEAM_SYMBOLS.length && used.has(symbol); i++) symbol = TEAM_SYMBOLS[(h + i + 1) % TEAM_SYMBOLS.length]
    used.add(symbol)
    return { ...t, symbol, color: symbolColor(symbol) }
  })
}

// Shared last-fetched data so screens that mount later render straight away (see usePlayers).
let cache = null

export function useTeams(playerId) {
  const [teams, setTeams] = useState(() => cache?.teams || [])
  const [players, setPlayers] = useState(() => cache?.players || [])
  const [teamScores, setTeamScores] = useState(() => cache?.teamScores || [])
  const [loaded, setLoaded] = useState(() => cache !== null)

  const refetch = useCallback(async () => {
    const [tRes, pRes, tsRes] = await Promise.all([
      supabase.from('teams').select('*'),
      supabase.from('players').select('*'),
      supabase.from('team_scores').select('team_id, points'),
    ])

    if ((tRes.error || pRes.error) && cache) return // keep the last good data on a failed refresh
    const teamData = tRes.data || []
    cache = { teams: teamData, players: pRes.data || [], teamScores: tsRes.data || [] }

    setTeams(teamData)
    setPlayers(cache.players)
    setTeamScores(cache.teamScores) // empty if PART 5 has not been run
    setLoaded(true)
  }, [])

  useLive(['teams', 'players', 'team_scores'], refetch)

  // Current player
  const me = useMemo(() => players.find((p) => p.id === playerId) || null, [players, playerId])
  const myTeamId = me?.team_id || null

  // Points belong to teams only: a team's total is the sum of its team_scores rows
  // (round wins, quiz answers, admin adjustments).
  const teamTotals = useMemo(() => {
    const map = {}
    for (const s of teamScores) map[s.team_id] = (map[s.team_id] || 0) + s.points
    return map
  }, [teamScores])

  // Enhanced teams with members, scores, and drinker info
  const enrichedTeams = useMemo(() => {
    const enriched = teams.map((team) => {
      const members = players
        .filter((p) => p.team_id === team.id)
        .map((p) => ({
          ...p,
          isDrinker: team.drinker_id === p.id || team.drinker2_id === p.id,
        }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))

      const totalPoints = teamTotals[team.id] || 0
      const isMyTeam = team.id === myTeamId
      const drinkers = [team.drinker_id, team.drinker2_id]
        .map((id) => members.find((m) => m.id === id))
        .filter(Boolean)
      const drinker = drinkers[0] || null
      const drinkerNames = drinkers.map((d) => d.name).join(' & ')

      return {
        ...team,
        members,
        memberCount: members.length,
        isMyTeam,
        totalPoints,
        drinker,
        drinkers,
        drinkerNames,
      }
    })
    // Stable team order (never by points) so the order can't leak the standings to guests.
    // Admin screens sort by totalPoints themselves.
    return withSymbols(orderTeams(enriched))
  }, [teams, players, teamTotals, myTeamId])

  // Players with no team (late joiners), oldest first
  const unassigned = useMemo(() => {
    const teamIds = new Set(teams.map((t) => t.id))
    return players
      .filter((p) => !p.team_id || !teamIds.has(p.team_id))
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
  }, [teams, players])

  // Admin actions (the admin UI is gated client-side by players.is_admin)
  const shuffleTeams = useCallback(() => runShuffleTeams(supabase), [])
  const assignUnassigned = useCallback(() => runAssignUnassigned(supabase), [])

  // Designate dedicated drinker
  const setDedicatedDrinker = useCallback(
    async (teamId, targetPlayerId, slot = 1) => {
      const { error } = await supabase
        .from('teams')
        .update({ [slot === 2 ? 'drinker2_id' : 'drinker_id']: targetPlayerId })
        .eq('id', teamId)
      return { error }
    },
    [],
  )

  return {
    teams: enrichedTeams,
    myTeam: enrichedTeams.find((t) => t.isMyTeam) || null,
    me,
    loaded,
    unassigned,
    playerCount: players.length,
    teamsReady: teams.length > 0,
    shuffleTeams,
    assignUnassigned,
    setDedicatedDrinker,
  }
}
