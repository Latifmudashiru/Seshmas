import { useState } from 'react'
import { COUNTDOWN_MAX_S, COUNTDOWN_MIN_S, STATUS_LABEL, clampCountdown } from '../../gameLogic'
import Avatar from '../Avatar'
import { quizStatusLine } from '../../quizLogic'

const KIND_LABEL = { party: 'Party game', quiz: 'Sesh Quiz' }

// ---------- small form for adding / editing a game ----------

function GameForm({ initial, onSave, onCancel, submitLabel }) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setError('')
    const res = await onSave(draft)
    setSaving(false)
    if (res?.error) setError(res.error)
  }

  return (
    <form className="admin-game-form" onSubmit={submit}>
      <label className="admin-field">
        <span>Title</span>
        <input
          className="admin-input"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          maxLength={80}
          autoFocus
          required
        />
      </label>
      <label className="admin-field">
        <span>Description</span>
        <input
          className="admin-input"
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder="Shown to guests"
        />
      </label>
      <label className="admin-field">
        <span>Kind</span>
        <select
          className="admin-select"
          value={draft.kind}
          onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
        >
          <option value="party">Party game (played in the room)</option>
          <option value="quiz">Sesh Quiz (on every phone)</option>
        </select>
      </label>
      {error && (
        <div className="join-error-banner" role="alert">
          {error}
        </div>
      )}
      <div className="admin-btn-row">
        <button type="submit" className="btn-luxury-gold" disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </button>
        <button type="button" className="btn-luxury-outline" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

const blankGame = () => ({ title: '', description: '', kind: 'party', active: true })

// ---------- the games catalogue editor ----------

function GamesEditor({ game, notify }) {
  const { games, state, actions, nextGame, playedIds = [] } = game
  const [editingId, setEditingId] = useState(null)
  const [adding, setAdding] = useState(false)
  const runningId = state?.status !== 'idle' ? state?.game_id : null

  async function save(id, draft) {
    const res = await actions.updateGame(id, draft)
    if (!res?.error) {
      setEditingId(null)
      notify('Game saved')
    }
    return res
  }

  async function create(draft) {
    const res = await actions.addGame(draft)
    if (!res?.error) {
      setAdding(false)
      notify('Game added')
    }
    return res
  }

  const [moving, setMoving] = useState(false)
  async function move(g, dir) {
    if (moving) return
    setMoving(true)
    const res = await actions.moveGame(g.id, dir)
    setMoving(false)
    if (res?.error) notify(res.error, true)
  }

  async function remove(g) {
    if (!window.confirm(`Delete "${g.title}"? Past rounds stay in the history.`)) return
    const res = await actions.deleteGame(g.id)
    if (res?.error) notify(res.error, true)
    else notify('Game deleted')
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Game list</h2>
        <span className="section-caption-tag">{games.length} games</span>
      </div>
      <p className="host-note">This is the running order. Guests only see the next game that hasn&apos;t been played yet.</p>

      {games.length === 0 && <p className="host-note">No games yet. Add the first one below.</p>}
      <ul className="admin-game-list">
        {games.map((g, i) => (
          <li key={g.id} className="admin-game-item">
            {editingId === g.id ? (
              <GameForm
                initial={{ title: g.title, description: g.description || '', kind: g.kind, active: true }}
                onSave={(draft) => save(g.id, draft)}
                onCancel={() => setEditingId(null)}
                submitLabel="Save game"
              />
            ) : (
              <>
                <div className="admin-game-main">
                  <strong>
                    <span className="admin-game-num">{String(i + 1).padStart(2, '0')}</span> {g.title}
                  </strong>
                  <span className="admin-sub">
                    {KIND_LABEL[g.kind] || g.kind}
                    {playedIds.includes(g.id) && ' · played'}
                    {nextGame?.id === g.id && ' · up next'}
                  </span>
                  {g.description && <span className="admin-game-desc">{g.description}</span>}
                </div>
                <div className="admin-game-tools">
                  <button
                    type="button"
                    className="admin-mini-btn"
                    onClick={() => move(g, -1)}
                    disabled={moving || i === 0}
                    aria-label={`Move ${g.title} up`}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="admin-mini-btn"
                    onClick={() => move(g, 1)}
                    disabled={moving || i === games.length - 1}
                    aria-label={`Move ${g.title} down`}
                  >
                    ↓
                  </button>
                  <button type="button" className="admin-mini-btn" onClick={() => setEditingId(g.id)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="admin-mini-btn is-danger"
                    onClick={() => remove(g)}
                    disabled={runningId === g.id}
                    title={runningId === g.id ? 'This game is running right now' : undefined}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>

      {adding ? (
        <GameForm initial={blankGame()} onSave={create} onCancel={() => setAdding(false)} submitLabel="Add game" />
      ) : (
        <button type="button" className="btn-luxury-outline host-btn-block" onClick={() => setAdding(true)}>
          Add a game
        </button>
      )}
    </div>
  )
}

// ---------- which game guests see as "Up next" ----------

function NextUp({ game, notify }) {
  const { activeGames, nextGame, playedIds = [], actions, busy } = game
  const played = new Set(playedIds)
  const currentId = game.status !== 'idle' ? game.state?.game_id : null
  const choices = activeGames.filter((g) => !played.has(g.id) && g.id !== currentId)
  const [saving, setSaving] = useState(null)

  async function choose(g) {
    if (saving || g.id === nextGame?.id) return
    setSaving(g.id)
    const res = await actions.setNext(g.id)
    setSaving(null)
    if (res?.error) notify(res.error, true)
    else notify(`${g.title} is up next`)
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Up next for guests</h2>
      </div>
      <NextTime game={game} notify={notify} />
      {choices.length === 0 ? (
        <p className="host-note">
          {activeGames.length === 0 ? 'No games yet.' : 'Every game has been played.'}
        </p>
      ) : (
        <>
          <p className="host-note">Guests only see this one game coming up. Tap a game to make it next.</p>
          <div className="admin-pick-list" role="radiogroup" aria-label="Up next game">
            {choices.map((g) => (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={nextGame?.id === g.id}
                className={`admin-pick ${nextGame?.id === g.id ? 'is-picked' : ''}`}
                onClick={() => choose(g)}
                disabled={busy || !!saving}
              >
                <strong>
                  {g.title}
                  {nextGame?.id === g.id ? ' · UP NEXT' : saving === g.id ? ' · saving...' : ''}
                </strong>
                <span>{g.description || KIND_LABEL[g.kind]}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// When the next game starts: guests see a countdown to it on the Party tab.
const pad2 = (n) => String(n).padStart(2, '0')
const toTimeInput = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function NextTime({ game, notify }) {
  const { nextGameAt, actions, serverOffsetMs = 0 } = game
  const [time, setTime] = useState(() => toTimeInput(nextGameAt))
  const [saving, setSaving] = useState(false)

  async function save(iso, label) {
    setSaving(true)
    const res = await actions.setNextAt(iso)
    setSaving(false)
    if (res?.error) notify(res.error, true)
    else {
      setTime(toTimeInput(iso))
      notify(label)
    }
  }

  const inMinutes = (mins) => {
    const at = new Date(Date.now() + serverOffsetMs + mins * 60000)
    save(at.toISOString(), `Next game in ${mins} min`)
  }

  function atTime() {
    if (!/^\d{2}:\d{2}$/.test(time)) return notify('Pick a time first.', true)
    const [h, m] = time.split(':').map(Number)
    const at = new Date()
    at.setHours(h, m, 0, 0)
    // a time earlier than now means after midnight
    if (at.getTime() < Date.now() + serverOffsetMs - 60000) at.setDate(at.getDate() + 1)
    save(at.toISOString(), `Next game at ${time}`)
  }

  return (
    <div className="admin-field">
      <span>
        Starts {nextGameAt ? `at ${toTimeInput(nextGameAt)}` : '— no time set (guests see "Soon")'}
      </span>
      <div className="admin-btn-row" style={{ flexWrap: 'wrap' }}>
        {[5, 10, 15, 30].map((m) => (
          <button key={m} type="button" className="btn-luxury-outline" disabled={saving} onClick={() => inMinutes(m)}>
            +{m} min
          </button>
        ))}
      </div>
      <div className="admin-btn-row">
        <input
          className="admin-input"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          aria-label="Next game time"
        />
        <button type="button" className="btn-luxury-gold" disabled={saving || !time} onClick={atTime}>
          Set time
        </button>
      </div>
      {nextGameAt && (
        <button type="button" className="link danger" disabled={saving} onClick={() => save(null, 'Next game time cleared')}>
          Clear time
        </button>
      )}
    </div>
  )
}

// ---------- idle: pick a game + countdown ----------

function StartRound({ game, notify }) {
  const { activeGames, countdownS, actions, busy } = game
  const [pickedId, setPickedId] = useState(null)
  const [secs, setSecs] = useState(String(countdownS))
  const picked = activeGames.find((g) => g.id === pickedId) || game.nextGame || activeGames[0] || null

  async function start() {
    if (!picked) return
    const res = await actions.start(picked, clampCountdown(secs))
    if (res?.error) notify(res.error, true)
    else if (res && !res.applied && !res.skipped) notify('Someone else just changed the round. Try again.', true)
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Start a game</h2>
      </div>
      {activeGames.length === 0 ? (
        <p className="host-note">No games yet. Add one in the list below.</p>
      ) : (
        <>
          <div className="admin-pick-list" role="radiogroup" aria-label="Game to start">
            {activeGames.map((g) => (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={picked?.id === g.id}
                className={`admin-pick ${picked?.id === g.id ? 'is-picked' : ''}`}
                onClick={() => setPickedId(g.id)}
              >
                <strong>{g.title}</strong>
                <span>{g.description || KIND_LABEL[g.kind]}</span>
              </button>
            ))}
          </div>
          <label className="admin-field">
            <span>
              Countdown ({COUNTDOWN_MIN_S}-{COUNTDOWN_MAX_S} seconds)
            </span>
            <input
              className="admin-input"
              type="number"
              inputMode="numeric"
              min={COUNTDOWN_MIN_S}
              max={COUNTDOWN_MAX_S}
              value={secs}
              onChange={(e) => setSecs(e.target.value)}
              onBlur={() => setSecs(String(clampCountdown(secs)))}
            />
          </label>
          <p className="host-note">
            Every guest phone locks to the game screen with a synced countdown.
            {picked?.kind === 'quiz' && ' The Sesh Quiz starts by itself when it hits 0.'}
          </p>
          <button type="button" className="btn-luxury-gold" onClick={start} disabled={busy || !picked}>
            {busy ? 'Starting...' : `Start ${picked ? picked.title : ''}`}
          </button>
        </>
      )}
    </div>
  )
}

// ---------- live: end the round and draw ----------

function EndRound({ game, quiz, teamsState, notify, onOpenQuiz, onLobby }) {
  const { actions, busy, title, kind } = game
  const teams = teamsState?.teams || []
  const [winnerId, setWinnerId] = useState('')
  const [loserId, setLoserId] = useState('')
  const [points, setPoints] = useState('')
  const [count, setCount] = useState('1')

  const loser = teams.find((t) => t.id === loserId) || null
  const maxN = loser?.memberCount || 0
  const n = Math.min(Math.max(1, Math.floor(Number(count)) || 1), Math.max(1, maxN))

  async function draw() {
    if (!loser) return
    const res = await actions.draw({
      loserTeamId: loser.id,
      winnerTeamId: winnerId || null,
      winnerPoints: winnerId ? Number(points) || 0 : 0,
      pickCount: n,
      memberIds: loser.members.map((m) => m.id),
    })
    if (res?.error) notify(res.error, true)
    else if (res && !res.applied && !res.skipped) notify('Someone else just changed the round.', true)
  }

  return (
    <>
      {kind === 'quiz' && (
        <div className="host-card luxury-card">
          <div className="section-title-row">
            <h2 className="dash-section-title">Sesh Quiz</h2>
          </div>
          <p className="host-quiz-status">{quizStatusLine(quiz?.summary)}</p>
          <button type="button" className="btn-luxury-gold" onClick={onOpenQuiz}>
            Open quiz controls
          </button>
        </div>
      )}

      <div className="host-card luxury-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">End round</h2>
          <span className="section-caption-tag">{title}</span>
        </div>

        {teams.length === 0 && <p className="host-note">There are no teams yet. Create some in the Teams section to draw from.</p>}

        <label className="admin-field">
          <span>Winning team (optional)</span>
          <select className="admin-select" value={winnerId} onChange={(e) => setWinnerId(e.target.value)}>
            <option value="">No winner</option>
            {teams
              .filter((t) => t.id !== loserId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </select>
        </label>

        {winnerId && (
          <label className="admin-field">
            <span>Points for the winner (optional)</span>
            <input
              className="admin-input"
              type="number"
              inputMode="numeric"
              step="1"
              value={points}
              onChange={(e) => setPoints(e.target.value)}
              placeholder="0"
            />
          </label>
        )}

        <label className="admin-field">
          <span>Losing team</span>
          <select
            className="admin-select"
            value={loserId}
            onChange={(e) => {
              setLoserId(e.target.value)
              if (e.target.value === winnerId) setWinnerId('')
            }}
          >
            <option value="">Choose...</option>
            {teams
              .filter((t) => t.id !== winnerId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.memberCount})
                </option>
              ))}
          </select>
        </label>

        <label className="admin-field">
          <span>Players to draw{loser ? ` (1-${maxN})` : ''}</span>
          <input
            className="admin-input"
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.max(1, maxN)}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            onBlur={() => setCount(String(n))}
            disabled={!loser}
          />
        </label>

        {loser && maxN === 0 && <p className="host-note">{loser.name} has no players yet.</p>}

        <button type="button" className="btn-luxury-gold" onClick={draw} disabled={busy || !loser || maxN === 0}>
          {busy ? 'Drawing...' : `Draw ${loser ? n : ''} from the losing team`}
        </button>
        <button type="button" className="link danger" onClick={onLobby} disabled={busy}>
          Cancel round and go back to the lobby
        </button>
      </div>
    </>
  )
}

// ---------- results: re-draw or finish ----------

function Results({ game, teamsState, players, notify, onLobby }) {
  const { round, actions, busy, title } = game
  const teams = teamsState?.teams || []
  const loser = teams.find((t) => t.id === round?.loser_team_id) || null
  const winner = teams.find((t) => t.id === round?.winner_team_id) || null
  const picked = (round?.picked_player_ids || []).map((id) => players.find((p) => p.id === id)).filter(Boolean)
  const [count, setCount] = useState('')
  const maxN = loser?.memberCount || 0
  const shown = count === '' ? round?.pick_count || 1 : count
  const n = Math.min(Math.max(1, Math.floor(Number(shown)) || 1), Math.max(1, maxN))

  async function redraw() {
    if (!loser) return
    const res = await actions.draw({
      loserTeamId: loser.id,
      winnerTeamId: winner?.id || null,
      pickCount: n,
      memberIds: loser.members.map((m) => m.id),
    })
    if (res?.error) notify(res.error, true)
    else notify('Drawn again')
  }

  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">Results</h2>
        <span className="section-caption-tag">{title}</span>
      </div>
      {winner && (
        <p className="host-intro">
          Winner: <strong style={{ color: winner.color }}>{winner.name}</strong>
        </p>
      )}
      {loser ? (
        <p className="host-intro">
          Losing team: <strong style={{ color: loser.color }}>{loser.name}</strong>
        </p>
      ) : (
        <p className="host-note">Waiting for the round to load...</p>
      )}
      {picked.length > 0 && (
        <ul className="host-person-list">
          {picked.map((p) => (
            <li key={p.id} className="host-person-row is-static">
              <Avatar player={p} size={34} />
              <span className="host-person-name">{p.name}</span>
            </li>
          ))}
        </ul>
      )}

      {loser && (
        <div className="admin-redraw">
          <label className="admin-field">
            <span>Players to draw (1-{maxN})</span>
            <input
              className="admin-input"
              type="number"
              inputMode="numeric"
              min={1}
              max={Math.max(1, maxN)}
              value={shown}
              onChange={(e) => setCount(e.target.value)}
              onBlur={() => setCount(String(n))}
            />
          </label>
          <button type="button" className="btn-luxury-outline host-btn-block" onClick={redraw} disabled={busy || maxN === 0}>
            {busy ? 'Drawing...' : 'Re-draw'}
          </button>
        </div>
      )}

      <button type="button" className="btn-luxury-gold" onClick={onLobby} disabled={busy}>
        Back to lobby
      </button>
    </div>
  )
}

// ---------- the section ----------

export default function AdminGames({ game, quiz, teamsState, players, notify, onOpenQuiz }) {
  const { status, title, secondsLeft, actions, busy, available, loaded, lastError, kind } = game

  async function toLobby() {
    const res = await actions.lobby()
    if (res?.error) {
      notify(res.error, true)
      return
    }
    // a quiz round leaves the quiz in whatever state it ended in: clear it for the next game
    if (kind === 'quiz' && quiz?.available && quiz.status !== 'idle') await quiz.actions.reset()
  }

  if (loaded && !available) {
    return (
      <div className="host-card luxury-card">
        <p className="host-note">Games are not set up yet. Run PART 5 of supabase/schema.sql in Supabase, then reload.</p>
      </div>
    )
  }

  return (
    <>
      <div className="host-card luxury-card admin-status-card">
        <span className="brand-presents-text">ROUND STATUS</span>
        <div className="admin-status-row">
          <span className={`admin-status-pill is-${status}`}>{STATUS_LABEL[status] || status}</span>
          {status !== 'idle' && <strong className="admin-status-title">{title}</strong>}
        </div>
        {status === 'idle' && <p className="host-note">No round running. Guests can use the whole app.</p>}
        {status === 'countdown' && (
          <>
            <div className="admin-count" role="timer" aria-live="off">
              {Math.max(0, secondsLeft)}
            </div>
            <p className="host-note">Guest phones are locked and counting down. It goes live at 0.</p>
            <button type="button" className="link danger" onClick={toLobby} disabled={busy}>
              Cancel
            </button>
          </>
        )}
        {lastError && (
          <p className="host-note" role="alert">
            {lastError}
          </p>
        )}
      </div>

      <NextUp game={game} notify={notify} />
      {status === 'idle' && <StartRound game={game} notify={notify} />}
      {status === 'live' && (
        <EndRound
          game={game}
          quiz={quiz}
          teamsState={teamsState}
          notify={notify}
          onOpenQuiz={onOpenQuiz}
          onLobby={() => {
            if (window.confirm('Cancel this round without drawing anyone?')) toLobby()
          }}
        />
      )}
      {status === 'results' && (
        <Results game={game} teamsState={teamsState} players={players} notify={notify} onLobby={toLobby} />
      )}

      <GamesEditor game={game} notify={notify} />
    </>
  )
}
