import { useCallback, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { fetchRounds } from './gameActions'

// Round history (game_rounds), newest first. Admin screens only.
export function useRounds() {
  const [rounds, setRounds] = useState([])
  const [loaded, setLoaded] = useState(false)

  const refetch = useCallback(async () => {
    const res = await fetchRounds(supabase)
    if (!res.error) setRounds(res.data)
    setLoaded(true)
  }, [])

  useLive(['game_rounds'], refetch)

  return { rounds, loaded }
}
