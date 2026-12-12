import { useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { loadSession, saveMe } from './session'
import { fetchPlayers } from './playerColumns'

// Everyone who joined, in name order. No points here: team points come from useTeams (team_scores)
// and individual Kahoot Sesh points from useScores (scores).
// Last list fetched, shared by every screen: a screen that opens later (My QR, Guests, a profile)
// shows it instantly and refreshes in the background instead of waiting on a fresh download.
let cache = null

export function usePlayers() {
  const [players, setPlayers] = useState(() => cache || [])
  const [loaded, setLoaded] = useState(() => cache !== null)

  const live = useLive(['players'], async () => {
    const p = await fetchPlayers(supabase)
    if (p.error && cache) return // keep what we have rather than blanking the screen
    cache = [...(p.data || [])].sort((a, b) => String(a.name).localeCompare(String(b.name)))
    // remember this device's own row so it shows instantly next time
    const myId = loadSession().id
    const mine = myId ? cache.find((x) => x.id === myId) : null
    if (mine) saveMe(mine)
    setPlayers(cache)
    setLoaded(true)
  })

  return { players, loaded, live }
}
