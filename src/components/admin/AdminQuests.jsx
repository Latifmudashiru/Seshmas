import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../supabase'
import { useLive } from '../../useLive'
import {
  fetchQuestPhotoCount,
  fetchQuestSettings,
  fetchQuests,
  sendManualQuest,
  setQuestActive,
  setQuestPhase,
  updateQuestSettings,
} from '../../questActions'
import {
  PACE_CHOICES,
  SETTING_FIELDS,
  buildSettingsPatch,
  fetchQuestStatusCounts,
  groupQuests,
  kindName,
  paceChoiceFor,
  paceText,
  questName,
  questOptionLabel,
  questPointsText,
  secondsToMinutesText,
  settingToField,
} from '../../questAdminActions'
import GuestPicker from '../GuestPicker'
import '../../picker.css'
import '../../questsAdmin.css'

const NO_PLAYERS = []
const NO_QUESTS = []
const NUMBERS_EVERY_MS = 20000 // "Tonight so far" refreshes this often while the page is visible
const RECHECK_EVERY_MS = 30000 // while the tables are missing, look again this often

const PHASES = [
  { id: 'off', label: 'Off', hint: 'No automatic quests.' },
  { id: 'free', label: 'Free time', hint: 'Guests earn personal quest points only.' },
  { id: 'game', label: 'Game time', hint: 'Team points too. Guests need to be on a team.' },
]

const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

// ---------- the section ----------

// Admin > Quests. Loads the quest settings and the catalogue, keeps them live, and hands everything
// to AdminQuestsView. Only `players` and `notify(text, error = false)` are used; the other props the
// admin panel passes (game, teamsState, playerId) are not needed here.
export default function AdminQuests({ players = NO_PLAYERS, notify }) {
  const [loaded, setLoaded] = useState(false)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [settings, setSettings] = useState(null)
  const [quests, setQuests] = useState(NO_QUESTS)
  const [numbers, setNumbers] = useState({ photos: null, counts: null, error: '' })
  const [phaseBusy, setPhaseBusy] = useState(false)
  const [togglingIds, setTogglingIds] = useState([])

  const alive = useRef(true)
  const loadSeq = useRef(0) // a newer load makes an older one's answer stale
  const numbersSeq = useRef(0)
  const missingRef = useRef(false)
  const pendingActive = useRef(new Map()) // quest id -> the on/off the admin just asked for
  const phaseLock = useRef(false)
  const notifyRef = useRef(notify)

  useEffect(() => {
    notifyRef.current = notify
  }, [notify])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const say = useCallback((text, error = false) => {
    if (notifyRef.current) notifyRef.current(text, error)
  }, [])

  // The settings row and the catalogue. useLive keeps a copy of this function from the first render,
  // so it reads refs and stable setters only.
  const load = useCallback(async () => {
    const seq = ++loadSeq.current
    const [s, q] = await Promise.all([fetchQuestSettings(supabase), fetchQuests(supabase)])
    if (!alive.current || seq !== loadSeq.current) return
    if (s.missing) {
      missingRef.current = true
      setMissing(true)
      setLoadError('')
      setLoaded(true)
      return
    }
    missingRef.current = false
    setMissing(false)
    setLoaded(true)
    if (s.settings) setSettings(s.settings)
    if (!q.error) {
      // a toggle that is still being saved keeps the value the admin asked for
      const pending = pendingActive.current
      setQuests(pending.size ? q.quests.map((row) => (pending.has(row.id) ? { ...row, active: pending.get(row.id) } : row)) : q.quests)
    }
    setLoadError(s.error || q.error || '')
  }, [])

  useLive(['quest_settings', 'quests'], load)

  // The numbers under "Tonight so far": two light reads, newest answer wins.
  const refreshNumbers = useCallback(async () => {
    if (missingRef.current) return
    const seq = ++numbersSeq.current
    const [counts, photos] = await Promise.all([fetchQuestStatusCounts(supabase), fetchQuestPhotoCount(supabase)])
    if (!alive.current || seq !== numbersSeq.current) return
    setNumbers((prev) => ({
      counts: counts.error ? prev.counts : counts.counts,
      photos: photos.error ? prev.photos : photos.count,
      error: counts.error || photos.error || '',
    }))
  }, [])

  const ready = loaded && !missing && !!settings
  useEffect(() => {
    if (ready) refreshNumbers()
  }, [ready, refreshNumbers])

  // Every 20 s while the page is visible: the numbers. While the tables are missing: look again
  // every 30 s, so the section comes alive by itself once the SQL has been run.
  useEffect(() => {
    const tick = () => {
      if (!isVisible()) return
      if (missingRef.current) load()
      else refreshNumbers()
    }
    const id = setInterval(tick, missing ? RECHECK_EVERY_MS : NUMBERS_EVERY_MS)
    // coming back to the tab: useLive already reloads the settings, the numbers are ours
    const onVisible = () => {
      if (isVisible() && !missingRef.current) refreshNumbers()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [missing, load, refreshNumbers])

  async function pickPhase(phase) {
    if (phaseLock.current || !settings || settings.phase === phase) return
    phaseLock.current = true
    setPhaseBusy(true)
    const res = await setQuestPhase(supabase, phase)
    phaseLock.current = false
    if (alive.current) {
      setPhaseBusy(false)
      if (!res.error) setSettings((s) => (s ? { ...s, phase } : s))
    }
    if (res.error) say(res.error, true)
    else say(`Quests: ${PHASES.find((p) => p.id === phase)?.label || phase}.`)
    load() // also puts the real value back when the save failed half way
  }

  async function toggleQuest(quest) {
    if (pendingActive.current.has(quest.id)) return
    const before = quest.active !== false
    const next = !before
    pendingActive.current.set(quest.id, next)
    setTogglingIds((ids) => [...ids, quest.id])
    setQuests((list) => list.map((q) => (q.id === quest.id ? { ...q, active: next } : q)))
    const res = await setQuestActive(supabase, quest.id, next)
    pendingActive.current.delete(quest.id)
    if (alive.current) {
      setTogglingIds((ids) => ids.filter((id) => id !== quest.id))
      if (res.error) setQuests((list) => list.map((q) => (q.id === quest.id ? { ...q, active: before } : q)))
    }
    if (res.error) say(res.error, true)
  }

  // Resolves { error } (null when saved). The settings card shows what came back.
  async function saveSettings(patch) {
    const res = await updateQuestSettings(supabase, patch)
    if (res.error) {
      say(res.error, true)
      return { error: res.error }
    }
    const fresh = await fetchQuestSettings(supabase)
    loadSeq.current += 1 // a load that started before this save must not put old values back
    if (alive.current && fresh.settings) setSettings(fresh.settings)
    const adjusted =
      !!fresh.settings && Object.keys(patch).some((k) => Math.abs(Number(fresh.settings[k]) - Number(patch[k])) > 1e-9)
    say(adjusted ? 'Settings saved. Some numbers were adjusted to fit the limits.' : 'Settings saved.')
    return { error: null }
  }

  // Resolves true when the quest went out.
  async function sendQuest({ quest, playerId, partnerId }) {
    const res = await sendManualQuest(supabase, { quest, playerId, partnerId, players, settings })
    if (res.error) {
      say(res.error, true)
      return false
    }
    const nameOf = (id) => players.find((p) => p.id === id)?.name || 'the guest'
    const duo = !!quest.duo && !!partnerId
    say(duo ? `Sent to ${nameOf(playerId)} and ${nameOf(partnerId)}.` : `Sent to ${nameOf(playerId)}.`)
    refreshNumbers()
    return true
  }

  const status = !loaded ? 'loading' : missing ? 'missing' : settings ? 'ready' : 'error'

  return (
    <AdminQuestsView
      status={status}
      error={loadError}
      settings={settings}
      quests={quests}
      players={players}
      numbers={numbers}
      phaseBusy={phaseBusy}
      togglingIds={togglingIds}
      onRetry={load}
      onPickPhase={pickPhase}
      onRefreshNumbers={refreshNumbers}
      onSend={sendQuest}
      onToggleQuest={toggleQuest}
      onSaveSettings={saveSettings}
    />
  )
}

// ---------- the screen (no data loading in here) ----------

// status: 'loading' | 'missing' (the SQL has not been run) | 'error' (could not read) | 'ready'.
export function AdminQuestsView({
  status,
  error = '',
  settings,
  quests = NO_QUESTS,
  players = NO_PLAYERS,
  numbers,
  phaseBusy = false,
  togglingIds = [],
  onRetry,
  onPickPhase,
  onRefreshNumbers,
  onSend,
  onToggleQuest,
  onSaveSettings,
}) {
  if (status === 'loading') {
    return (
      <div className="host-card luxury-card">
        <p className="host-note" role="status">Loading quests...</p>
      </div>
    )
  }

  if (status === 'missing') {
    return (
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Quests are not set up yet</h2>
        </div>
        <p className="aq-lead">The database does not have the quest tables yet. To switch them on:</p>
        <ol className="aq-steps">
          <li>
            Open the Supabase SQL editor and paste the file <span className="aq-code">supabase/part14_quests.sql</span>.
          </li>
          <li>Run it.</li>
          <li>Reload this page and the TV.</li>
        </ol>
        <p className="host-note">This page looks again every 30 seconds, so it comes alive by itself once the tables exist.</p>
        <button type="button" className="btn-luxury-outline host-btn-block aq-btn" onClick={onRetry}>
          Check again
        </button>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">Quests</h2>
        </div>
        <p className="aq-error" role="alert">Could not read the quest settings. {error}</p>
        <button type="button" className="btn-luxury-outline host-btn-block aq-btn" onClick={onRetry}>
          Try again
        </button>
      </div>
    )
  }

  return (
    <>
      {error && (
        <p className="aq-error" role="alert">
          Could not refresh the latest quest data. Showing what was loaded before. {error}
        </p>
      )}
      <PhaseCard settings={settings} players={players} busy={phaseBusy} onPick={onPickPhase} />
      <NumbersCard settings={settings} numbers={numbers} onRefresh={onRefreshNumbers} />
      {/* scheduler status goes here (phase 3) */}
      <SendCard quests={quests} players={players} settings={settings} onSend={onSend} />
      <CatalogueCard quests={quests} togglingIds={togglingIds} onToggle={onToggleQuest} />
      <SettingsCard settings={settings} onSave={onSaveSettings} />
    </>
  )
}

// ---------- phase switch ----------

function PhaseCard({ settings, players, busy, onPick }) {
  const current = settings?.phase || 'off'
  const noTeam = current === 'game' ? players.filter((p) => !p.team_id).length : 0
  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Quests</h2>
      </div>
      <p className="host-note">
        Quests are short pop-ups on the guests&rsquo; phones: take a photo, take a shot, say hi to someone new.
      </p>
      <div className="admin-pick-list aq-phase-list" role="radiogroup" aria-label="Quest phase">
        {PHASES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={current === p.id}
            className={`admin-pick ${current === p.id ? 'is-picked' : ''}`}
            onClick={() => onPick?.(p.id)}
            disabled={busy}
          >
            <strong>{p.label}</strong>
            <span>{p.hint}</span>
          </button>
        ))}
      </div>
      <p className="host-note">Quests pause by themselves during a game round, the quiz and the awards.</p>
      {noTeam > 0 && (
        <p className="host-note">
          {noTeam === 1 ? '1 guest is' : `${noTeam} guests are`} not on a team yet, so in game time they get no quests until
          they join one.
        </p>
      )}
    </div>
  )
}

// ---------- tonight so far ----------

const STAT_TILES = [
  { key: 'offered', label: 'Waiting', tone: 'is-live' },
  { key: 'accepted', label: 'On the go', tone: 'is-live' },
  { key: 'completed', label: 'Completed', tone: 'is-good' },
  { key: 'skipped', label: 'Skipped', tone: '' },
  { key: 'expired', label: 'Ran out', tone: '' },
]

function NumbersCard({ settings, numbers, onRefresh }) {
  const budget = Math.max(0, Number(settings?.photo_budget) || 0)
  const photos = numbers?.photos
  const counts = numbers?.counts
  const pct = budget > 0 && photos != null ? Math.min(100, Math.round((photos / budget) * 100)) : 0
  return (
    <div className="host-card luxury-card">
      <div className="section-title-row aq-head-row">
        <h2 className="dash-section-title">Tonight so far</h2>
        <button type="button" className="btn-luxury-outline aq-refresh" onClick={() => onRefresh?.()}>
          Refresh
        </button>
      </div>

      <div className="aq-photos">
        <div className="aq-photos-line">
          <strong>{photos == null ? 'Photos: not available' : `${photos} of ${budget} photos`}</strong>
          <span>stored for quests</span>
        </div>
        {budget > 0 && photos != null && (
          <div
            className="aq-bar"
            role="progressbar"
            aria-label="Photo budget used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div className={`aq-bar-fill ${pct >= 100 ? 'is-full' : ''}`} style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>

      <dl className="aq-stats">
        {STAT_TILES.map((t) => (
          <div key={t.key} className={`aq-stat ${t.tone}`}>
            <dt>{t.label}</dt>
            <dd>{counts ? counts[t.key] : '-'}</dd>
          </div>
        ))}
      </dl>
      {numbers?.error && !counts && <p className="aq-error">Could not read the numbers. {numbers.error}</p>}
    </div>
  )
}

// ---------- send a quest now ----------

function SendCard({ quests, players, settings, onSend }) {
  const [questId, setQuestId] = useState('')
  const [playerId, setPlayerId] = useState(null)
  const [partnerId, setPartnerId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0) // changes after a send so the pickers start fresh (search cleared)
  const lock = useRef(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const groups = groupQuests(quests)
  const quest = quests.find((q) => q.id === questId) || null
  const owner = players.find((p) => p.id === playerId) || null
  const partner = players.find((p) => p.id === partnerId) || null
  const needsTarget = !!quest?.needs_target
  const isDuo = !!quest?.duo
  const noTeam = !!quest && quest.phase === 'game' && !!owner && !owner.team_id
  const ready = !!quest && !!owner && (!needsTarget || !!partner) && !noTeam
  const acceptMin = secondsToMinutesText(settings?.accept_window_s)

  function chooseQuest(id) {
    setQuestId(id)
    const next = quests.find((q) => q.id === id)
    if (!next?.needs_target) setPartnerId(null)
  }

  async function send() {
    if (lock.current || !ready) return
    lock.current = true
    setBusy(true)
    let ok = false
    try {
      ok = await onSend({ quest, playerId: owner.id, partnerId: needsTarget ? partner.id : null })
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
    if (ok && alive.current) {
      // keep the quest, so the same one can go to the next guest
      setPlayerId(null)
      setPartnerId(null)
      setRound((n) => n + 1)
    }
  }

  const partnerLabel = isDuo ? 'Partner (gets the pop-up too)' : 'Target (is not told)'

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Send a quest now</h2>
      </div>
      <p className="host-note">
        For trying it out, or to nudge someone. This works even while quests are Off. A guest can only have one quest at a
        time, so it is refused if they already have one on the go. Quests pause during a game round, the quiz and the awards.
        {acceptMin ? ` The guest has ${acceptMin} min to say yes.` : ''}
      </p>

      <div className="aq-form">
        <label className="admin-field">
          <span>Quest</span>
          <select className="admin-select aq-select" value={quest ? quest.id : ''} onChange={(e) => chooseQuest(e.target.value)}>
            <option value="">Choose a quest</option>
            {groups.map((g) => (
              <optgroup key={g.id} label={g.label}>
                {g.quests.map((q) => (
                  <option key={q.id} value={q.id}>
                    {questOptionLabel(q)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {quest && <p className="aq-quest-title">{quest.title}</p>}

        <div className="aq-pick-block">
          <span className="aq-pick-label">Guest who gets the quest</span>
          <p className="aq-pick-summary">{owner ? <>Sending to <strong>{owner.name}</strong></> : 'Nobody picked yet.'}</p>
          <GuestPicker
            key={`guest-${round}`}
            players={players}
            value={playerId}
            onChange={setPlayerId}
            excludeIds={needsTarget && partnerId ? [partnerId] : []}
            placeholder="Search guests"
            maxHeight={220}
          />
          {noTeam && (
            <p className="aq-error" role="alert">
              {owner.name} is not on a team yet, so a game time quest cannot go to them.
            </p>
          )}
        </div>

        {needsTarget && (
          <div className="aq-pick-block">
            <span className="aq-pick-label">{partnerLabel}</span>
            <p className="aq-pick-summary">{partner ? <>Picked <strong>{partner.name}</strong></> : 'Nobody picked yet.'}</p>
            <GuestPicker
              key={`partner-${round}`}
              players={players}
              value={partnerId}
              onChange={setPartnerId}
              excludeIds={playerId ? [playerId] : []}
              placeholder="Search guests"
              maxHeight={220}
            />
            <p className="host-note">
              {isDuo
                ? 'Both guests get the pop-up at the same moment, and either of them can finish the quest.'
                : 'The target gets no pop-up.'}
            </p>
          </div>
        )}

        <button type="button" className="btn-luxury-gold host-btn-block aq-btn" onClick={send} disabled={!ready || busy}>
          {busy ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  )
}

// ---------- catalogue ----------

function CatalogueCard({ quests, togglingIds, onToggle }) {
  const groups = groupQuests(quests)
  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">All quests</h2>
      </div>
      <p className="host-note">
        Switch a quest off and it is no longer handed out by itself. {'{name}'} stands for the other guest.
      </p>
      {groups.length === 0 && <p className="host-note">There are no quests in the list.</p>}
      {groups.map((g) => (
        <section key={g.id} aria-label={g.label}>
          <h3 className="aq-group-title">{g.label}</h3>
          <ul className="aq-list">
            {g.quests.map((q) => {
              const on = q.active !== false
              const working = togglingIds.includes(q.id)
              return (
                <li key={q.id} className={`aq-row ${on ? '' : 'is-off'}`}>
                  <div className="aq-row-main">
                    <div className="aq-row-head">
                      <strong>{questName(q)}</strong>
                      <span className="aq-chip">{kindName(q.kind)}</span>
                      {q.duo && <span className="aq-chip">duo</span>}
                    </div>
                    <p className="aq-row-title">{q.title}</p>
                    <p className="aq-row-points">{questPointsText(q)}</p>
                  </div>
                  <button
                    type="button"
                    className="aq-toggle"
                    aria-pressed={on}
                    aria-label={`${questName(q)}: ${on ? 'on' : 'off'}`}
                    disabled={working}
                    onClick={() => onToggle?.(q)}
                  >
                    {on ? 'On' : 'Off'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

// ---------- settings ----------

// The form shows the saved value for every field the admin has not touched, and the typed value for
// the ones they have. So a realtime refresh never wipes what is being typed, and an untouched field
// follows the saved value by itself. `edits` only holds fields that differ from what is saved.
function SettingsCard({ settings, onSave }) {
  const [edits, setEdits] = useState({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const lock = useRef(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const dirty = Object.keys(edits).length > 0
  const shown = (field) => (edits[field.key] !== undefined ? edits[field.key] : settingToField(settings, field))
  const savedPace = Number(settings?.pace)
  const savedChoice = paceChoiceFor(settings?.pace)
  const pace = edits.pace !== undefined ? Number(edits.pace) : savedPace
  const paceIsCustomSaved = !savedChoice && Number.isFinite(savedPace)

  function setField(field, text) {
    setFormError('')
    setEdits((prev) => {
      const next = { ...prev }
      if (text === settingToField(settings, field)) delete next[field.key]
      else next[field.key] = text
      return next
    })
  }

  function setPace(value) {
    setFormError('')
    setEdits((prev) => {
      const next = { ...prev }
      if (Math.abs(value - savedPace) < 0.005) delete next.pace
      else next.pace = value
      return next
    })
  }

  async function save() {
    if (lock.current || !dirty) return
    const built = buildSettingsPatch(edits)
    if (built.error) {
      setFormError(built.error)
      return
    }
    lock.current = true
    setSaving(true)
    setFormError('')
    let res = { error: 'Could not save.' }
    try {
      res = await onSave(built.patch)
    } finally {
      lock.current = false
      if (alive.current) setSaving(false)
    }
    // saved: the fields show what came back (the limits may have changed a number)
    if (alive.current && !res?.error) setEdits({})
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Settings</h2>
      </div>
      <p className="host-note">How many quests go out and how much time guests get. Changes apply from the next quest.</p>

      <div className="aq-fields">
        {SETTING_FIELDS.map((field) => (
          <label key={field.key} className="admin-field">
            <span>{field.label}</span>
            <input
              className="admin-input aq-input"
              type="number"
              inputMode="numeric"
              min="0"
              step={field.unit === 'minutes' ? 'any' : '1'}
              value={shown(field)}
              onChange={(e) => setField(field, e.target.value)}
              disabled={saving}
            />
            <small className="aq-hint">{field.hint}</small>
          </label>
        ))}

        <div className="admin-field" role="group" aria-label="How often quests come">
          <span>How often quests come</span>
          <div className="aq-pace">
            {PACE_CHOICES.map((c) => (
              <button
                key={c.id}
                type="button"
                className="aq-pace-btn"
                aria-pressed={Math.abs(pace - c.value) < 0.005}
                onClick={() => setPace(c.value)}
                disabled={saving}
              >
                <strong>{c.label}</strong>
                <span>{c.hint}</span>
              </button>
            ))}
            {paceIsCustomSaved && (
              <button
                type="button"
                className="aq-pace-btn aq-pace-custom"
                aria-pressed={Math.abs(pace - savedPace) < 0.005}
                onClick={() => setPace(savedPace)}
                disabled={saving}
              >
                <strong>{paceText(savedPace)}</strong>
                <span>Set outside this page</span>
              </button>
            )}
          </div>
          <small className="aq-hint">Busier means each guest gets a quest more often.</small>
        </div>
      </div>

      {formError && (
        <p className="aq-error" role="alert">
          {formError}
        </p>
      )}
      <button type="button" className="btn-luxury-gold host-btn-block aq-btn" onClick={save} disabled={saving || !dirty}>
        {saving ? 'Saving...' : 'Save settings'}
      </button>
    </div>
  )
}
