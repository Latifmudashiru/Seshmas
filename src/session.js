// Remembers who is logged in on this device, so a refresh (or closing and reopening the tab)
// goes straight back into the party. Saved in localStorage AND a long-lived cookie: some phone
// browsers / in-app browsers (Instagram, Snapchat QR scanners) lose one but keep the other.

const KEY = 'seshmas_player_id'
const NAME_KEY = 'seshmas_player_name'
const MAX_AGE = 60 * 60 * 24 * 365 // 1 year

function readCookie(k) {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)'))
    return m ? decodeURIComponent(m[1]) : null
  } catch {
    return null
  }
}

function writeCookie(k, v) {
  try {
    document.cookie = v == null
      ? `${k}=; path=/; max-age=0; SameSite=Lax`
      : `${k}=${encodeURIComponent(v)}; path=/; max-age=${MAX_AGE}; SameSite=Lax`
  } catch {
    // ignore
  }
}

function readLocal(k) {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}

function writeLocal(k, v) {
  try {
    if (v == null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    // ignore (private mode / blocked storage) - the cookie still has it
  }
}

export function loadSession() {
  const id = readLocal(KEY) || readCookie(KEY)
  const name = readLocal(NAME_KEY) || readCookie(NAME_KEY)
  // Heal whichever copy went missing.
  if (id) saveSession(id, name)
  return { id, name }
}

export function saveSession(id, name) {
  writeLocal(KEY, id)
  writeCookie(KEY, id)
  if (name) {
    writeLocal(NAME_KEY, name)
    writeCookie(NAME_KEY, name)
  }
}

export function clearSession() {
  for (const k of [KEY, NAME_KEY]) {
    writeLocal(k, null)
    writeCookie(k, null)
  }
  clearJoinDraft()
  clearMe()
}

// ---- half-finished join flow (code entered, on login / sign-up) ----
const DRAFT_KEY = 'seshmas_join_draft'

export function loadJoinDraft() {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_KEY)) || null
  } catch {
    return null
  }
}

export function saveJoinDraft(draft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Probably the selfie blew the quota - keep everything else.
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, selfie: null }))
    } catch {
      // ignore
    }
  }
}

export function clearJoinDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // ignore
  }
}

// The logged-in guest's own profile row (name, Instagram, photo), so My QR and the header can
// show it instantly after a refresh instead of waiting for the guest list to download.
const ME_KEY = 'seshmas_me'

export function loadMe(id) {
  try {
    const row = JSON.parse(localStorage.getItem(ME_KEY) || 'null')
    return row && row.id === id ? row : null
  } catch {
    return null
  }
}

export function saveMe(row) {
  if (!row?.id) return
  try {
    localStorage.setItem(ME_KEY, JSON.stringify(row))
  } catch {
    // photo too big for storage: keep the rest
    try {
      localStorage.setItem(ME_KEY, JSON.stringify({ ...row, photo: null, avatar_url: null }))
    } catch {
      /* storage unavailable */
    }
  }
}

export function clearMe() {
  writeLocal(ME_KEY, null)
}
