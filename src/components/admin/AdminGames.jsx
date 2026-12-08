import { useEffect, useRef, useState } from 'react'
import TeamSymbol from '../TeamSymbol'
import { Reorder, useDragControls } from 'framer-motion'
import {
  COUNTDOWN_MAX_S,
  COUNTDOWN_MIN_S,
  DEFAULT_DRAW,
  PENALTY_LABEL,
  clampCountdown,
  defaultDrawCount,
  penaltyOf,
} from '../../gameLogic'
import Avatar from '../Avatar'
import { IconVinegar } from '../Icons'
import { preGamePhase, useNextGameClock } from '../../useNextGameClock'
import { QUIZ_SETS, quizSetTitle, quizStatusLine } from '../../quizLogic'

const KIND_LABEL = { party: 'Party game', quiz: 'Quiz game' }
const kindLabel = (g) => (g.kind === 'quiz' ? quizSetTitle(g.quiz_set || 'sesh') : KIND_LABEL[g.kind] || g.kind)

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
          <option value="quiz">Quiz (on every phone)</option>
        </select>
      </label>
      {draft.kind === 'quiz' && (
        <label className="admin-field">
          <span>Questions</span>
          <select
            className="admin-select"
            value={draft.quiz_set || 'sesh'}
            onChange={(e) => setDraft({ ...draft, quiz_set: e.target.value })}
          >
            {QUIZ_SETS.map((set) => (
              <option key={set} value={set}>
                {quizSetTitle(set)} questions
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="admin-check">
        <input
          type="checkbox"
          checked={draft.active !== false}
          onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
        />
        <span>Active: guests, the TV and the Next game card can use it</span>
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

// Six-dot grip: press and drag it to move a game in the running order.
function GripIcon() {
  return (
    <svg width="14" height="20" viewBox="0 0 14 20" aria-hidden="true">
      {[4, 10, 16].map((y) => (
        <g key={y}>
          <circle cx="4" cy={y} r="1.8" fill="currentColor" />
          <circle cx="10" cy={y} r="1.8" fill="currentColor" />
        </g>
      ))}
    </svg>
  )
}

function GameRow({ g, i, editing, played, upNext, running, onEdit, onDelete, onDragEnd, children }) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={g.id}
      className={`admin-game-item admin-game-draggable ${g.active === false ? 'is-off' : ''}`}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDragEnd}
      whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(0,0,0,0.55)', backgroundColor: '#22080e', zIndex: 5 }}
      layout="position"
    >
      {editing ? (
        children
      ) : (
        <div className="admin-game-row">
          <button
            type="button"
            className="admin-drag-handle"
            onPointerDown={(e) => {
              e.preventDefault()
              controls.start(e)
            }}
            aria-label={`Drag to reorder ${g.title}`}
            title="Drag to reorder"
          >
            <GripIcon />
          </button>
          <div className="admin-game-body">
            <div className="admin-game-main">
              <strong>
                <span className="admin-game-num">{String(i + 1).padStart(2, '0')}</span> {g.title}
              </strong>
              <span className="admin-sub">
                {kindLabel(g)}
                {g.active === false && ' · switched off'}
                {played && ' · played'}
                {upNext && ' · up next'}
              </span>
              {g.description && <span className="admin-game-desc">{g.description}</span>}
            </div>
            <div className="admin-game-tools">
              <button type="button" className="admin-mini-btn" onClick={onEdit}>
                Edit
              </button>
              <button
                type="button"
                className="admin-mini-btn is-danger"
                onClick={onDelete}
                disabled={running}
                title={running ? 'This game is running right now' : undefined}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </Reorder.Item>
  )
}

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

  // local order while dragging; follows the server list whenever it changes
  const [order, setOrder] = useState(() => games.map((g) => g.id))
  const orderRef = useRef(order)
  orderRef.current = order
  const serverKey = games.map((g) => g.id).join(',')
  useEffect(() => {
    setOrder(serverKey ? serverKey.split(',') : [])
  }, [serverKey])
  const byId = Object.fromEntries(games.map((g) => [g.id, g]))
  const ordered = order.map((id) => byId[id]).filter(Boolean)

  async function saveOrder() {
    const ids = orderRef.current
    if (ids.join(',') === serverKey) return
    const res = await actions.reorderGames(ids)
    if (res?.error) {
      notify(res.error, true)
      setOrder(serverKey.split(','))
    }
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
      <p className="host-note">This is the running order. Drag the handle to reorder. Guests only see the next game that hasn&apos;t been played yet. A switched-off game is hidden everywhere; open Edit to switch it back on.</p>

      {games.length === 0 && <p className="host-note">No games yet. Add the first one below.</p>}
      <Reorder.Group axis="y" values={order} onReorder={setOrder} className="admin-game-list">
        {ordered.map((g, i) => (
          <GameRow
            key={g.id}
            g={g}
            i={i}
            editing={editingId === g.id}
            played={playedIds.includes(g.id)}
            upNext={nextGame?.id === g.id}
            running={runningId === g.id}
            onEdit={() => setEditingId(g.id)}
            onDelete={() => remove(g)}
            onDragEnd={saveOrder}
          >
            <GameForm
              initial={{ title: g.title, description: g.description || '', kind: g.kind, quiz_set: g.quiz_set || 'sesh', active: g.active !== false }}
              onSave={(draft) => save(g.id, draft)}
              onCancel={() => setEditingId(null)}
              submitLabel="Save game"
            />
          </GameRow>
        ))}
      </Reorder.Group>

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
  const [secs, setSecs] = useState(String(game.countdownS))
  const upNext = choices.find((g) => g.id === nextGame?.id) || null

  async function startNow() {
    if (!upNext) return
    const res = await actions.start(upNext, clampCountdown(secs))
    if (res?.error) notify(res.error, true)
    else if (res && !res.applied && !res.skipped) notify('Someone else just changed the round. Try again.', true)
  }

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
        <h2 className="dash-section-title">Next game</h2>
      </div>
      <NextTime game={game} notify={notify} />
      {choices.length === 0 ? (
        <p className="host-note">
          {activeGames.length === 0 ? 'No games yet.' : 'Every game has been played.'}
        </p>
      ) : (
        <>
          <p className="host-note">
            Tap a game to make it next. Guests see it coming up, and it starts by itself at the time above.
          </p>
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
                <span>{g.description || kindLabel(g)}</span>
              </button>
            ))}
          </div>
          {upNext && (
            <div className="next-start-now">
              <label className="admin-field">
                <span>
                  Or start it now · countdown ({COUNTDOWN_MIN_S}-{COUNTDOWN_MAX_S} s)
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
              <button type="button" className="btn-luxury-gold" onClick={startNow} disabled={busy || !!saving}>
                {busy ? 'Starting...' : `Start ${upNext.title} now`}
              </button>
              {upNext.kind === 'quiz' && <p className="host-note">The quiz starts by itself when the countdown hits 0.</p>}
            </div>
          )}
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

// ---------- live: end the round and draw ----------

// Stepper for how many of the losing team get drawn. `value` is clamped to 1..max by the caller.
function DrawCount({ value, max, onChange }) {
  return (
    <div className="er-stepper" role="group" aria-label="Players to draw">
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="Draw one fewer">
        -
      </button>
      <strong aria-live="polite">{value}</strong>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Draw one more">
        +
      </button>
    </div>
  )
}

// Guests on this team who ticked "I don't drink": if drawn they take a vinegar shot instead.
function VinegarNote({ team }) {
  const sober = (team?.members || []).filter((m) => m.no_drink)
  if (!sober.length) return null
  return (
    <p className="host-note">
      {sober.map((m) => m.name).join(', ')} {sober.length === 1 ? 'does not drink' : 'do not drink'}: if drawn, they take a shot of
      vinegar instead.
    </p>
  )
}

function EndRound({ game, quiz, teamsState, notify, onOpenQuiz, onLobby }) {
  const { actions, busy, title, kind } = game
  const teams = teamsState?.teams || []
  const [loserId, setLoserId] = useState(null)
  const [winnerId, setWinnerId] = useState('') // '' = no winner
  const [points, setPoints] = useState('')
  const [count, setCount] = useState(null) // null = the default (2, or everyone on a smaller team)

  const loser = teams.find((t) => t.id === loserId) || null
  const winner = teams.find((t) => t.id === winnerId) || null
  const maxN = loser?.memberCount || 0
  const n = Math.min(Math.max(1, count ?? defaultDrawCount(maxN)), Math.max(1, maxN))

  function pickLoser(id) {
    setLoserId(id)
    setCount(null)
    if (id === winnerId) setWinnerId('')
  }

  async function end() {
    if (!loser) return
    const res = await actions.draw({
      loserTeamId: loser.id,
      winnerTeamId: winnerId || null,
      winnerPoints: winnerId ? Number(points) || 0 : 0,
      pickCount: n,
    })
    if (res?.error) notify(res.error, true)
    else if (res && !res.applied && !res.skipped) notify('Someone else just changed the round.', true)
  }

  return (
    <>
      {kind === 'quiz' && (
        <div className="host-card luxury-card">
          <div className="section-title-row">
            <h2 className="dash-section-title">{quiz?.quizTitle || 'Sesh Quiz'}</h2>
          </div>
          <p className="host-quiz-status">{quizStatusLine(quiz?.summary)}</p>
          <button type="button" className="btn-luxury-gold" onClick={onOpenQuiz}>
            Open quiz controls
          </button>
        </div>
      )}

      <div className="host-card luxury-card end-round-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">End the round</h2>
          <span className="section-caption-tag">{title}</span>
        </div>

        {teams.length === 0 && <p className="host-note">There are no teams yet. Create some in the Teams section.</p>}

        <div className="er-step">
          <span className="er-label">Which team lost? {DEFAULT_DRAW} of them are drawn to drink</span>
          <div className="er-teams">
            {teams.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`er-team ${loserId === t.id ? 'is-picked is-lose' : loserId !== null ? 'is-dim' : ''}`}
                style={{ '--team': t.color || '#DDA83A' }}
                onClick={() => pickLoser(t.id)}
                disabled={t.memberCount === 0}
              >
                <TeamSymbol team={t} />
                {t.name}
                <small>{t.memberCount}</small>
              </button>
            ))}
          </div>
        </div>

        {loser && (
          <div className="er-step">
            <div className="er-step er-count-row">
              <span className="er-label">Players to draw from {loser.name}</span>
              <DrawCount value={n} max={maxN} onChange={(v) => setCount(Math.min(Math.max(1, v), maxN))} />
            </div>
            <VinegarNote team={loser} />
          </div>
        )}

        {loser && (
          <div className="er-step">
            <span className="er-label">Winning team (optional, gets the points)</span>
            <div className="er-teams">
              {teams
                .filter((t) => t.id !== loserId)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`er-team ${winnerId === t.id ? 'is-picked is-win' : winnerId !== '' ? 'is-dim' : ''}`}
                    style={{ '--team': t.color || '#DDA83A' }}
                    onClick={() => setWinnerId(winnerId === t.id ? '' : t.id)}
                  >
                    <TeamSymbol team={t} />
                    {t.name}
                  </button>
                ))}
            </div>
          </div>
        )}

        {winner && (
          <div className="er-step">
            <span className="er-label">Points for {winner.name}</span>
            <div className="er-chips">
              {[1, 3, 5, 10].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`er-chip ${Number(points) === v ? 'is-picked' : ''}`}
                  onClick={() => setPoints(String(v))}
                >
                  +{v}
                </button>
              ))}
              <input
                className="admin-input er-points-input"
                type="number"
                inputMode="numeric"
                step="1"
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                placeholder="0"
                aria-label="Points for the winner"
              />
            </div>
          </div>
        )}

        <button type="button" className="btn-luxury-gold er-go" onClick={end} disabled={busy || !loser}>
          {busy ? 'Drawing...' : loser ? `End round · draw ${n} from ${loser.name}` : 'Tap the losing team'}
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
  const [count, setCount] = useState(null)
  const maxN = loser?.memberCount || 0
  const n = Math.min(Math.max(1, count ?? (round?.pick_count || defaultDrawCount(maxN))), Math.max(1, maxN))

  async function redraw() {
    if (!loser) return
    const res = await actions.draw({
      loserTeamId: loser.id,
      winnerTeamId: winner?.id || null,
      pickCount: n,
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
          {picked.map((p) => {
            const penalty = penaltyOf(p)
            return (
              <li key={p.id} className="host-person-row is-static">
                <Avatar player={p} size={34} />
                <span className="host-person-name">{p.name}</span>
                <span className={`host-penalty is-${penalty}`}>
                  {penalty === 'vinegar' && <IconVinegar size={12} />}
                  {PENALTY_LABEL[penalty]}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {loser && (
        <div className="admin-redraw">
          <div className="er-step er-count-row">
            <span className="er-label">Players to draw</span>
            <DrawCount value={n} max={maxN} onChange={(v) => setCount(Math.min(Math.max(1, v), maxN))} />
          </div>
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

const TV_VIEWS = [
  { id: 'auto', label: 'Auto' },
  { id: 'lobby', label: 'Lobby' },
  { id: 'teams', label: 'Teams' },
  { id: 'quiz', label: 'Quiz board' },
]

const clock = (iso) => {
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
}

const mmss = (ms) => {
  const t = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = t % 60
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(sec).padStart(2, '0')}`
}

// What the TV is showing right now, what it shows next, and the TV controls.
function TvStatus({ game, quiz, notify, onCancel }) {
  const { status, title, secondsLeft, busy, lastError, kind, nextGame, nextGameAt, serverOffsetMs, tvView, actions } = game
  const left = useNextGameClock(nextGameAt, serverOffsetMs, status === 'idle')
  const phase = status === 'idle' && nextGame ? preGamePhase(left) : null
  const quizOn = quiz?.available && (quiz.status === 'question' || quiz.status === 'reveal')
  const [saving, setSaving] = useState(false)
  let now
  let next
  let live = status !== 'idle' || !!phase
  if (status === 'countdown') {
    now = `Countdown · ${Math.max(0, secondsLeft)}`
    next = `${title} reveal, then now playing`
  } else if (status === 'live' && kind === 'quiz') {
    now = title || 'Quiz'
    next = 'Results, when you end the round'
  } else if (status === 'live') {
    now = `Now playing · ${title}`
    next = 'Results, when you end the round below'
  } else if (status === 'results') {
    now = `Results · ${title}`
    next = 'Lobby, when you go back to the lobby'
  } else if (quizOn) {
    now = quiz.quizTitle || 'Sesh Quiz'
    next = 'Follows the quiz'
  } else if (phase === 'count') {
    now = `Next game in ${Math.max(1, Math.ceil(left / 1000))}`
    next = `${nextGame.title} countdown`
  } else if (phase === 'tv') {
    now = `Up next · ${nextGame.title}`
    next = 'Start the round below'
  } else {
    now = tvView === 'teams' ? 'Team standings' : tvView === 'quiz' ? 'Quiz leaderboard' : 'Lobby'
    if (nextGame && left != null && left > 0) next = `${nextGame.title} starts by itself at ${clock(nextGameAt)} (in ${mmss(left)})`
    else if (nextGame) next = `${nextGame.title} · set a time or start it below`
    else next = 'No games left in the line-up'
  }

  async function pickView(view) {
    if (view === tvView || saving) return
    setSaving(true)
    const res = await actions.setTvView(view)
    setSaving(false)
    if (res?.error) notify(res.error, true)
  }

  function openTv() {
    window.open(window.location.origin + window.location.pathname + '?tv', '_blank', 'noopener')
  }

  return (
    <div className="host-card luxury-card tv-status-card">
      <div className="tv-status-head">
        <span className="brand-presents-text">ON THE TV</span>
        <button type="button" className="tv-status-open" onClick={openTv}>
          Open TV ↗
        </button>
      </div>

      <div className="tv-status-screen">
        <span className={`tv-status-dot ${live ? 'is-live' : ''}`} aria-hidden="true" />
        <strong className="tv-status-now">{now}</strong>
      </div>
      <p className="tv-status-next">
        <span>NEXT</span> {next}
      </p>

      {status === 'idle' && (
        <div className="tv-status-views" role="radiogroup" aria-label="What the TV shows between games">
          {TV_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={tvView === v.id}
              className={`tv-status-view ${tvView === v.id ? 'is-picked' : ''}`}
              onClick={() => pickView(v.id)}
              disabled={saving}
            >
              {v.label}
            </button>
          ))}
        </div>
      )}

      {status === 'countdown' && (
        <button type="button" className="link danger tv-status-cancel" onClick={onCancel} disabled={busy}>
          Cancel countdown
        </button>
      )}
      {lastError && (
        <p className="host-note" role="alert">
          {lastError}
        </p>
      )}
    </div>
  )
}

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
      <TvStatus game={game} quiz={quiz} notify={notify} onCancel={toLobby} />

      {status === 'idle' && <NextUp game={game} notify={notify} />}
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
