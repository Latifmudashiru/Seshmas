import { useCallback, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'

// Individual points: the `scores` rows. Only the quiz writes them. Admin screens and the TV
// display read them to build the individual quiz leaderboard.
export function useScores() {
  const [rows, setRows] = useState([])

  const refetch = useCallback(async () => {
    const res = await supabase.from('scores').select('player_id, points')
    if (!res.error) setRows(res.data || [])
  }, [])

  useLive(['scores'], refetch)

  return rows
}
