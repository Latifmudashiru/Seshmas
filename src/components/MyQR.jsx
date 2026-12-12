import { useState } from 'react'
import TeamSymbol from './TeamSymbol'
import { QRCodeSVG } from 'qrcode.react'
import { usePlayers } from '../usePlayers'
import Avatar from './Avatar'
import PhotoDrive from './PhotoDrive'
import { IconLogout, IconEdit, IconInstagram, IconExternal, IconCamera } from './Icons'
import { supabase } from '../supabase'
import { normalizeHandle } from '../socials'
import { loadMe } from '../session'
import { compressImage, blobToDataUrl, uploadSelfie, SELFIE_LIMITS } from '../media'

export default function MyQR({ playerId, onLeave, teamsState, quests }) {
  const { players } = usePlayers()
  // fall back to this device's saved copy until the live list arrives, so nothing flashes empty
  const me = players.find((p) => p.id === playerId) || loadMe(playerId)
  const myTeam = teamsState?.myTeam

  const meName = me?.name || ''
  const meInstagram = (me?.instagram || '').replace(/^@+/, '')

  const [isEditing, setIsEditing] = useState(false)
  // start pre-filled with what is saved, so a guest only changes the field they want
  const [form, setForm] = useState({ name: meName, instagram: meInstagram })
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [saveError, setSaveError] = useState('')
  // profile photo: 'idle' | 'uploading' | 'done' | 'error'; newAvatar shows the new picture straight away
  const [photo, setPhoto] = useState({ status: 'idle', error: '' })
  const [newAvatar, setNewAvatar] = useState(null)

  // Re-sync the form when the saved name / instagram change. Compare primitive values, not `me`:
  // usePlayers builds fresh row objects on every render, so an effect keyed on [me] reset the
  // form (and re-rendered) on every render, wiping whatever the guest was typing.
  const [synced, setSynced] = useState({ name: meName, instagram: meInstagram })
  if (synced.name !== meName || synced.instagram !== meInstagram) {
    setSynced({ name: meName, instagram: meInstagram })
    setForm({ name: meName, instagram: meInstagram })
  }

  async function handleSave(e) {
    e.preventDefault()
    if (!form.name.trim()) return

    setSaving(true)
    setSaveError('')
    const { error } = await supabase
      .from('players')
      .update({
        name: form.name.trim(),
        instagram: normalizeHandle(form.instagram) || null,
      })
      .eq('id', playerId)

    setSaving(false)
    if (error) {
      setSaveError(error.message || 'Could not save your pass. Try again.')
      return
    }
    setSaveSuccess(true)
    setIsEditing(false)
    setTimeout(() => setSaveSuccess(false), 2500)
  }

  // Change photo: shrink the picked picture, store it as the guest's selfie file and save its link.
  // If storage is unavailable the small picture itself is kept instead, so the photo still changes.
  async function handlePhotoPick(e) {
    const input = e.target
    const file = input.files?.[0]
    input.value = '' // the same file can be chosen again
    if (!file) return

    setPhoto({ status: 'uploading', error: '' })
    const { blob, error: pickErr } = await compressImage(file, SELFIE_LIMITS)
    if (pickErr) {
      setPhoto({ status: 'error', error: pickErr })
      return
    }
    const dataUrl = await blobToDataUrl(blob)
    if (!dataUrl) {
      setPhoto({ status: 'error', error: 'That photo could not be read. Please try another one.' })
      return
    }

    let avatar = dataUrl
    try {
      const up = await uploadSelfie(supabase, playerId, blob, { alreadyCompressed: true })
      if (!up.error && up.url) avatar = up.url
    } catch {
      // keep the data URL
    }

    const { error } = await supabase.from('players').update({ avatar_url: avatar }).eq('id', playerId)
    if (error) {
      setPhoto({ status: 'error', error: error.message || 'Could not save your photo. Try again.' })
      return
    }
    setNewAvatar(avatar)
    setPhoto({ status: 'done', error: '' })
  }

  const cleanIg = (me?.instagram || form.instagram || '').replace(/^@+/, '').trim()
  const igUrl = cleanIg ? `https://www.instagram.com/${cleanIg}/?hl=en` : null
  const qrTarget = igUrl || `${window.location.origin}/?p=${playerId}`

  // quest points and this guest's own quest photos (only once quests exist at the party)
  const showQuests = !!quests?.available && (quests.phase !== 'off' || quests.assignments.length > 0)
  const questPhotos = showQuests ? quests.photos : []
  const questsDone = quests?.completedCount || 0

  return (
    <section className="screen">
      <header className="screen-head">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 className="screen-title-serif">My Instagram Pass</h1>
          <button
            type="button"
            className="btn-luxury-outline"
            style={{ fontSize: '12px', padding: '6px 14px' }}
            aria-expanded={isEditing}
            onClick={() => {
              // opening (or cancelling) always shows the saved values, never a blank or stale form
              setForm({ name: meName, instagram: meInstagram })
              setSaveError('')
              setPhoto({ status: 'idle', error: '' })
              setIsEditing(!isEditing)
            }}
          >
            <IconEdit size={13} />
            <span>{isEditing ? 'Cancel' : 'Edit'}</span>
          </button>
        </div>
        <p>Let guests scan to follow your Instagram instantly at SeshMas.</p>
      </header>

      {saveSuccess && (
        <div className="profile-save-banner">
          Instagram pass updated successfully.
        </div>
      )}

      {/* Main VIP Instagram Pass Card */}
      <div className="vip-pass-card luxury-card">
        {/* SeshMas logo top left, title beside it; the guest's photo is down in the ROLE box */}
        <div className="vip-pass-header vip-pass-header-logo">
          <img className="vip-pass-logo" src="/icon-512.png" alt="SeshMas" width="44" height="44" />
          <div className="vip-pass-user" style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span className="brand-presents-text" style={{ fontSize: '9px', letterSpacing: '0.24em', color: 'var(--gold)' }}>
              PGLA PRESENTS
            </span>
            <span className="logo" style={{ fontSize: '24px', lineHeight: 1.1, color: 'var(--gold-light)' }}>
              SeshMas
            </span>
          </div>
        </div>

        {/* QR Code Container */}
        <div className="vip-qr-container">
          {/* whose pass this is, right on top of the code so a screenshot always shows it */}
          <div className="vip-pass-holder">
            <span className="vip-pass-holder-label">PASS HOLDER</span>
            <span className="vip-pass-holder-name">{meName || 'Guest'}</span>
          </div>
          <div className="vip-qr-frame">
            <QRCodeSVG
              value={qrTarget}
              size={210}
              marginSize={0}
              fgColor="#0A0506"
              bgColor="#FFF8F0"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
          </div>

          {/* Instagram Handle Pill */}
          {cleanIg ? (
            <a
              href={igUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="vip-instagram-pill"
            >
              <IconInstagram size={18} />
              <span>@{cleanIg}</span>
              <IconExternal size={14} />
            </a>
          ) : (
            <button
              type="button"
              className="vip-instagram-pill add"
              onClick={() => {
                setForm({ name: meName, instagram: meInstagram })
                setIsEditing(true)
              }}
            >
              <IconInstagram size={18} />
              <span>Tap to Add Your Instagram</span>
            </button>
          )}

          <p className="vip-qr-caption">Scan with camera to open Instagram profile</p>
        </div>

        {/* Pass Footer Meta */}
        <div className="vip-pass-footer">
          <div>
            <span className="vip-pass-label">ALLIANCE</span>
            {/* the badge sits on its own line between the label and the team name */}
            <TeamSymbol team={myTeam} className="vip-alliance-badge" ring />
            <span className="vip-pass-val" style={{ color: myTeam?.color || 'inherit' }}>
              {myTeam?.name || 'Independent'}
            </span>
          </div>
          <div>
            <span className="vip-pass-label">ROLE</span>
            <div className="vip-role-avatar">
              <Avatar player={newAvatar ? { ...me, avatar_url: newAvatar } : me} size={56} />
            </div>
            <span className="vip-pass-val text-gold">
              Member
            </span>
          </div>
        </div>
      </div>

      {/* Edit Form */}
      {isEditing && (
        <form
          className="luxury-card"
          style={{
            padding: '24px 20px',
            marginTop: 18,
            border: '1px solid rgba(221, 168, 58, 0.35)',
            background: 'linear-gradient(150deg, rgba(28, 9, 12, 0.95) 0%, rgba(14, 4, 6, 0.98) 100%)',
          }}
          onSubmit={handleSave}
        >
          {saveError && (
            <div className="join-error-banner" role="alert" style={{ marginBottom: 14 }}>
              {saveError}
            </div>
          )}

          <div style={{ marginBottom: 18 }}>
            <span
              className="brand-presents-text"
              style={{
                display: 'block',
                fontSize: '11px',
                letterSpacing: '0.2em',
                color: 'var(--gold)',
              }}
            >
              UPDATE YOUR PASS
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
            <Avatar player={newAvatar ? { ...me, avatar_url: newAvatar } : me} size={64} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              <label
                className="btn-luxury-outline"
                style={{
                  position: 'relative',
                  minHeight: 44,
                  alignSelf: 'flex-start',
                  opacity: photo.status === 'uploading' ? 0.6 : 1,
                  pointerEvents: photo.status === 'uploading' ? 'none' : undefined,
                }}
              >
                <IconCamera size={14} />
                <span>{photo.status === 'uploading' ? 'Uploading...' : 'Change photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoPick}
                  disabled={photo.status === 'uploading'}
                  style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden', pointerEvents: 'none' }}
                />
              </label>
              {photo.status === 'done' && (
                <span role="status" style={{ fontSize: 13, color: 'var(--gold-light)' }}>
                  Photo updated
                </span>
              )}
              {photo.status === 'error' && (
                <span role="alert" style={{ fontSize: 13, color: '#FFA5B2', lineHeight: 1.35 }}>
                  {photo.error}
                </span>
              )}
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label
              htmlFor="myqr-name"
              style={{
                display: 'block',
                fontFamily: 'var(--font-heading)',
                fontSize: '12px',
                letterSpacing: '0.08em',
                color: 'var(--gold-light)',
                marginBottom: 8,
                textTransform: 'uppercase',
              }}
            >
              Display Name
            </label>
            <input
              id="myqr-name"
              className="luxury-text-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Your name"
              required
            />
          </div>

          <div style={{ marginBottom: 22 }}>
            <label
              htmlFor="myqr-instagram"
              style={{
                display: 'block',
                fontFamily: 'var(--font-heading)',
                fontSize: '12px',
                letterSpacing: '0.08em',
                color: 'var(--gold-light)',
                marginBottom: 8,
                textTransform: 'uppercase',
              }}
            >
              Instagram Username
            </label>
            <div className="social-input-group" style={{ height: '52px' }}>
              <span className="input-prefix-tag" style={{ color: 'var(--gold)', fontSize: '16px' }}>@</span>
              <div className="social-input-inner">
                <input
                  id="myqr-instagram"
                  value={form.instagram}
                  onChange={(e) => setForm({ ...form, instagram: e.target.value })}
                  placeholder="your.instagram"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  style={{ fontSize: '16px' }}
                />
              </div>
            </div>
          </div>

          <button type="submit" className="btn-luxury-gold" style={{ width: '100%', height: '50px' }} disabled={saving}>
            {saving ? 'SAVING...' : 'SAVE INSTAGRAM PASS'}
          </button>
        </form>
      )}

      {/* Quest points: for fun only, plus the guest's own quest photos */}
      {showQuests && (
        <div className="luxury-card quest-mine">
          <span className="brand-presents-text quest-mine-tag">QUEST POINTS</span>
          <div className="quest-mine-score">
            <strong>{quests.points}</strong>
            <span>
              {questsDone} {questsDone === 1 ? 'quest' : 'quests'} done
            </span>
          </div>
          <p className="quest-mine-note">Quest points are just for fun. Nobody checks them.</p>
          {questPhotos.length > 0 ? (
            <ul className="quest-mine-grid">
              {questPhotos.map((p) => (
                <li key={p.id}>
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    <img src={p.thumb_url || p.url} alt={p.caption || 'Quest photo'} loading="lazy" />
                    {p.caption && <span>{p.caption}</span>}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="quest-mine-empty">Your quest photos will show up here.</p>
          )}
        </div>
      )}

      {/* Tonight's photos: shared Google Drive */}
      <PhotoDrive />

      {/* Sign Out Action */}
      <p className="center footer-action" style={{ marginTop: 32 }}>
        <button type="button" className="link danger" onClick={onLeave}>
          <IconLogout size={16} /> Sign Out / Switch Attendee
        </button>
      </p>
    </section>
  )
}
