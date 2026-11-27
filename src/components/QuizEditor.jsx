import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_TIME_LIMIT_S,
  OPTION_LETTERS,
  OPTION_MAX,
  PROMPT_MAX,
  validateQuestion,
} from '../quizLogic'
import { IconBack } from './Icons'

const TIME_CHOICES = [10, 15, 20, 30, 45, 60, 90, 120]

const emptyDraft = () => ({
  id: null,
  prompt: '',
  options: ['', '', '', ''],
  correct_index: null,
  time_limit_s: DEFAULT_TIME_LIMIT_S,
})

const draftFrom = (q) => ({
  id: q.id,
  prompt: q.prompt || '',
  options: [0, 1, 2, 3].map((i) => q.options?.[i] ?? ''),
  correct_index: q.correct_index,
  time_limit_s: q.time_limit_s || DEFAULT_TIME_LIMIT_S,
})

function QuestionForm({ initial, locked, onSave, onCancel }) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const rootRef = useRef(null)
  const promptRef = useRef(null)

  useEffect(() => {
    rootRef.current?.scrollIntoView?.({ block: 'nearest' })
    promptRef.current?.focus({ preventScroll: true })
  }, [])

  const editing = initial.id !== null
  const times = TIME_CHOICES.includes(draft.time_limit_s)
    ? TIME_CHOICES
    : [...TIME_CHOICES, draft.time_limit_s].sort((a, b) => a - b)

  function setOption(i, value) {
    setDraft((d) => ({ ...d, options: d.options.map((o, k) => (k === i ? value : o)) }))
  }

  async function submit(e) {
    e.preventDefault()
    if (saving || locked) return
    const bad = validateQuestion(draft)
    if (bad) {
      setError(bad)
      return
    }
    setError('')
    setSaving(true)
    const res = await onSave(draft)
    setSaving(false)
    if (res?.error) setError(res.error)
  }

  return (
    <form className="quiz-form luxury-card" onSubmit={submit} ref={rootRef} noValidate>
      <fieldset className="quiz-fieldset" disabled={locked || saving}>
        <legend className="quiz-form-title">{editing ? 'Edit question' : 'New question'}</legend>

        <label className="quiz-field">
          <span className="quiz-label">Question</span>
          <textarea
            ref={promptRef}
            className="quiz-input quiz-textarea"
            rows={3}
            maxLength={PROMPT_MAX}
            value={draft.prompt}
            onChange={(e) => setDraft((d) => ({ ...d, prompt: e.target.value }))}
            placeholder="Write the question"
          />
          <span className="quiz-counter">
            {draft.prompt.length}/{PROMPT_MAX}
          </span>
        </label>

        <div className="quiz-field">
          <span className="quiz-label">Answers (mark the correct one)</span>
          <div className="quiz-edit-opts">
            {OPTION_LETTERS.map((letter, i) => {
              const isCorrect = draft.correct_index === i
              return (
                <div className={`quiz-edit-opt ${isCorrect ? 'is-correct' : ''}`} key={letter}>
                  <span className={`quiz-badge quiz-badge-${i}`} aria-hidden="true">
                    {letter}
                  </span>
                  <input
                    type="text"
                    className="quiz-input"
                    maxLength={OPTION_MAX}
                    value={draft.options[i]}
                    onChange={(e) => setOption(i, e.target.value)}
                    aria-label={`Option ${letter}`}
                    placeholder={`Option ${letter}`}
                  />
                  <label className="quiz-correct">
                    <input
                      type="radio"
                      name="quiz-correct-option"
                      checked={isCorrect}
                      onChange={() => setDraft((d) => ({ ...d, correct_index: i }))}
                      aria-label={`Mark ${letter} as correct`}
                    />
                    <span className="quiz-correct-mark">Correct</span>
                  </label>
                </div>
              )
            })}
          </div>
        </div>

        <label className="quiz-field">
          <span className="quiz-label">Time limit</span>
          <select
            className="quiz-input quiz-select"
            value={draft.time_limit_s}
            onChange={(e) => setDraft((d) => ({ ...d, time_limit_s: Number(e.target.value) }))}
          >
            {times.map((t) => (
              <option key={t} value={t}>
                {t} seconds
              </option>
            ))}
          </select>
        </label>

        {error && (
          <p className="quiz-form-error" role="alert">
            {error}
          </p>
        )}

        <div className="quiz-form-actions">
          <button type="submit" className="btn-luxury-gold">
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button type="button" className="btn-luxury-outline quiz-btn-block" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  )
}

export default function QuizEditor({ quiz, isHost, onBack }) {
  const { questions, status, loaded, available, actions, busy } = quiz
  const [form, setForm] = useState(null) // null | draft (id null = new, shown on top)
  const [notice, setNotice] = useState(null)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const locked = status === 'question' || status === 'reveal'

  function toast(text) {
    clearTimeout(timer.current)
    setNotice(text)
    timer.current = setTimeout(() => setNotice(null), 6000)
  }

  const header = (
    <header className="overlay-head">
      <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
        <IconBack size={22} />
      </button>
      <span className="overlay-title">Quiz Questions</span>
      <div className="quiz-head-slot" />
    </header>
  )

  if (!isHost) {
    return (
      <div className="profile-view quiz-view">
        {header}
        <div className="overlay-scroll">
          <div className="quiz-body">
            <div className="quiz-card luxury-card">
              <p className="quiz-muted">Only hosts can edit questions.</p>
              <button type="button" className="btn-luxury-outline quiz-btn-block" onClick={onBack}>
                Back
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!loaded || !available) {
    return (
      <div className="profile-view quiz-view">
        {header}
        <div className="overlay-scroll">
          <div className="quiz-body">
            <div className="quiz-card luxury-card">
              <p className="quiz-muted" role="status">
                {!loaded
                  ? 'Loading Sesh Quiz...'
                  : 'The quiz tables are missing. Run PART 4 of supabase/schema.sql in Supabase, then reload.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  async function save(draft) {
    const input = {
      prompt: draft.prompt,
      options: draft.options,
      correct_index: draft.correct_index,
      time_limit_s: draft.time_limit_s,
    }
    const res = draft.id ? await actions.update(draft.id, input) : await actions.add(input)
    if (!res?.error) setForm(null)
    return res
  }

  async function handleDelete(q) {
    if (!window.confirm('Delete this question?')) return
    const res = await actions.remove(q.id)
    if (res?.error) toast(res.error)
    else if (form && form.id === q.id) setForm(null)
  }

  async function handleMove(q, delta) {
    const res = await actions.move(q.id, delta)
    if (res?.error) toast(res.error)
  }

  async function handleSamples() {
    const res = await actions.loadSamples()
    if (res?.error) toast(res.error)
  }

  const off = locked || busy
  const n = questions.length

  return (
    <div className="profile-view quiz-view">
      {header}

      <div className="overlay-scroll">
        <div className="quiz-body">
          {locked && (
            <div className="quiz-lock luxury-card" role="status">
              Editing is locked while the quiz is running.
            </div>
          )}

          {notice && (
            <div className="team-toast-banner quiz-toast is-error" role="alert">
              {notice}
            </div>
          )}

          <div className="quiz-list-head">
            <h2 className="dash-section-title">{n === 1 ? '1 question' : `${n} questions`}</h2>
            <button
              type="button"
              className="btn-luxury-outline quiz-add-btn"
              onClick={() => setForm(emptyDraft())}
              disabled={off || (form !== null && form.id === null)}
            >
              Add question
            </button>
          </div>

          {form && form.id === null && (
            <QuestionForm
              key="new"
              initial={form}
              locked={locked}
              onSave={save}
              onCancel={() => setForm(null)}
            />
          )}

          {n === 0 ? (
            <div className="quiz-card luxury-card">
              <p className="quiz-muted">No questions yet.</p>
              <button type="button" className="btn-luxury-gold" onClick={handleSamples} disabled={off}>
                Load 15 sample questions
              </button>
            </div>
          ) : (
            <ol className="quiz-q-list">
              {questions.map((q, i) =>
                form && form.id === q.id ? (
                  <li key={q.id}>
                    <QuestionForm
                      key={`edit-${q.id}`}
                      initial={form}
                      locked={locked}
                      onSave={save}
                      onCancel={() => setForm(null)}
                    />
                  </li>
                ) : (
                  <li key={q.id} className="quiz-q-card luxury-card">
                    <div className="quiz-q-top">
                      <span className="quiz-pill">Q{i + 1}</span>
                      <span className="quiz-chip">{q.time_limit_s || DEFAULT_TIME_LIMIT_S}s</span>
                    </div>
                    <p className="quiz-q-prompt">{q.prompt}</p>
                    <p className="quiz-q-answer">
                      Answer: {OPTION_LETTERS[q.correct_index]} · {q.options?.[q.correct_index]}
                    </p>
                    <div className="quiz-q-actions">
                      <button
                        type="button"
                        className="btn-luxury-outline quiz-mini-btn"
                        onClick={() => handleMove(q, -1)}
                        disabled={off || i === 0}
                        aria-label={`Move question ${i + 1} up`}
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="btn-luxury-outline quiz-mini-btn"
                        onClick={() => handleMove(q, 1)}
                        disabled={off || i === n - 1}
                        aria-label={`Move question ${i + 1} down`}
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        className="btn-luxury-outline quiz-mini-btn"
                        onClick={() => setForm(draftFrom(q))}
                        disabled={off}
                        aria-label={`Edit question ${i + 1}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn-luxury-outline quiz-mini-btn is-danger"
                        onClick={() => handleDelete(q)}
                        disabled={off}
                        aria-label={`Delete question ${i + 1}`}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}
