import { useState } from 'react'
import TeamSymbol from '../TeamSymbol'
import { supabase } from '../../supabase'
import { rerollDrinkerSlot } from '../../teamShuffle'

// Dedicated drinkers are picked automatically when a game starts (two per team, never anyone who
// ticked "I don't drink"). If someone should not be drinking, tap their name to reroll that slot.
export default function DrinkerPanel({ teams, notify, title = 'Dedicated drinkers', note }) {
  const [busy, setBusy] = useState(null) // `${teamId}:${slot}` | null
  const withPeople = teams.filter((t) => t.memberCount > 0)

  async function reroll(team, slot) {
    if (busy) return
    setBusy(`${team.id}:${slot}`)
    const res = await rerollDrinkerSlot(supabase, team.id, slot)
    setBusy(null)
    if (res.error) notify(res.error, true)
    else if (res.same) notify(`${team.name}: nobody else can drink`, true)
  }

  const short = withPeople.filter((t) => t.members.filter((m) => !m.no_drink).length < 2)

  return (
    <div className="host-card luxury-card drinker-panel">
      <div className="drinker-panel-head">
        <h2 className="dash-section-title">{title}</h2>
        <span className="section-caption-tag">AUTO</span>
      </div>
      {note && <p className="drinker-panel-note">{note}</p>}
      {withPeople.length === 0 ? (
        <p className="drinker-panel-note">Put guests on teams first. Each team gets 2, picked when a game starts.</p>
      ) : (
        <ul className="drinker-panel-list">
          {withPeople.map((t) => {
            const people = [t.drinker_id, t.drinker2_id].map((id) => t.members.find((m) => m.id === id) || null)
            return (
              <li key={t.id} className="drinker-panel-team">
                <span className="team-color-dot" style={{ backgroundColor: t.color }} />
                <strong className="drinker-panel-name" style={{ color: t.color }}>
                  <TeamSymbol team={t} />
                  {t.name}
                </strong>
                <div className="drinker-panel-slots">
                  {people.map((p, i) => {
                    const slot = i + 1
                    const key = `${t.id}:${slot}`
                    return (
                      <button
                        key={slot}
                        type="button"
                        className={`drinker-chip ${p ? '' : 'is-empty'}`}
                        onClick={() => reroll(t, slot)}
                        disabled={busy !== null}
                        aria-label={`Reshuffle dedicated drinker ${slot} for ${t.name}`}
                        title="Reshuffle"
                      >
                        <span className="drinker-chip-name">{p ? p.name : '—'}</span>
                        <span className="drinker-chip-icon" aria-hidden="true">
                          {busy === key ? '…' : '⟳'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {short.length > 0 && (
        <p className="drinker-panel-note is-warn">
          {short.map((t) => t.name).join(', ')} {short.length === 1 ? 'has' : 'have'} fewer than 2 guests who drink.
        </p>
      )}
    </div>
  )
}
