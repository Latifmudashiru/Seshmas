import { useState } from 'react'

// Deterministic solid avatar: the player id hashes to one colour from a small palette, the name gives the initials.
function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  const first = Array.from(parts[0])[0]
  const second = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : ''
  return (first + second).toUpperCase()
}

// Solid, muted colours that pop on the dark red/black wash and hold white initials at AA contrast.
const PALETTE = ['#1f7a6d', '#3b6fb0', '#7a4fa8', '#a63c78', '#a8661a', '#5b7f2e', '#1f6f8b', '#b0405a']

function colour(id = '') {
  return PALETTE[hash(String(id)) % PALETTE.length]
}

export default function Avatar({ player, size = 44, className = '' }) {
  const name = player?.name || ''
  // avatar_url is a link to the stored selfie; `photo` is the old base64 copy some rows still carry
  const [failed, setFailed] = useState([])
  const photo = [player?.avatar_url, player?.photo].find((u) => u && !failed.includes(u)) || null

  if (photo) {
    return (
      <span
        className={`avatar avatar-has-photo ${className}`.trim()}
        style={{
          '--size': `${size}px`,
          width: `${size}px`,
          height: `${size}px`,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          borderRadius: '50%',
          overflow: 'hidden',
          border: '1.5px solid rgba(221, 168, 58, 0.65)',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.5)',
          flexShrink: 0,
          background: 'rgba(0, 0, 0, 0.4)',
        }}
        aria-hidden="true"
      >
        <img
          src={photo}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setFailed((f) => (f.includes(photo) ? f : [...f, photo]))}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      </span>
    )
  }

  if (!name.trim()) {
    return (
      <span
        className={`avatar avatar-loading ${className}`.trim()}
        style={{ '--size': `${size}px` }}
        aria-hidden="true"
      />
    )
  }

  return (
    <span
      className={`avatar ${className}`.trim()}
      style={{ '--size': `${size}px`, background: colour(player?.id) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  )
}
