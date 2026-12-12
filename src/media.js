// Shared photo helpers: squeeze a picture down on the phone, then upload it to the public
// "party-media" bucket (selfies/<player id>.jpg now, quest photos next). Like the action
// modules, nothing here throws: every function hands back an `error` string (or null).

export const MEDIA_BUCKET = 'party-media'

// maxEdge = longest side in px, quality = first JPEG quality tried, maxBytes = size we aim for.
export const PHOTO_LIMITS = { maxEdge: 1600, quality: 0.8, maxBytes: 400 * 1024 }
export const SELFIE_LIMITS = { maxEdge: 400, quality: 0.8, maxBytes: 120 * 1024 }
export const THUMB_LIMITS = { maxEdge: 360, quality: 0.7, maxBytes: 60 * 1024 }

const MIN_QUALITY = 0.5
const QUALITY_STEP = 0.1
const SHRINK = 0.85
const SHRINK_ROUNDS = 3

export const ERR_UNREADABLE =
  'That photo could not be opened. If it is a HEIC or Live Photo, take it with the camera button instead or switch your camera format to Most Compatible (JPEG).'
const ERR_NOT_IMAGE = 'That file is not a picture. Please choose a photo.'
const ERR_EMPTY = 'That photo is empty. Please take or choose another one.'
const ERR_ENCODE = 'The photo could not be prepared for upload. Please try another one.'

// ---- data URL <-> Blob (no fetch: some in-app browsers block fetch on data: URLs) ----

export function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
      reader.onerror = () => resolve('')
      reader.readAsDataURL(blob)
    } catch {
      resolve('')
    }
  })
}

// Returns a Blob, or null when the string is not a usable data URL.
export function dataUrlToBlob(dataUrl) {
  try {
    if (typeof dataUrl !== 'string') return null
    const m = /^data:([^,]*?),(.*)$/s.exec(dataUrl)
    if (!m) return null
    const meta = m[1].split(';')
    const isBase64 = meta.includes('base64')
    const type = meta[0] || 'application/octet-stream'
    let bytes
    if (isBase64) {
      const bin = atob(m[2].replace(/\s/g, ''))
      bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    } else {
      const raw = m[2]
      const out = []
      for (let i = 0; i < raw.length; i++) {
        const c = raw.charCodeAt(i)
        if (c === 37 && i + 2 < raw.length && /^[0-9a-fA-F]{2}$/.test(raw.slice(i + 1, i + 3))) {
          out.push(parseInt(raw.slice(i + 1, i + 3), 16))
          i += 2
        } else if (c < 128) {
          out.push(c)
        } else {
          out.push(...new TextEncoder().encode(raw[i]))
        }
      }
      bytes = Uint8Array.from(out)
    }
    if (!bytes.length) return null
    return new Blob([bytes], { type })
  } catch {
    return null
  }
}

// ---- decoding ----

// A decoded picture: { source, width, height, release() } or null when the browser cannot open it.
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    // Newer browsers apply the photo's rotation tag by default; asking is harmless where it is
    // understood, and some older ones reject the options object, so retry without it.
    for (const opts of [{ imageOrientation: 'from-image' }, undefined]) {
      try {
        const bmp = opts ? await createImageBitmap(file, opts) : await createImageBitmap(file)
        if (bmp && bmp.width > 0 && bmp.height > 0) {
          return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close?.() }
        }
        bmp?.close?.()
      } catch {
        // try the next way
      }
    }
  }
  let url = ''
  try {
    url = URL.createObjectURL(file)
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('decode'))
      el.src = url
    })
    const width = img.naturalWidth || img.width
    const height = img.naturalHeight || img.height
    if (!(width > 0 && height > 0)) throw new Error('size')
    return { source: img, width, height, release: () => URL.revokeObjectURL(url) }
  } catch {
    try {
      if (url) URL.revokeObjectURL(url)
    } catch {
      // ignore
    }
    return null
  }
}

// ---- encoding ----

function canvasToBlob(canvas, quality) {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((b) => resolve(b || null), 'image/jpeg', quality)
        return
      }
      resolve(dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)))
    } catch {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL('image/jpeg', quality)))
      } catch {
        resolve(null)
      }
    }
  })
}

// Squeeze a picture (File/Blob) into a JPEG that fits `limits`.
// -> { blob, width, height, error }. On any problem: blob null and a message fit for the screen.
export async function compressImage(file, limits = PHOTO_LIMITS) {
  const fail = (error) => ({ blob: null, width: 0, height: 0, error })
  const { maxEdge, quality, maxBytes } = { ...PHOTO_LIMITS, ...limits }

  if (!file || typeof file !== 'object') return fail(ERR_EMPTY)
  if (file.size === 0) return fail(ERR_EMPTY)
  // some Android pickers leave the type empty, so only reject a type that is clearly not an image
  if (file.type && !/^image\//i.test(file.type)) return fail(ERR_NOT_IMAGE)

  let decoded = null
  let canvas = null
  try {
    decoded = await decode(file)
    if (!decoded) return fail(ERR_UNREADABLE)

    const longEdge = Math.max(decoded.width, decoded.height)
    let scale = Math.min(1, maxEdge / longEdge) // never upscale
    let best = null // { blob, width, height }

    canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) return fail(ERR_ENCODE)

    for (let round = 0; round <= SHRINK_ROUNDS; round++) {
      const w = Math.max(1, Math.round(decoded.width * scale))
      const h = Math.max(1, Math.round(decoded.height * scale))
      canvas.width = w
      canvas.height = h
      ctx.fillStyle = '#ffffff' // JPEG has no transparency
      ctx.fillRect(0, 0, w, h)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(decoded.source, 0, 0, w, h)

      for (let q = quality; q >= MIN_QUALITY - 1e-9; q -= QUALITY_STEP) {
        const blob = await canvasToBlob(canvas, Math.round(q * 100) / 100)
        if (!blob || !blob.size) continue
        if (!best || blob.size < best.blob.size) best = { blob, width: w, height: h }
        if (blob.size <= maxBytes) return { blob, width: w, height: h, error: null }
      }
      scale *= SHRINK
    }

    if (!best) return fail(ERR_ENCODE)
    return { blob: best.blob, width: best.width, height: best.height, error: null } // still a bit over, best we got
  } catch {
    return fail(ERR_UNREADABLE)
  } finally {
    try {
      decoded?.release()
    } catch {
      // ignore
    }
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}

// ---- upload ----

function withTimeout(promise, ms) {
  if (!(ms > 0)) return promise
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// Upload a Blob to the party-media bucket. -> { url, path, error }.
// `timeoutMs` (0 = none) gives up waiting; the upload may still finish in the background.
export async function uploadMedia(
  client,
  path,
  blob,
  { upsert = false, cacheControl = '31536000', contentType = 'image/jpeg', timeoutMs = 0 } = {},
) {
  try {
    if (!client?.storage?.from) return { url: '', path, error: 'Photo storage is not available.' }
    if (!blob) return { url: '', path, error: ERR_EMPTY }
    const bucket = client.storage.from(MEDIA_BUCKET)
    const res = await withTimeout(bucket.upload(path, blob, { upsert, cacheControl, contentType }), timeoutMs)
    if (res?.timedOut) return { url: '', path, error: 'The upload took too long. Check your connection and try again.' }
    if (res?.error) return { url: '', path, error: res.error.message || 'The upload failed. Please try again.' }
    const pub = bucket.getPublicUrl(path)
    const url = pub?.data?.publicUrl || ''
    if (!url) return { url: '', path, error: 'The photo was uploaded but its link could not be created.' }
    return { url, path, error: null }
  } catch (e) {
    return { url: '', path, error: e?.message || 'The upload failed. Please try again.' }
  }
}

export const selfiePath = (playerId) => `selfies/${playerId}.jpg`

// Upload a guest's selfie to selfies/<player id>.jpg, replacing the old one.
// `source` is a File/Blob (compressed to SELFIE_LIMITS first) or a data URL (the join draft's
// selfie is already 400px, so it is only converted). Pass `alreadyCompressed` to skip compressing
// a Blob that came out of compressImage. -> { url, error }
export async function uploadSelfie(client, playerId, source, { timeoutMs = 10000, alreadyCompressed = false } = {}) {
  try {
    if (!playerId) return { url: '', error: 'Missing guest.' }
    let blob = null
    if (typeof source === 'string') {
      blob = dataUrlToBlob(source)
      if (!blob) return { url: '', error: ERR_UNREADABLE }
    } else if (alreadyCompressed && source) {
      blob = source
    } else {
      const res = await compressImage(source, SELFIE_LIMITS)
      if (res.error) return { url: '', error: res.error }
      blob = res.blob
    }
    const up = await uploadMedia(client, selfiePath(playerId), blob, { upsert: true, timeoutMs })
    if (up.error) return { url: '', error: up.error }
    // the path never changes, so a version tag makes phones fetch the new picture, not a cached one
    const url = /^https?:/i.test(up.url) ? `${up.url}${up.url.includes('?') ? '&' : '?'}v=${Date.now()}` : up.url
    return { url, error: null }
  } catch (e) {
    return { url: '', error: e?.message || 'The photo could not be uploaded.' }
  }
}
