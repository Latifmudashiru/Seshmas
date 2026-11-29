import { useState } from 'react'
import TeamSymbol from './TeamSymbol'
import { QRCodeSVG } from 'qrcode.react'
import { usePlayers } from '../usePlayers'
import Avatar from './Avatar'
import PhotoDrive from './PhotoDrive'
import { IconLogout, IconEdit, IconInstagram, IconExternal } from './Icons'
import { supabase } from '../supabase'
import { normalizeHandle } from '../socials'
import { loadMe } from '../session'

export default function MyQR({ playerId, onLeave, teamsState, isAdmin = false }) {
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

  const cleanIg = (me?.instagram || form.instagram || '').replace(/^@+/, '').trim()
  const igUrl = cleanIg ? `https://www.instagram.com/${cleanIg}/?hl=en` : null
  const qrTarget = igUrl || `${window.location.origin}/?p=${playerId}`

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
              <Avatar player={me} size={56} />
            </div>
            <span className="vip-pass-val text-gold">
              {isAdmin && me?.id && (myTeam?.drinker_id === me.id || myTeam?.drinker2_id === me.id) ? 'Drinker' : 'Member'}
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
                  style={{ fontSize: '15px' }}
                />
              </div>
            </div>
          </div>

          <button type="submit" className="btn-luxury-gold" style={{ width: '100%', height: '50px' }} disabled={saving}>
            {saving ? 'SAVING...' : 'SAVE INSTAGRAM PASS'}
          </button>
        </form>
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
