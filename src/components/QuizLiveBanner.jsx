import { QUIZ_TITLE } from '../quizLogic'

// Floating "Kahoot Sesh is live" strip shown to everyone while a question or reveal is on.
export default function QuizLiveBanner({ summary, isAdmin = false, raised = false, onOpen }) {
  const total = summary?.runQuestionCount || summary?.questionCount || 0
  const n = summary?.questionNumber || 0
  const progress = `Question ${n} of ${total || '?'}`
  const sub = summary?.status === 'reveal' ? `Answer revealed · ${progress}` : progress

  return (
    <div className={`quiz-banner ${raised ? 'is-raised' : ''}`} role="status">
      <i className="status-dot-pulse quiz-banner-dot" aria-hidden="true" />
      <div className="quiz-banner-text">
        <strong>{summary?.title || QUIZ_TITLE} is live</strong>
        <span>{sub}</span>
      </div>
      <button type="button" className="quiz-banner-btn" onClick={onOpen}>
        {isAdmin ? 'Open' : 'Join'}
      </button>
    </div>
  )
}
