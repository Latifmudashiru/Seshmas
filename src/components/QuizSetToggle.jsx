import { QUIZ_SETS, quizSetTitle } from '../quizLogic'

// Sesh Quiz / Kahoot switch for admins (which question set to edit or start by hand).
export default function QuizSetToggle({ value, onChange, disabled = false }) {
  return (
    <div className="quiz-set-toggle" role="group" aria-label="Quiz set">
      {QUIZ_SETS.map((set) => (
        <button
          key={set}
          type="button"
          className={`quiz-set-btn ${value === set ? 'is-on' : ''}`}
          aria-pressed={value === set}
          disabled={disabled}
          onClick={() => onChange(set)}
        >
          {quizSetTitle(set)}
        </button>
      ))}
    </div>
  )
}
