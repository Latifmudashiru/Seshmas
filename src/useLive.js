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
    // Refetch on every (re)subscribe: covers changes made while connecting, and anything missed
    // while the socket was down (phone asleep, network blip).
    channel.subscribe((status) => {
      setLive(status === 'SUBSCRIBED')
      if (status === 'SUBSCRIBED') schedule()
    })
    // Phones suspend the tab when locked; catch up as soon as it's visible / back online.
    const wake = () => {
      if (document.visibilityState === 'visible') schedule()
    }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', wake)
    window.addEventListener('online', wake)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', wake)
      window.removeEventListener('online', wake)
      supabase.removeChannel(channel)
    }
    // run once on mount; refetch/tables are stable for our callers
  }, [])

  return live
}
