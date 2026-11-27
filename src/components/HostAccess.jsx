import { useState } from 'react'
import { useHost } from '../useHost'
import { IconKey } from './Icons'

// Sits above the Sign Out action on My QR. Guests type the secret host code to
// unlock host controls on this device; hosts get a shortcut and an exit option.
export default function HostAccess({ onOpenHost }) {
  const { isHost, configured, demoCode, enter, exit } = useHost()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')

  function close() {
    setOpen(false)
    setCode('')
    setError('')
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!code.trim()) {
      setError('Enter the host code.')
    } else if (enter(code)) {
      close()
    } else {
      setError("That host code isn't right.")
    }
  }

  function handleExit() {
    if (window.confirm('Exit host mode on this device?')) exit()
  }

  if (isHost) {
    return (
      <div className="host-access-card luxury-card">
        <span className="brand-presents-text">HOST MODE</span>
        <p className="host-access-title">Host mode is on for this device</p>
        <div className="host-access-actions">
          <button type="button" className="btn-luxury-gold" onClick={onOpenHost}>
            Open host controls
          </button>
          <button type="button" className="btn-luxury-outline host-btn-block" onClick={handleExit}>
            Exit host mode
          </button>
        </div>
      </div>
    )
  }

  if (!open) {
    return (
      <p className="center footer-action host-access-toggle-wrap">
        <button type="button" className="link" onClick={() => setOpen(true)}>
          <IconKey size={16} /> Host access
        </button>
      </p>
    )
  }

  return (
    <form className="host-access-card luxury-card" onSubmit={handleSubmit}>
      {!configured ? (
        <>
          <span className="host-access-label">Host code</span>
          <p className="host-access-note">Host mode isn't set up on this deployment (VITE_HOST_CODE).</p>
          <button type="button" className="btn-luxury-outline host-btn-block" onClick={close}>
            Close
          </button>
        </>
      ) : (
        <>
          <label className="host-access-label" htmlFor="host-code-input">
            Host code
          </label>
          <div className="host-access-field">
            <input
              id="host-code-input"
              className="party-code-input"
              value={code}
              onChange={(e) => {
                setError('')
                setCode(e.target.value)
              }}
              placeholder="ENTER HOST CODE"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'host-code-error' : undefined}
              autoFocus
            />

            {demoCode && (
              <button
                type="button"
                className="demo-code-pill"
                onClick={() => {
                  setError('')
                  setCode(demoCode)
                }}
              >
                Fill Demo: <strong>{demoCode}</strong>
              </button>
            )}
          </div>

          {error && (
            <div id="host-code-error" className="join-error-banner" role="alert">
              {error}
            </div>
          )}

          <div className="host-access-actions">
            <button type="submit" className="btn-luxury-gold">
              Unlock host controls
            </button>
            <button type="button" className="btn-luxury-outline host-btn-block" onClick={close}>
              Cancel
            </button>
          </div>
        </>
      )}
    </form>
  )
}
