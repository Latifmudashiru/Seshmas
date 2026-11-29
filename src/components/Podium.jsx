import Avatar from './Avatar'
import TeamSymbol from './TeamSymbol'

const PLACES = ['gold', 'silver', 'bronze']

// Gold crown with a Christmas star, sits above the winner on the grand podium.
function Crown() {
  return (
    <svg className="pod-crown" viewBox="0 0 64 44" aria-hidden="true">
      <defs>
        <linearGradient id="podCrownGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF1C2" />
          <stop offset="0.5" stopColor="#F4DB8D" />
          <stop offset="1" stopColor="#B8862B" />
        </linearGradient>
      </defs>
      <path d="M32 1 L34.2 6.4 L40 7 L35.6 10.6 L37 16 L32 13 L27 16 L28.4 10.6 L24 7 L29.8 6.4 Z" fill="#FFF4CF" />
      <path
        d="M6 20 L18 30 L32 14 L46 30 L58 20 L54 40 L10 40 Z"
        fill="url(#podCrownGold)"
        stroke="#8A5E14"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect x="10" y="37" width="44" height="5" rx="2" fill="#B8862B" />
      <circle cx="6" cy="19" r="3" fill="#F4DB8D" />
      <circle cx="58" cy="19" r="3" fill="#F4DB8D" />
      <circle cx="32" cy="29" r="3.4" fill="#D90429" stroke="#5E000D" strokeWidth="0.8" />
      <circle cx="20" cy="33" r="2.2" fill="#1E653D" />
      <circle cx="44" cy="33" r="2.2" fill="#1E653D" />
    </svg>
  )
}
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
// grand       adds the crown, spotlight, stage and festive trimmings (the team podium).
export default function Podium({ entries, showValues = false, onSelect, variant = 'player', className = '', grand = false }) {
  const top = (entries || []).slice(0, 3)
  if (top.length === 0) return null

  return (
    <div className={`podium ${grand ? 'podium-grand' : ''} ${className}`.trim()}>
      {grand && <span className="pod-spotlight" aria-hidden="true" />}
      {top.map((e, i) => {
        const rank = Math.min(3, Math.max(1, e.rank || i + 1))
        const who = (
          <>
            {grand && i === 0 && <Crown />}
            {variant === 'team' ? (
              <span
                className="pod-team-badge"
                style={{
                  backgroundColor: e.color || 'var(--gold)',
                  '--team': e.color || '#DDA83A',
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
              {variant === 'team' && <TeamSymbol team={e} />}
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
              {grand && <span className="pod-ribbon" style={e.color ? { background: e.color } : undefined} aria-hidden="true" />}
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
      {grand && <span className="pod-stage" aria-hidden="true" />}
    </div>
  )
}
