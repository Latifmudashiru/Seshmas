import { useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'

// Everyone who joined, in name order. There are no individual points: points belong to teams
// (see useTeams), so there is no ranking here.
export function usePlayers() {
  const [players, setPlayers] = useState([])
  const [loaded, setLoaded] = useState(false)

  const live = useLive(['players'], async () => {
    const p = await supabase.from('players').select('*')
    setPlayers([...(p.data || [])].sort((a, b) => String(a.name).localeCompare(String(b.name))))
    setLoaded(true)
  })

  return { players, loaded, live }
}
