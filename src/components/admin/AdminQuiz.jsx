import { quizStatusLine } from '../../quizLogic'
import QuizSetToggle from '../QuizSetToggle'

export default function AdminQuiz({ quiz, onOpenQuiz, onOpenQuizEditor }) {
  return (
    <div className="host-card luxury-card">
      <div className="section-title-row">
        <h2 className="dash-section-title">{quiz?.quizTitle || 'Sesh Quiz'}</h2>
      </div>
      {quiz?.status === 'idle' && (
        <div className="quiz-set-toggle-wrap">
          <QuizSetToggle value={quiz.selectedSet} onChange={quiz.setSelectedSet} />
        </div>
      )}
      <p className="host-quiz-status">{quizStatusLine(quiz?.summary)}</p>
      <p className="host-note">
        Pick the Sesh Quiz or Kahoot in Games and the quiz starts by itself when the countdown ends. You can also
        run the selected one by hand from here.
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
