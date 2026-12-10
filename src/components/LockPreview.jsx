import { useState } from 'react'
import GameLock from './GameLock'

// /?preview — the end-of-round phone screen with made-up guests, so admins can see what
// guests see without running a round. Reads nothing from the database.

const TEAMS = [
  { id: 't-red', name: 'Reindeer Rebels', color: '#e5484d', symbol: 'reindeer' },
  { id: 't-green', name: 'Tree Huggers', color: '#30a46c', symbol: 'tree' },
  { id: 't-blue', name: 'Snow Squad', color: '#3e8ef7', symbol: 'snowflake' },
]

const PLAYERS = [
  { id: 'p-you', name: 'You', team_id: 't-red', no_drink: false },
  { id: 'p-sam', name: 'Sam', team_id: 't-red', no_drink: false },
  { id: 'p-jo', name: 'Jo', team_id: 't-red', no_drink: true },
  { id: 'p-alex', name: 'Alex', team_id: 't-green', no_drink: false },
  { id: 'p-kim', name: 'Kim', team_id: 't-blue', no_drink: false },
]

// Each scenario: who "you" are and who got drawn from the losing team (Reindeer Rebels).
const SCENARIOS = [
  { key: 'drink', label: 'You drink', me: 'p-you', picked: ['p-you', 'p-jo'] },
  { key: 'lemon', label: 'Lemon shot', me: 'p-jo', picked: ['p-jo', 'p-sam'] },
  { key: 'lost', label: 'Lost, not drawn', me: 'p-you', picked: ['p-sam', 'p-jo'] },
  { key: 'win', label: 'Winner', me: 'p-alex', picked: ['p-you', 'p-jo'] },
  { key: 'safe', label: 'Safe', me: 'p-kim', picked: ['p-you', 'p-jo'] },
]

export default function LockPreview() {
  const [key, setKey] = useState('drink')
  const s = SCENARIOS.find((x) => x.key === key)
  const players = PLAYERS.map((p) => (p.id === s.me ? { ...p, name: `${p.name} (you)` } : p))
  const game = {
    status: 'results',
    kind: 'party',
    title: 'Beer Pong',
    round: { loser_team_id: 't-red', winner_team_id: 't-green', picked_player_ids: s.picked },
  }

  return (
    <>
      <GameLock key={key} game={game} quiz={{ available: false }} players={players} teams={TEAMS} playerId={s.me} />
      <nav className="lock-preview-bar" aria-label="Preview scenarios">
        {SCENARIOS.map((x) => (
          <button key={x.key} type="button" className={x.key === key ? 'is-on' : ''} onClick={() => setKey(x.key)}>
            {x.label}
          </button>
        ))}
      </nav>
    </>
  )
}
