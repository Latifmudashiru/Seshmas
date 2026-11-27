// Host mode is a client-side convenience only: the code ships in the JS bundle and the database
// policies are wide open, so anyone determined can act as host. Before going public, back it
// with real auth + RLS (e.g. a hosts table / Supabase Auth role) and move privileged writes
// (shuffle, quiz control, awarding) into RPCs/policies.

const env = import.meta.env ?? {}

// Same rule as supabase.js: no Supabase env vars means the offline demo.
const DEMO = !(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY)

export const DEMO_HOST_CODE = 'HOSTMAS'
// On a real deployment there is NO default code: set VITE_HOST_CODE or host mode stays locked.
export const HOST_CODE = String(env.VITE_HOST_CODE || (DEMO ? DEMO_HOST_CODE : '')).trim()
export const HOST_CODE_IS_DEMO_DEFAULT = DEMO && !String(env.VITE_HOST_CODE || '').trim()
export const HOST_STORAGE_KEY = 'seshmas_host'
export const HOST_EVENT = 'seshmas-host-change'

export function isHostCode(input, code = HOST_CODE) {
  if (!code) return false
  return String(input ?? '').trim().toLowerCase() === String(code).trim().toLowerCase()
}

// Real deployments: localStorage (the flag lives on the device, as intended).
// Demo mode: sessionStorage (per tab). Demo mode fakes several phones with several tabs of ONE
// browser, and tabs share localStorage, so a localStorage flag would turn every tab into a host.
function store() {
  try {
    return (DEMO ? globalThis.sessionStorage : globalThis.localStorage) || null
  } catch {
    return null
  }
}

export function getIsHost() {
  try {
    return store()?.getItem(HOST_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function announce() {
  try {
    if (typeof window !== 'undefined' && window.dispatchEvent && typeof Event === 'function') {
      window.dispatchEvent(new Event(HOST_EVENT))
    }
  } catch {
    // ignore
  }
}

export function enterHostMode(input) {
  if (!isHostCode(input)) return false
  try {
    store()?.setItem(HOST_STORAGE_KEY, '1')
  } catch {
    // ignore (private mode etc.)
  }
  announce()
  return getIsHost()
}

export function exitHostMode() {
  try {
    store()?.removeItem(HOST_STORAGE_KEY)
  } catch {
    // ignore
  }
  announce()
}

export function subscribeHost(cb) {
  if (typeof window === 'undefined' || !window.addEventListener) return () => {}
  window.addEventListener(HOST_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(HOST_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}
