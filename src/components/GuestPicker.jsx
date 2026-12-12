import { useMemo, useState } from 'react'
import Avatar from './Avatar'
import { IconCheck, IconSearch } from './Icons'

// A searchable list of guests (photo + name). Purely controlled: the parent owns `value` (the
// chosen guest id) and gets onChange(id) when a row is tapped. No data fetching, so the awards
// vote and the pick-a-guest quests can share it.
//
//   players     the guests to choose from ({ id, name, ... })
//   value       the chosen guest id (or null)
//   onChange    called with the tapped guest's id
//   excludeIds  guests that can not be chosen (e.g. yourself)
//   maxHeight   optional max height of the scrollable list (number = px, or any CSS length);
//               without it the list fills whatever height its parent gives it
export default function GuestPicker({
  players,
  value = null,
  onChange,
  excludeIds = [],
  placeholder = 'Search guests',
  emptyText = 'No guests found',
  maxHeight,
}) {
  const [query, setQuery] = useState('')

  const excludeKey = (excludeIds || []).join('|')
  const rows = useMemo(() => {
    const skip = new Set(excludeKey ? excludeKey.split('|') : [])
    const q = query.trim().toLowerCase()
    return (players || [])
      .filter((p) => p && p.id && !skip.has(p.id))
      .filter((p) => !q || String(p.name || '').toLowerCase().includes(q))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
  }, [players, excludeKey, query])

  const listStyle = maxHeight == null ? undefined : { maxHeight: typeof maxHeight === 'number' ? `${maxHeight}px` : maxHeight }

  return (
    <div className="guest-picker">
      <div className="guest-picker-search">
        <IconSearch size={20} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {query && (
          <button type="button" className="guest-picker-clear" onClick={() => setQuery('')} aria-label="Clear search">
            <span aria-hidden="true">&times;</span>
          </button>
        )}
      </div>

      <ul className="guest-picker-list" style={listStyle}>
        {rows.length === 0 ? (
          <li className="guest-picker-empty">{emptyText}</li>
        ) : (
          rows.map((p) => {
            const picked = p.id === value
            return (
              <li key={p.id}>
                <button
                  type="button"
                  className={`guest-picker-row ${picked ? 'is-picked' : ''}`}
                  aria-pressed={picked}
                  onClick={() => onChange?.(p.id)}
                >
                  <Avatar player={p} size={40} />
                  <span className="guest-picker-name">{p.name}</span>
                  {picked && (
                    <span className="guest-picker-check" aria-hidden="true">
                      <IconCheck size={18} />
                    </span>
                  )}
                </button>
              </li>
            )
          })
        )}
      </ul>
    </div>
  )
}
