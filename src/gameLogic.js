// Pure helpers for the admin-run game rounds (no React, no network).

export const COUNTDOWN_MIN_S = 3
export const COUNTDOWN_MAX_S = 60
export const COUNTDOWN_DEFAULT_S = 10

export const clampCountdown = (n) => {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v)) return COUNTDOWN_DEFAULT_S
  return Math.min(COUNTDOWN_MAX_S, Math.max(COUNTDOWN_MIN_S, v))
}

// Uniform random integer in [0, max) from crypto.getRandomValues (rejection sampling, no modulo bias).
export function secureInt(max, cryptoObj = globalThis.crypto) {
  if (!Number.isInteger(max) || max <= 1) return 0
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure random numbers are not available in this browser.')
  }
  const range = 0x100000000
  const limit = range - (range % max)
  const buf = new Uint32Array(1)
  do {
    cryptoObj.getRandomValues(buf)
  } while (buf[0] >= limit)
  return buf[0] % max
}

// n distinct random picks from `ids` (partial Fisher-Yates). Returns a new array.
export function pickRandom(ids, n, randInt = secureInt) {
  const pool = [...new Set(ids || [])]
  const count = Math.max(0, Math.min(pool.length, Math.floor(Number(n) || 0)))
  for (let i = 0; i < count; i++) {
    const j = i + randInt(pool.length - i)
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count)
}

// Round-end draw: when a round ends, this many members of the losing team are drawn (everyone if
// the team is smaller). Every member can be drawn. Someone who ticked "I don't drink" at sign-up
// takes a shot of vinegar instead of drinking.
export const DEFAULT_DRAW = 2

export const defaultDrawCount = (memberCount) => Math.max(1, Math.min(DEFAULT_DRAW, Math.floor(Number(memberCount)) || 0))

// What a drawn player has to do: 'vinegar' for guests who don't drink, otherwise 'drink'.
export const penaltyOf = (player) => (player?.no_drink ? 'vinegar' : 'drink')

export const PENALTY_LABEL = { drink: 'Drink', vinegar: 'Vinegar shot' }

// Milliseconds left in a countdown, given the server-corrected "now".
export function countdownRemainingMs(state, serverNowMs) {
  if (!state || state.status !== 'countdown' || !state.started_at) return 0
  const end = Date.parse(state.started_at) + (Number(state.countdown_s) || COUNTDOWN_DEFAULT_S) * 1000
  if (!Number.isFinite(end)) return 0
  return Math.max(0, end - serverNowMs)
}

export const STATUS_LABEL = {
  idle: 'Lobby',
  countdown: 'Countdown',
  live: 'Live',
  results: 'Results',
}
