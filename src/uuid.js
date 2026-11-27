// RFC 4122 version 4 UUID.
//
// Why not just call crypto.randomUUID()? It only exists in "secure contexts" (https or localhost).
// Phones that open the dev server over plain http://192.168.x.x do NOT have it, so calling it
// directly throws there. We use it when available and fall back to getRandomValues / Math.random.
export function uuid() {
  try {
    const c = globalThis.crypto
    if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  } catch {
    // fall through to the manual versions below
  }

  const bytes = new Uint8Array(16)
  let filled = false
  try {
    const c = globalThis.crypto
    if (c && typeof c.getRandomValues === 'function') {
      c.getRandomValues(bytes)
      filled = true
    }
  } catch {
    // fall through to Math.random
  }
  if (!filled) {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40 // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant 10xx
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
  return (
    hex.slice(0, 4).join('') + '-' +
    hex.slice(4, 6).join('') + '-' +
    hex.slice(6, 8).join('') + '-' +
    hex.slice(8, 10).join('') + '-' +
    hex.slice(10, 16).join('')
  )
}
