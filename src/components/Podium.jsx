import Avatar from './Avatar'

const PLACES = ['gold', 'silver', 'bronze']
const ROMAN_NUMERALS = ['I', 'II', 'III']

// The top-3 podium (the original leaderboard / quiz-final markup and class names), as ONE
// reusable component. Styles live in screens.css (.podium / .pod*) and quiz.css (.quiz-podium).
//
// entries   already ranked, best first: { id, name, rank?, value?, player? | color? }.
//           Only the first 3 are shown. The first is the centre block, the 2nd left, the 3rd right,
//           even on a tie (`rank` drives the numeral and medal, so ties read 1, 1, 3).
// showValues  show the points under the numeral (admins only; everyone else just sees the order).
// onSelect    optional: makes the name/photo tappable, called with the entry's id.
// variant     'player' shows the player's photo/avatar; 'team' shows a team-coloured initial badge.
// className   extra classes for the wrapper, e.g. 'quiz-podium' for the shaded silver/bronze blocks.
export default function Podium({ entries, showValues = false, onSelect, variant = 'player', className = '' }) {
  const top = (entries || []).slice(0, 3)
  if (top.length === 0) return null

  return (
    <div className={`podium ${className}`.trim()}>
      {top.map((e, i) => {
        const rank = Math.min(3, Math.max(1, e.rank || i + 1))
        const who = (
          <>
            {variant === 'team' ? (
              <span
                className="pod-team-badge"
                style={{
                  backgroundColor: e.color || 'var(--gold)',
                  boxShadow: `0 4px 14px ${e.color || '#DDA83A'}66`,
                  width: i === 0 ? 56 : 46,
                  height: i === 0 ? 56 : 46,
                  fontSize: i === 0 ? 22 : 18,
                }}
                aria-hidden="true"
              >
                {String(e.name || '?').trim().charAt(0).toUpperCase()}
              </span>
            ) : (
              <Avatar player={e.player || { id: e.id, name: e.name }} size={i === 0 ? 64 : 52} />
            )}
            <strong className="pod-name" style={variant === 'team' ? { color: e.color, fontFamily: 'var(--font-heading)' } : undefined}>
              {e.name}
            </strong>
          </>
        )
        return (
          <div className={`pod pod-${i + 1} ${PLACES[rank - 1]}`} key={e.id}>
            {onSelect ? (
              <button type="button" className="pod-who" onClick={() => onSelect(e.id)}>
                {who}
              </button>
            ) : (
              <div className="pod-who is-static">{who}</div>
            )}
            <div className="pod-block" style={variant === 'team' && e.color ? { boxShadow: `inset 0 4px 0 ${e.color}` } : undefined}>
              <span className="pod-place">{ROMAN_NUMERALS[rank - 1]}</span>
              {showValues && (
                <>
                  <span className="score">{e.value}</span>
                  <span className="pod-pts">PTS</span>
                </>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
