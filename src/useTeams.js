import { useState, useCallback, useMemo } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { INITIAL_TEAMS } from './mockData'
import { shuffleTeams as runShuffleTeams, assignUnassigned as runAssignUnassigned } from './teamShuffle'

export function useTeams(playerId) {
  const [teams, setTeams] = useState(INITIAL_TEAMS)
  const [players, setPlayers] = useState([])
  const [scores, setScores] = useState([])
  const [loaded, setLoaded] = useState(false)

  const refetch = useCallback(async () => {
    const [tRes, pRes, sRes] = await Promise.all([
      supabase.from('teams').select('*'),
      supabase.from('players').select('*'),
      supabase.from('scores').select('*'),
    ])

    const teamData = (tRes.data && tRes.data.length > 0) ? tRes.data : INITIAL_TEAMS

    setTeams(teamData)
    setPlayers(pRes.data || [])
    setScores(sRes.data || [])
    setLoaded(true)
  }, [])

  useLive(['teams', 'players', 'scores'], refetch)

  // Current player
  const me = useMemo(() => players.find((p) => p.id === playerId) || null, [players, playerId])
  const myTeamId = me?.team_id || null

  // Player totals map
  const playerScores = useMemo(() => {
    const map = {}
    for (const s of scores) {
      map[s.player_id] = (map[s.player_id] || 0) + s.points
    }
    return map
  }, [scores])

  // Enhanced teams with members, scores, and drinker info
  const enrichedTeams = useMemo(() => {
    return teams.map((team) => {
      const members = players
        .filter((p) => p.team_id === team.id)
        .map((p) => ({
          ...p,
          points: playerScores[p.id] || 0,
          isDrinker: team.drinker_id === p.id,
        }))
        .sort((a, b) => b.points - a.points)

      const totalPoints = members.reduce((sum, m) => sum + m.points, 0)
      const maxMembers = team.max_members || 6
      const isFull = members.length >= maxMembers
      const isMyTeam = team.id === myTeamId
      const drinker = members.find((m) => m.id === team.drinker_id) || null

      return {
        ...team,
        members,
        memberCount: members.length,
        maxMembers,
        isFull,
        isMyTeam,
        totalPoints,
        drinker,
      }
    }).sort((a, b) => b.totalPoints - a.totalPoints)
  }, [teams, players, playerScores, myTeamId])

  // Players with no team (late joiners), oldest first
  const unassigned = useMemo(() => {
    const teamIds = new Set(teams.map((t) => t.id))
    return players
      .filter((p) => !p.team_id || !teamIds.has(p.team_id))
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
  }, [teams, players])

  // Host actions (the host UI is gated client-side by useHost)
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

  // Claim a shot forfeit (+2 points back)
  const claimForfeitShot = useCallback(
    async (roundLabel = 'Game Round') => {
      if (!playerId) return { error: 'Not joined' }
      const { error } = await supabase.from('scores').insert({
        player_id: playerId,
        points: 2,
        note: `Forfeit Shot · ${roundLabel}`,
      })
      return { error }
    },
    [playerId],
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
    claimForfeitShot,
  }
}
