// Sesh Quiz data actions. Every function takes the client first (real supabase client or the
// offline demo client) and NEVER throws: failures come back as `error: '<message>'`.
//
// Transitions use compare-and-set on quiz_state.version, so two hosts pressing the same button
// can't both move the quiz: the loser gets `applied: false` and the UI refreshes via realtime.
import { uuid } from './uuid.js'
import {
  awardKey,
  awardNote,
  normalizeQuestion,
  quizPoints,
  sortQuestions,
  validateQuestion,
  SEED_QUESTIONS,
} from './quizLogic.js'

export const QUIZ_STATE_ID = 1

const msg = (e) => (e ? e.message || String(e) : null)
const lookup = (byId, id) => (byId instanceof Map ? byId.get(id) : byId ? byId[id] : undefined)
const hasEntries = (byId) => (byId instanceof Map ? byId.size > 0 : !!byId && Object.keys(byId).length > 0)

// ---------- reads ----------

export async function fetchQuizState(client) {
  try {
    const { data, error } = await client.from('quiz_state').select('*').eq('id', QUIZ_STATE_ID).maybeSingle()
    return { data: data ?? null, error: msg(error) }
  } catch (e) {
    return { data: null, error: msg(e) }
  }
}

export async function fetchQuestions(client) {
  try {
    const { data, error } = await client.from('quiz_questions').select('*')
    return { data: sortQuestions(data || []), error: msg(error) }
  } catch (e) {
    return { data: [], error: msg(e) }
  }
}

export async function fetchAnswers(client, runId) {
  if (!runId) return { data: [], error: null }
  try {
    const { data, error } = await client.from('quiz_answers').select('*').eq('run_id', runId)
    return { data: data || [], error: msg(error) }
  } catch (e) {
    return { data: [], error: msg(e) }
  }
}

// ---------- transitions ----------

// Compare-and-set: only succeeds if nobody changed quiz_state since `state` was read.
async function cas(client, state, patch) {
  if (!state || typeof state.version !== 'number') return { error: 'Quiz is not ready yet.', applied: false }
  const { data, error } = await client
    .from('quiz_state')
    .update({ ...patch, version: state.version + 1, updated_at: new Date().toISOString() })
    .eq('id', QUIZ_STATE_ID)
    .eq('version', state.version)
    .select()
  if (error) return { error: msg(error), applied: false }
  return { error: null, applied: Array.isArray(data) && data.length > 0 }
}

export async function startQuiz(client, state, questions) {
  try {
    if (!state || (state.status !== 'idle' && state.status !== 'finished')) {
      return { error: null, applied: false, runId: null }
    }
    const ids = sortQuestions(questions || []).filter((q) => !validateQuestion(q)).map((q) => q.id)
    if (!ids.length) return { error: 'Add at least one question first.', applied: false, runId: null }
    const runId = uuid()
    const res = await cas(client, state, {
      status: 'question',
      run_id: runId,
      question_ids: ids,
      question_number: 1,
      current_question_id: ids[0],
      started_at: new Date().toISOString(),
    })
    return { error: res.error, applied: res.applied, runId: res.applied ? runId : null }
  } catch (e) {
    return { error: msg(e), applied: false, runId: null }
  }
}

// Turn one question's answers into rows in the MAIN scores table. Idempotent: the unique
// award_key (run + question + player) means a repeated call inserts nothing new.
export async function awardQuestion(client, { runId, questionId, questionNumber, question }) {
  try {
    if (!runId || !questionId || !question) return { error: null, awarded: 0 }
    const { data, error } = await client
      .from('quiz_answers')
      .select('*')
      .eq('run_id', runId)
      .eq('question_id', questionId)
    if (error) return { error: msg(error), awarded: 0 }
    const rows = (data || [])
      .map((a) => ({
        player_id: a.player_id,
        points: quizPoints(a, question),
        note: awardNote(questionNumber),
        award_key: awardKey(runId, questionId, a.player_id),
      }))
      .filter((r) => r.points > 0)
    if (rows.length) {
      const res = await client.from('scores').upsert(rows, { onConflict: 'award_key', ignoreDuplicates: true })
      if (res.error) return { error: msg(res.error), awarded: 0 }
    }
    return { error: null, awarded: rows.length }
  } catch (e) {
    return { error: msg(e), awarded: 0 }
  }
}

function awardCurrent(client, state, questionsById) {
  return awardQuestion(client, {
    runId: state.run_id,
    questionId: state.current_question_id,
    questionNumber: state.question_number,
    question: lookup(questionsById, state.current_question_id),
  })
}

export async function revealQuestion(client, state, questionsById) {
  try {
    if (!state) return { error: null, applied: false, awarded: 0 }
    let applied = false
    if (state.status === 'question') {
      const res = await cas(client, state, { status: 'reveal' })
      if (res.error) return { error: res.error, applied: false, awarded: 0 }
      applied = res.applied
    }
    if (state.status !== 'question' && state.status !== 'reveal') return { error: null, applied: false, awarded: 0 }
    // Always award, even when the CAS lost the race: awarding is idempotent and also picks up
    // answers that arrived late.
    const award = await awardCurrent(client, state, questionsById)
    return { error: award.error, applied, awarded: award.awarded }
  } catch (e) {
    return { error: msg(e), applied: false, awarded: 0 }
  }
}

export async function nextQuestion(client, state, questionsById) {
  try {
    if (!state || state.status !== 'reveal') return { error: null, applied: false, finished: false }
    const award = await awardCurrent(client, state, questionsById)
    if (award.error) return { error: award.error, applied: false, finished: false }
    const ids = state.question_ids || []
    // quiz_state.current_question_id has a foreign key to quiz_questions, so skip any question
    // that was deleted after Start. An empty lookup (questions not loaded yet, or the fetch failed)
    // is treated as "no lookup available": assume every id exists.
    const exists = (id) => !hasEntries(questionsById) || lookup(questionsById, id) !== undefined
    let nextIdx = state.question_number
    while (nextIdx < ids.length && !exists(ids[nextIdx])) nextIdx++
    const isLast = nextIdx >= ids.length
    const res = isLast
      ? await cas(client, state, { status: 'finished', started_at: null })
      : await cas(client, state, {
          status: 'question',
          question_number: nextIdx + 1,
          current_question_id: ids[nextIdx],
          started_at: new Date().toISOString(),
        })
    return { error: res.error, applied: res.applied, finished: isLast && res.applied }
  } catch (e) {
    return { error: msg(e), applied: false, finished: false }
  }
}

export async function endQuiz(client, state, questionsById) {
  try {
    if (!state) return { error: null, applied: false }
    if (state.status === 'reveal') {
      const award = await awardCurrent(client, state, questionsById)
      if (award.error) return { error: award.error, applied: false }
      return await cas(client, state, { status: 'finished', started_at: null })
    }
    if (state.status === 'question') {
      // The live (unrevealed) question does not count and is not awarded.
      const ids = state.question_ids || []
      const n = state.question_number
      // Only point at the previous question if it still exists (FK to quiz_questions).
      const prevId = ids[n - 2]
      const prevExists = prevId != null && (!hasEntries(questionsById) || lookup(questionsById, prevId) !== undefined)
      return await cas(client, state, {
        status: 'finished',
        question_number: n - 1,
        current_question_id: prevExists ? prevId : null,
        started_at: null,
      })
    }
    return { error: null, applied: false }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

export async function resetQuiz(client, state) {
  try {
    return await cas(client, state, {
      status: 'idle',
      run_id: null,
      question_ids: [],
      question_number: 0,
      current_question_id: null,
      started_at: null,
    })
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

// ---------- guest answer ----------

export async function submitAnswer(client, { runId, questionId, playerId, choice, msTaken }) {
  try {
    if (!runId || !questionId || !playerId) return { error: 'Missing quiz details.', duplicate: false }
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return { error: 'Pick one of the 4 options.', duplicate: false }
    const ms = Math.round(Number(msTaken))
    if (!Number.isFinite(ms) || ms < 0) return { error: 'Bad answer time.', duplicate: false }
    const { error } = await client.from('quiz_answers').insert({
      run_id: runId,
      question_id: questionId,
      player_id: playerId,
      choice,
      ms_taken: ms,
    })
    if (error && error.code === '23505') return { error: null, duplicate: true }
    return { error: msg(error), duplicate: false }
  } catch (e) {
    return { error: msg(e), duplicate: false }
  }
}

// ---------- question editing (the UI blocks these while a run is active) ----------

const nextPosition = (questions) => (questions && questions.length ? Math.max(...questions.map((q) => q.position ?? 0)) + 1 : 0)

export async function addQuestion(client, input, questions) {
  try {
    const bad = validateQuestion(input)
    if (bad) return { error: bad, data: null }
    const row = { ...normalizeQuestion(input), position: nextPosition(questions) }
    const { data, error } = await client.from('quiz_questions').insert(row).select().single()
    return { error: msg(error), data: data ?? null }
  } catch (e) {
    return { error: msg(e), data: null }
  }
}

export async function updateQuestion(client, id, input) {
  try {
    const bad = validateQuestion(input)
    if (bad) return { error: bad }
    const { error } = await client.from('quiz_questions').update(normalizeQuestion(input)).eq('id', id)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function deleteQuestion(client, id) {
  try {
    const { error } = await client.from('quiz_questions').delete().eq('id', id)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}

// Set position = index for the given order (only rows whose position actually differs).
export async function reorderQuestions(client, orderedIds, questions) {
  try {
    const byId = new Map((questions || []).map((q) => [q.id, q]))
    for (let i = 0; i < orderedIds.length; i++) {
      const q = byId.get(orderedIds[i])
      if (q && q.position === i) continue
      const { error } = await client.from('quiz_questions').update({ position: i }).eq('id', orderedIds[i])
      if (error) return { error: msg(error) }
    }
    return { error: null }
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function moveQuestion(client, questions, id, delta) {
  try {
    const sorted = sortQuestions(questions)
    const from = sorted.findIndex((q) => q.id === id)
    const to = from + delta
    if (from < 0 || to < 0 || to >= sorted.length) return { error: null }
    const ids = sorted.map((q) => q.id)
    ;[ids[from], ids[to]] = [ids[to], ids[from]]
    // reorderQuestions also normalises any duplicate positions
    return await reorderQuestions(client, ids, questions)
  } catch (e) {
    return { error: msg(e) }
  }
}

export async function loadSampleQuestions(client, questions) {
  try {
    const start = nextPosition(questions)
    const rows = SEED_QUESTIONS.map((q, i) => ({ ...q, options: [...q.options], position: start + i }))
    const { error } = await client.from('quiz_questions').insert(rows)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}
