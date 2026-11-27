import { useState, useCallback, useMemo } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { shuffleTeams as runShuffleTeams, assignUnassigned as runAssignUnassigned, orderTeams } from './teamShuffle'

export function useTeams(playerId) {
  const [teams, setTeams] = useState([])
  const [players, setPlayers] = useState([])
  const [teamScores, setTeamScores] = useState([])
  const [loaded, setLoaded] = useState(false)

  const refetch = useCallback(async () => {
    const [tRes, pRes, tsRes] = await Promise.all([
      supabase.from('teams').select('*'),
      supabase.from('players').select('*'),
      supabase.from('team_scores').select('team_id, points'),
    ])

    const teamData = tRes.data || []

    setTeams(teamData)
    setPlayers(pRes.data || [])
    setTeamScores(tsRes.data || []) // empty if PART 5 has not been run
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
          isDrinker: team.drinker_id === p.id,
        }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))

      const totalPoints = teamTotals[team.id] || 0
      const isMyTeam = team.id === myTeamId
      const drinker = members.find((m) => m.id === team.drinker_id) || null

      return {
        ...team,
        members,
        memberCount: members.length,
        isMyTeam,
        totalPoints,
        drinker,
      }
    })
    // Stable team order (never by points) so the order can't leak the standings to guests.
    // Admin screens sort by totalPoints themselves.
    return orderTeams(enriched)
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
    async (teamId, targetPlayerId) => {
      const { error } = await supabase
        .from('teams')
        .update({ drinker_id: targetPlayerId })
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
