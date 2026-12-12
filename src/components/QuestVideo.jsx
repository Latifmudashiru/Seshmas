import { useCallback, useEffect, useRef, useState } from 'react'
import { IconFlipCamera, IconVideoCam } from './QuestIcons'
import { fmtClock } from './QuestHelpers'

const MIN_S = 3 // "Finish" works after this long
const MAX_S = 15 // and it finishes by itself here
const STARTUP_MS = 6000 // a stream that never starts playing counts as "camera not available"

function stopStream(stream) {
  try {
    stream?.getTracks?.().forEach((t) => t.stop())
  } catch {
    // already stopped
  }
}

// The in-app "record a clip" step. Nothing is ever recorded, uploaded or kept: the camera is only
// shown live as proof of fun, and finishing just closes it and reports "done".
//
// Render prop: children({ preview, controls }) so the card can put the preview in its scrolling
// body and the buttons in its fixed footer.
export default function QuestVideo({ onDone, busy = false, children }) {
  const [mode, setMode] = useState('idle') // 'idle' | 'on' | 'unavailable'
  const [facing, setFacing] = useState('environment')
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)

  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const tokenRef = useRef(0) // bumps whenever a camera request is replaced or cancelled
  const startedRef = useRef(null)
  const playingRef = useRef(false)
  const startupRef = useRef(null)
  const doneRef = useRef(false)
  const onDoneRef = useRef(onDone)
  const mountedRef = useRef(true)

  useEffect(() => {
    onDoneRef.current = onDone
  }, [onDone])

  // turn the camera off (every track) and forget the stream
  const stopCamera = useCallback(() => {
    tokenRef.current += 1
    clearTimeout(startupRef.current)
    stopStream(streamRef.current)
    streamRef.current = null
    playingRef.current = false
    const v = videoRef.current
    if (v) {
      try {
        v.pause?.()
        v.srcObject = null
      } catch {
        // the element is going away
      }
    }
  }, [])

  const openCamera = useCallback(
    async (face) => {
      stopCamera() // the old stream first, then ask for the new one
      const token = tokenRef.current
      doneRef.current = false
      setPlaying(false)
      setFacing(face)
      const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : null
      if (!md || typeof md.getUserMedia !== 'function') {
        setMode('unavailable')
        return
      }
      setMode('on')
      try {
        const stream = await md.getUserMedia({ video: { facingMode: face }, audio: false })
        if (token !== tokenRef.current || !mountedRef.current) {
          stopStream(stream) // minimised, flipped again or gone while the prompt was open
          return
        }
        streamRef.current = stream
        const v = videoRef.current
        if (v) {
          v.srcObject = stream
          const p = v.play?.()
          if (p && typeof p.catch === 'function') p.catch(() => {})
        }
        startupRef.current = setTimeout(() => {
          if (token !== tokenRef.current || playingRef.current) return
          stopCamera()
          setMode('unavailable')
        }, STARTUP_MS)
      } catch {
        if (token === tokenRef.current && mountedRef.current) {
          stopCamera()
          setMode('unavailable')
        }
      }
    },
    [stopCamera],
  )

  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    stopCamera()
    setPlaying(false)
    setMode('idle')
    startedRef.current = null
    onDoneRef.current?.()
  }, [stopCamera])
  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  }, [finish])

  // the timer starts when the picture is really moving
  const handlePlaying = () => {
    clearTimeout(startupRef.current)
    playingRef.current = true
    if (startedRef.current == null) startedRef.current = Date.now()
    setPlaying(true)
  }

  useEffect(() => {
    if (!playing) return undefined
    const tick = () => {
      const s = (Date.now() - startedRef.current) / 1000
      setElapsed(s)
      if (s >= MAX_S) finishRef.current()
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [playing])

  // stop the camera when the page is hidden (another app, locked phone) and when this unmounts
  useEffect(() => {
    mountedRef.current = true
    const off = () => {
      stopCamera()
      setPlaying(false)
      setMode((m) => (m === 'on' ? 'idle' : m))
      startedRef.current = null
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') off()
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', off)
    return () => {
      mountedRef.current = false
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', off)
      stopCamera()
    }
  }, [stopCamera])

  const secs = Math.min(MAX_S, Math.floor(elapsed))
  const canFinish = mode === 'on' && playing && elapsed >= MIN_S && !busy

  const preview = (
    <div className="quest-cam-wrap">
      {mode === 'on' ? (
        <div className="quest-cam">
          <video ref={videoRef} playsInline muted autoPlay onPlaying={handlePlaying} />
          {playing ? (
            <span className="quest-rec" role="status">
              <i aria-hidden="true" /> REC {fmtClock(secs)} / {fmtClock(MAX_S)}
            </span>
          ) : (
            <span className="quest-cam-wait">Starting the camera...</span>
          )}
        </div>
      ) : mode === 'unavailable' ? (
        <p className="quest-note" role="status">
          The camera is not available here. Do it for real, then tap Done.
        </p>
      ) : (
        <div className="quest-cam-idle">
          <IconVideoCam size={40} />
          <span>Tap Start recording when you are ready.</span>
        </div>
      )}
      <p className="quest-fineprint">Nothing is saved.</p>
    </div>
  )

  const controls =
    mode === 'unavailable' ? (
      <button type="button" className="btn-luxury-gold quest-btn" onClick={finish} disabled={busy}>
        {busy ? 'Saving...' : 'Done'}
      </button>
    ) : mode === 'on' ? (
      <div className="quest-btn-row">
        <button type="button" className="btn-luxury-outline quest-btn quest-btn-side" onClick={() => openCamera(facing === 'user' ? 'environment' : 'user')} disabled={busy}>
          <IconFlipCamera size={18} />
          <span>Flip camera</span>
        </button>
        <button type="button" className="btn-luxury-gold quest-btn" onClick={finish} disabled={!canFinish}>
          {busy ? 'Saving...' : 'Finish'}
        </button>
      </div>
    ) : (
      <button type="button" className="btn-luxury-gold quest-btn" onClick={() => openCamera(facing)} disabled={busy}>
        <IconVideoCam size={20} />
        <span>Start recording</span>
      </button>
    )

  return children({ preview, controls })
}
