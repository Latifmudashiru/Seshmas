// Sesh Quiz data actions. Every function takes the client first (real supabase client or the
// offline demo client) and NEVER throws: failures come back as `error: '<message>'`.
//
// Transitions use compare-and-set on quiz_state.version, so two hosts pressing the same button
// can't both move the quiz: the loser gets `applied: false` and the UI refreshes via realtime.
import { uuid } from './uuid.js'
import { fetchServerNow } from './gameActions.js'
import {
  awardKey,
  awardNote,
  countedQuestionIds,
  inQuizSet,
  kahootAwardKey,
  kahootTeamWinners,
  normalizeQuestion,
  quizPoints,
  quizStandings,
  setOf,
  sortQuestions,
  validateQuestion,
  KAHOOT_AWARD_NOTE,
  KAHOOT_SEED_QUESTIONS,
  KAHOOT_TEAM_POINTS,
  QUIZ_SET_KAHOOT,
  QUIZ_SET_SESH,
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

// "Now" as an ISO string on the SERVER clock (device clock if the server one is unavailable).
// quiz_state.started_at is the moment the current question opened, then the moment its reveal
// happened. Writing it with server time lets every phone and the TV, whose own clocks differ,
// work out the same deadlines (the Kahoot auto-advance relies on it).
const serverNowIso = async (client) => new Date((await fetchServerNow(client)) ?? Date.now()).toISOString()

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

// A run snapshots only the questions of ONE set ('sesh' or 'kahoot', by position) and records the
// set on quiz_state so every phone and the TV know which mode is running.
export async function startQuiz(client, state, questions, quizSet = QUIZ_SET_SESH) {
  try {
    if (!state || (state.status !== 'idle' && state.status !== 'finished')) {
      return { error: null, applied: false, runId: null }
    }
    const set = quizSet || QUIZ_SET_SESH
    const ids = sortQuestions(inQuizSet(questions, set))
      .filter((q) => !validateQuestion(q))
      .map((q) => q.id)
    if (!ids.length) return { error: 'Add at least one question first.', applied: false, runId: null }
    const runId = uuid()
    const patch = {
      status: 'question',
      run_id: runId,
      question_ids: ids,
      question_number: 1,
      current_question_id: ids[0],
      started_at: await serverNowIso(client),
    }
    // Only write quiz_set when it matters, so a Sesh Quiz still starts if PART 12 has not been run yet.
    if (set !== QUIZ_SET_SESH || setOf(state) !== QUIZ_SET_SESH) patch.quiz_set = set
    const res = await cas(client, state, patch)
    return { error: res.error, applied: res.applied, runId: res.applied ? runId : null }
  } catch (e) {
    return { error: msg(e), applied: false, runId: null }
  }
}

// Turn one question's answers into points, for BOTH the player (scores) and the player's team
// (team_scores). A player without a team still gets their individual points; the team row is
// skipped. Idempotent: both tables have a unique award_key (run + question + player), so a
// repeated call inserts nothing new (and a half-finished earlier call gets completed).
// Kahoot runs (quizSet 'kahoot') only write the individual scores: their team point is awarded
// once when the run finishes (awardKahootTeam).
export async function awardQuestion(client, { runId, questionId, questionNumber, question, quizSet }) {
  try {
    if (!runId || !questionId || !question) return { error: null, awarded: 0 }
    const { data, error } = await client
      .from('quiz_answers')
      .select('*')
      .eq('run_id', runId)
      .eq('question_id', questionId)
    if (error) return { error: msg(error), awarded: 0 }
    const correct = (data || []).filter((a) => quizPoints(a, question) > 0)
    if (!correct.length) return { error: null, awarded: 0 }

    const own = correct.map((a) => ({
      player_id: a.player_id,
      points: quizPoints(a, question),
      note: awardNote(questionNumber),
      award_key: awardKey(runId, questionId, a.player_id),
    }))
    const res = await client.from('scores').upsert(own, { onConflict: 'award_key', ignoreDuplicates: true })
    if (res.error) return { error: msg(res.error), awarded: 0 }
    if (quizSet === QUIZ_SET_KAHOOT) return { error: null, awarded: own.length }

    const who = await client
      .from('players')
      .select('id,team_id')
      .in('id', correct.map((a) => a.player_id))
    if (who.error) return { error: msg(who.error), awarded: 0 }
    const teamOf = new Map((who.data || []).map((p) => [p.id, p.team_id]))
    const rows = correct
      .filter((a) => teamOf.get(a.player_id))
      .map((a) => ({
        team_id: teamOf.get(a.player_id),
        points: quizPoints(a, question),
        note: awardNote(questionNumber),
        award_key: awardKey(runId, questionId, a.player_id),
      }))
    if (rows.length) {
      const tres = await client.from('team_scores').upsert(rows, { onConflict: 'award_key', ignoreDuplicates: true })
      if (tres.error) return { error: msg(tres.error), awarded: 0 }
    }
    return { error: null, awarded: own.length }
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
    quizSet: setOf(state),
  })
}

// Kahoot finale: ONE team point for the team with the most high scorers (see kahootTeamWinners).
// Reads the finished run fresh from the database, so it works for any caller (finish, end early,
// back to lobby). Idempotent: team_scores.award_key is 'kahoot:<run>:team:<team>', so a repeated
// call inserts nothing new. Does nothing unless the run is a finished Kahoot run.
export async function awardKahootTeam(client, questionsById) {
  try {
    const st = await fetchQuizState(client)
    if (st.error) return { error: st.error, awarded: 0 }
    const state = st.data
    if (!state || state.status !== 'finished' || !state.run_id || setOf(state) !== QUIZ_SET_KAHOOT) {
      return { error: null, awarded: 0 }
    }
    const counted = countedQuestionIds(state)
    if (!counted.length) return { error: null, awarded: 0 }

    let byId = questionsById
    if (!hasEntries(byId)) {
      const q = await fetchQuestions(client)
      if (q.error) return { error: q.error, awarded: 0 }
      byId = new Map(q.data.map((x) => [x.id, x]))
    }
    const ans = await fetchAnswers(client, state.run_id)
    if (ans.error) return { error: ans.error, awarded: 0 }
    const totals = quizStandings(ans.data, byId, counted, []).map((s) => ({ player_id: s.player_id, points: s.points }))
    if (!totals.length) return { error: null, awarded: 0 }

    // no selfies: only the columns the ranking needs
    const who = await client.from('players').select('id,name,team_id').in('id', totals.map((t) => t.player_id))
    if (who.error) return { error: msg(who.error), awarded: 0 }
    const { winners } = kahootTeamWinners(who.data || [], totals)
    if (!winners.length) return { error: null, awarded: 0 }

    const rows = winners.map((w) => ({
      team_id: w.team_id,
      points: KAHOOT_TEAM_POINTS,
      note: KAHOOT_AWARD_NOTE,
      award_key: kahootAwardKey(state.run_id, w.team_id),
    }))
    const res = await client.from('team_scores').upsert(rows, { onConflict: 'award_key', ignoreDuplicates: true })
    if (res.error) return { error: msg(res.error), awarded: 0 }
    return { error: null, awarded: rows.length }
  } catch (e) {
    return { error: msg(e), awarded: 0 }
  }
}

// After a transition that finished the quiz: hand out the Kahoot team point (a no-op otherwise).
async function settle(res, client, questionsById) {
  if (res.error || !res.applied) return res
  const team = await awardKahootTeam(client, questionsById)
  return team.error ? { ...res, error: team.error } : res
}

export async function revealQuestion(client, state, questionsById) {
  try {
    if (!state) return { error: null, applied: false, awarded: 0 }
    let applied = false
    if (state.status === 'question') {
      const res = await cas(client, state, { status: 'reveal', started_at: await serverNowIso(client) })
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
    const openedAt = isLast ? null : await serverNowIso(client)
    const res = isLast
      ? await cas(client, state, { status: 'finished', started_at: null })
      : await cas(client, state, {
          status: 'question',
          question_number: nextIdx + 1,
          current_question_id: ids[nextIdx],
          started_at: openedAt,
        })
    const settled = isLast ? await settle(res, client, questionsById) : res
    return { error: settled.error, applied: settled.applied, finished: isLast && settled.applied }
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
      return await settle(await cas(client, state, { status: 'finished', started_at: null }), client, questionsById)
    }
    if (state.status === 'question') {
      // The live (unrevealed) question does not count and is not awarded.
      const ids = state.question_ids || []
      const n = state.question_number
      // Only point at the previous question if it still exists (FK to quiz_questions).
      const prevId = ids[n - 2]
      const prevExists = prevId != null && (!hasEntries(questionsById) || lookup(questionsById, prevId) !== undefined)
      const res = await cas(client, state, {
        status: 'finished',
        question_number: n - 1,
        current_question_id: prevExists ? prevId : null,
        started_at: null,
      })
      return await settle(res, client, questionsById)
    }
    return { error: null, applied: false }
  } catch (e) {
    return { error: msg(e), applied: false }
  }
}

export async function resetQuiz(client, state, questionsById) {
  try {
    // safety net: if finishing could not write the Kahoot team point, it is written now (idempotent)
    if (state && state.status === 'finished') {
      const team = await awardKahootTeam(client, questionsById)
      if (team.error) return { error: team.error, applied: false }
    }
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

// Pause or resume the Kahoot auto-advance (the automatic reveal and next question). A plain write
// that never moves the quiz, so it bumps no version. Needs quiz_state.auto_advance (PART 13).
export async function setAutoAdvance(client, on) {
  try {
    const { error } = await client.from('quiz_state').update({ auto_advance: !!on }).eq('id', QUIZ_STATE_ID)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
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

// New questions go into `quizSet` ('sesh' by default). quiz_set is only sent for other sets, so
// Sesh Quiz editing keeps working before PART 12 has been run.
export async function addQuestion(client, input, questions, quizSet = QUIZ_SET_SESH) {
  try {
    const bad = validateQuestion(input)
    if (bad) return { error: bad, data: null }
    const row = { ...normalizeQuestion(input), position: nextPosition(inQuizSet(questions, quizSet)) }
    if (quizSet && quizSet !== QUIZ_SET_SESH) row.quiz_set = quizSet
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

export async function loadSampleQuestions(client, questions, quizSet = QUIZ_SET_SESH) {
  try {
    const seed = quizSet === QUIZ_SET_KAHOOT ? KAHOOT_SEED_QUESTIONS : SEED_QUESTIONS
    if (!seed.length) return { error: 'There are no sample questions for this set.' }
    const start = nextPosition(inQuizSet(questions, quizSet))
    const rows = seed.map((q, i) => ({
      ...q,
      options: [...q.options],
      position: start + i,
      ...(quizSet && quizSet !== QUIZ_SET_SESH ? { quiz_set: quizSet } : {}),
    }))
    const { error } = await client.from('quiz_questions').insert(rows)
    return { error: msg(error) }
  } catch (e) {
    return { error: msg(e) }
  }
}
