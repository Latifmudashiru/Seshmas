import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// A bulk write fires one realtime event per row on real Supabase; coalesce each burst into one refetch.
const COALESCE_MS = 150

// Calls `refetch` now and whenever any of `tables` changes. Returns true once the channel is SUBSCRIBED.
export function useLive(tables, refetch) {
  const [live, setLive] = useState(false)

  useEffect(() => {
    refetch()
    let timer = null
    const schedule = () => {
      if (timer) return
      timer = setTimeout(() => { timer = null; refetch() }, COALESCE_MS)
    }
    let channel = supabase.channel('seshmas-' + tables.join('-') + '-' + Math.random().toString(36).slice(2))
    for (const table of tables) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => schedule())
    }
    channel.subscribe((status) => setLive(status === 'SUBSCRIBED'))
    return () => {
      clearTimeout(timer)
      supabase.removeChannel(channel)
    }
    // run once on mount; refetch/tables are stable for our callers
  }, [])

  return live
}
