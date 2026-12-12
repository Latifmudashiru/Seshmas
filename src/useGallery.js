import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { fetchGalleryPhotos, setPhotoHidden } from './galleryActions'
import { sameRows } from './galleryLogic'

const POLL_MISSING_MS = 20000 // table not there yet: look again soon, the feature appears once it exists
const POLL_MS = 90000 // safety net when realtime silently drops

// The quest photos for the TV and the admin list. Never used on guest phones (egress).
// It has its own realtime channel so a missing table cannot disturb any other subscription.
// available: false while the table is missing (the feature hides instead of crashing).
export function useGallery({ includeHidden = false } = {}) {
  const [rows, setRows] = useState([])
  const [available, setAvailable] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const rowsRef = useRef([])
  const everLoaded = useRef(false)
  const seq = useRef({ issued: 0, applied: 0 })
  const pendingHidden = useRef(new Map()) // id -> hidden value of a write that is still in flight

  const commit = useCallback((next) => {
    rowsRef.current = next
    setRows(next)
  }, [])

  const load = useCallback(async () => {
    const mine = ++seq.current.issued
    const res = await fetchGalleryPhotos(supabase)
    if (mine < seq.current.applied) return // a newer response already landed
    seq.current.applied = mine
    setLoaded(true)
    if (res.error) {
      // a network blip after we already had the photos: keep showing them, the next refetch recovers
      if (everLoaded.current) return
      setAvailable(false)
      return
    }
    everLoaded.current = true
    const pending = pendingHidden.current
    const next = pending.size ? res.photos.map((r) => (pending.has(r.id) ? { ...r, hidden: pending.get(r.id) } : r)) : res.photos
    if (!sameRows(rowsRef.current, next)) commit(next)
    setAvailable(true)
  }, [commit])

  const live = useLive(['quest_photos'], load)

  useEffect(() => {
    const id = setInterval(load, available ? POLL_MS : POLL_MISSING_MS)
    return () => clearInterval(id)
  }, [available, load])

  const photos = useMemo(() => (includeHidden ? rows : rows.filter((p) => !p.hidden)), [rows, includeHidden])

  // Optimistic: the list changes at once, and goes back if the write fails.
  const setHidden = useCallback(
    async (id, hidden) => {
      const row = rowsRef.current.find((r) => r.id === id)
      if (!row) return { error: 'That photo is no longer there.' }
      const want = !!hidden
      const was = !!row.hidden
      pendingHidden.current.set(id, want)
      commit(rowsRef.current.map((r) => (r.id === id ? { ...r, hidden: want } : r)))
      const res = await setPhotoHidden(supabase, id, want)
      pendingHidden.current.delete(id)
      if (res.error) {
        commit(rowsRef.current.map((r) => (r.id === id ? { ...r, hidden: was } : r)))
        return { error: res.error }
      }
      return { error: null }
    },
    [commit],
  )

  return { available, loaded, photos, live, refresh: load, setHidden }
}
