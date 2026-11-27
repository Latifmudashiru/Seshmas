import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'

// Admin accounts are ordinary players with players.is_admin = true. There is no PIN: logging in
// with an admin's username makes you that admin. The flag is read live, so promoting or demoting
// someone from the Guests section takes effect on their phone straight away.
//
// Security caveat: the database policies are wide open (draft), so this only hides the admin UI.
// Before going public, back it with real auth + RLS and move privileged writes into RPCs.
export function useAdmin(playerId) {
  const [isAdmin, setIsAdmin] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const idRef = useRef(playerId)
  useEffect(() => {
    idRef.current = playerId
  }, [playerId])

  const refetch = useCallback(async () => {
    const id = idRef.current
    if (!id) {
      setIsAdmin(false)
      setLoaded(true)
      return
    }
    // explicit columns: player rows hold big base64 selfies we don't need here
    const { data, error } = await supabase.from('players').select('id,is_admin').eq('id', id).maybeSingle()
    if (!error) setIsAdmin(!!data?.is_admin)
    setLoaded(true)
  }, [])

  useLive(['players'], refetch)

  return { isAdmin, loaded }
}
