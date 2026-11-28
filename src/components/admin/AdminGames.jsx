import { useEffect, useRef, useState } from 'react'
import { Reorder, useDragControls } from 'framer-motion'
import { COUNTDOWN_MAX_S, COUNTDOWN_MIN_S, clampCountdown } from '../../gameLogic'
import Avatar from '../Avatar'
import DrinkerPanel from './DrinkerPanel'
import { preGamePhase, useNextGameClock } from '../../useNextGameClock'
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
      className="admin-game-item admin-game-draggable"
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
                {KIND_LABEL[g.kind] || g.kind}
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
      <p className="host-note">This is the running order. Drag the handle to reorder. Guests only see the next game that hasn&apos;t been played yet.</p>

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
              initial={{ title: g.title, description: g.description || '', kind: g.kind, active: true }}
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
  const [winnerId, setWinnerId] = useState(null) // null = not picked yet, '' = no winner
  const [points, setPoints] = useState('')

  const drinkingTeams = winnerId === null ? [] : teams.filter((t) => t.id !== winnerId && t.memberCount > 0)
  const drinkers = drinkingTeams.flatMap((t) => t.drinkers || [])
  const winner = teams.find((t) => t.id === winnerId) || null

  async function end() {
    if (winnerId === null) return
    const res = await actions.endWinner({
      winnerTeamId: winnerId || null,
      winnerPoints: winnerId ? Number(points) || 0 : 0,
      drinkerIds: drinkers.map((d) => d.id),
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

      <div className="host-card luxury-card end-round-card">
        <div className="section-title-row">
          <h2 className="dash-section-title">End the game</h2>
          <span className="section-caption-tag">{title}</span>
        </div>

        {teams.length === 0 && <p className="host-note">There are no teams yet. Create some in the Teams section.</p>}

        <div className="er-step">
          <span className="er-label">Who won? Every other team&apos;s dedicated drinkers drink</span>
          <div className="er-teams">
            {teams.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`er-team ${winnerId === t.id ? 'is-picked is-win' : winnerId !== null ? 'is-dim' : ''}`}
                style={{ '--team': t.color || '#DDA83A' }}
                onClick={() => setWinnerId(t.id)}
              >
                {t.name}
              </button>
            ))}
            <button
              type="button"
              className={`er-team is-none ${winnerId === '' ? 'is-picked' : ''}`}
              onClick={() => setWinnerId('')}
            >
              No winner · all drink
            </button>
          </div>
        </div>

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

        {winnerId !== null && (
          <div className="er-step">
            <span className="er-label">Drinking ({drinkers.length})</span>
            {drinkers.length === 0 ? (
              <p className="host-note">No dedicated drinkers on the other teams.</p>
            ) : (
              <ul className="er-drinkers">
                {drinkingTeams.map((t) =>
                  (t.drinkers || []).map((d) => (
                    <li key={d.id} style={{ '--team': t.color || '#DDA83A' }}>
                      <Avatar player={d} size={26} />
                      <span>{d.name}</span>
                    </li>
                  )),
                )}
              </ul>
            )}
          </div>
        )}

        <button type="button" className="btn-luxury-gold er-go" onClick={end} disabled={busy || winnerId === null}>
          {busy
            ? 'Ending...'
            : winnerId === null
              ? 'Tap the winning team'
              : winner
                ? `End game · ${winner.name} wins`
                : 'End game · everyone drinks'}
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
      ) : round?.ended_at ? (
        <p className="host-intro">{winner ? 'Every other team’s dedicated drinkers drink:' : 'No winner, everyone’s dedicated drinkers drink:'}</p>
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
function TvStatus({ game, quiz, teams, notify, onCancel }) {
  const { status, title, secondsLeft, busy, lastError, kind, nextGame, nextGameAt, serverOffsetMs, tvView, actions } = game
  const left = useNextGameClock(nextGameAt, serverOffsetMs, status === 'idle')
  const phase = status === 'idle' && nextGame ? preGamePhase(left) : null
  const drinkersChosen = teams.some((t) => t.drinker_id || t.drinker2_id)
  const quizOn = quiz?.available && (quiz.status === 'question' || quiz.status === 'reveal')
  const [saving, setSaving] = useState(false)
  // tick while a game is live so the "what's on the TV" line follows the TV's own timing
  const [, setTick] = useState(0)
  useEffect(() => {
    if (status !== 'live') return undefined
    const id = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [status])

  let now
  let next
  let live = status !== 'idle' || !!phase
  if (status === 'countdown') {
    now = `Countdown · ${Math.max(0, secondsLeft)}`
    next = `${title} reveal, then the dedicated drinkers`
  } else if (status === 'live' && kind === 'quiz') {
    now = 'Sesh Quiz'
    next = 'Results, when you end the round'
  } else if (status === 'live') {
    const liveAt = Date.parse(game.state?.started_at || '') + (Number(game.state?.countdown_s) || 0) * 1000
    const since = Number.isFinite(liveAt) ? Date.now() + (serverOffsetMs || 0) - liveAt : Infinity
    if (since < 4000) {
      now = `Game on · ${title}`
      next = 'Dedicated drinkers roll'
    } else if (since < 16000 && drinkersChosen) {
      now = 'Dedicated drinkers · rolling'
      next = `Now playing · ${title}`
    } else {
      now = `Now playing · ${title}`
      next = 'Results, when you end the game below'
    }
  } else if (status === 'results') {
    now = `Results · ${title}`
    next = 'Lobby, when you go back to the lobby'
  } else if (quizOn) {
    now = 'Sesh Quiz'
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
      <TvStatus game={game} quiz={quiz} teams={teamsState?.teams || []} notify={notify} onCancel={toLobby} />

      {status === 'idle' && <NextUp game={game} notify={notify} />}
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
      {(status === 'countdown' || status === 'live') && (
        <DrinkerPanel
          teams={teamsState?.teams || []}
          notify={notify}
          note="Picked automatically. Tap a name to reroll it, e.g. if they don't drink."
        />
      )}
      {status === 'results' && (
        <Results game={game} teamsState={teamsState} players={players} notify={notify} onLobby={toLobby} />
      )}

      <GamesEditor game={game} notify={notify} />
    </>
  )
}
