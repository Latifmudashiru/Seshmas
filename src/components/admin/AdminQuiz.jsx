import { QUIZ_TITLE, quizStatusLine } from '../../quizLogic'

export default function AdminQuiz({ quiz, onOpenQuiz, onOpenQuizEditor }) {
  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">{QUIZ_TITLE}</h2>
      </div>
      <p className="host-quiz-status">{quizStatusLine(quiz?.summary)}</p>
      <p className="host-note">
        Pick {QUIZ_TITLE} in Games and the quiz starts by itself when the countdown ends. You can also run it by
        hand from here.
      </p>
      <button type="button" className="btn-luxury-gold" onClick={onOpenQuiz}>
        Open quiz controls
      </button>
      <button type="button" className="btn-luxury-outline host-btn-block" onClick={onOpenQuizEditor}>
        Edit questions
      </button>
    </div>
  )
}
