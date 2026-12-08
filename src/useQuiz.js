import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useLive } from './useLive'
import { useQuestionClock } from './useQuestionClock'
import {
  addQuestion,
  deleteQuestion,
  endQuiz,
  fetchAnswers,
  fetchQuestions,
  fetchQuizState,
  loadSampleQuestions,
  nextQuestion,
  resetQuiz,
  revealQuestion,
  setAutoAdvance,
  startQuiz,
  submitAnswer,
  updateQuestion,
} from './quizActions'
import {
  QUIZ_SET_KAHOOT,
  QUIZ_SET_SESH,
  autoAdvanceOn,
  countedQuestionIds,
  kahootAutoPlan,
  kahootNextInSeconds,
  inQuizSet,
  kahootTeamWinners,
  optionCounts,
  quizInsights,
  quizSetTitle,
  quizStandings,
  quizTeamStandings,
  setOf,
} from './quizLogic'

const LIVE_POLL_MS = 5000 // quiz_state while a question/reveal is on screen
const IDLE_POLL_MS = 15000 // safety net when realtime silently drops
const ANSWER_POLL_MS = 4000 // admin only, while a question is open
const ANSWER_THROTTLE_MS = 500 // collapse a burst of realtime answer events into one fetch
const LOCKED_MSG = 'Editing is locked while the quiz is running.'

// Runs ONCE in Shell. Owns quiz_state, quiz_questions and the answers of the current run, and
// exposes derived values plus stable `actions`. Players come from the caller (their rows carry
// big base64 selfies, so we never fetch them here).
// `watchAnswers` lets a passive viewer (the TV display) keep the answer count fresh without being an admin.
// `offsetMs` is the server clock minus this device's clock (useGame's serverOffsetMs): the Kahoot
// auto-advance and its "Next question in N" countdown use the server-corrected time.
export function useQuiz({ playerId, players, teams, isAdmin, watchAnswers = false, offsetMs = 0, clockReady = true }) {
  const [state, setState] = useState(null)
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState([])
  const [available, setAvailable] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [pending, setPending] = useState(null) // optimistic local answer { runId, questionId, choice, msTaken }
  const [busy, setBusy] = useState(false)
  const [lastError, setLastError] = useState(null)
  // which question set the editor and the manual "Start" button work on (a run's own set wins while one is on)
  const [selectedSet, setSelectedSet] = useState(QUIZ_SET_SESH)

  // latest values for callbacks that useLive captured at mount
  const stateRef = useRef(null)
  const questionsRef = useRef([])
  const runIdRef = useRef(null)
  const statusRef = useRef('idle')
  const pendingRef = useRef(null)
  const busyRef = useRef(false)
  const selectedSetRef = useRef(QUIZ_SET_SESH)
  const isAdminRef = useRef(isAdmin)
  const stateSeq = useRef({ issued: 0, applied: 0 })
  const answersSeq = useRef({ issued: 0, applied: 0 })
  const answersTimer = useRef(null)

  useEffect(() => {
    isAdminRef.current = isAdmin
  }, [isAdmin])

  useEffect(() => {
    selectedSetRef.current = selectedSet
  }, [selectedSet])

  // ---------- fetchers ----------

  const loadAnswers = useCallback(async (runId) => {
    if (!runId) return
    const seq = answersSeq.current
    const mine = ++seq.issued
    const res = await fetchAnswers(supabase, runId)
    if (res.error || runIdRef.current !== runId || mine < seq.applied) return
    seq.applied = mine
    setAnswers(res.data)
  }, [])

  const loadState = useCallback(async () => {
    const seq = stateSeq.current
    const mine = ++seq.issued
    const res = await fetchQuizState(supabase)
    if (mine < seq.applied) return null // a newer response already landed
    seq.applied = mine
    if (res.error || !res.data) {
      setLoaded(true)
      // a network blip after we already had a row: keep showing it and let the next poll recover
      if (res.error && stateRef.current) return null
      // otherwise the tables are missing (PART 4 not run) or the row is gone
      setAvailable(false)
      return null
    }
    const row = res.data
    const prevStatus = statusRef.current
    const prevRun = runIdRef.current
    const nextRun = row.run_id || null
    stateRef.current = row
    statusRef.current = row.status || 'idle'
    setState(row)
    setAvailable(true)
    setLoaded(true)
    if (prevRun !== nextRun) {
      // new run: drop the old run's answers right away and fetch the new ones here (not in an effect)
      runIdRef.current = nextRun
      if (nextRun) setSelectedSet(setOf(row)) // the editor follows the set that is being played
      answersSeq.current.applied = answersSeq.current.issued
      setAnswers([])
      setPending(null)
      pendingRef.current = null
      if (nextRun) loadAnswers(nextRun)
    } else if (nextRun && prevStatus !== statusRef.current) {
      loadAnswers(nextRun) // e.g. question -> reveal: everyone needs the final answers
    }
    return row
  }, [loadAnswers])

  const loadQuestions = useCallback(async () => {
    const res = await fetchQuestions(supabase)
    if (res.error) return
    questionsRef.current = res.data
    setQuestions(res.data)
  }, [])

  // realtime answer events arrive once per guest: coalesce them
  const scheduleAnswers = useCallback(() => {
    if (answersTimer.current) return
    answersTimer.current = setTimeout(() => {
      answersTimer.current = null
      loadAnswers(runIdRef.current)
    }, ANSWER_THROTTLE_MS)
  }, [loadAnswers])

  useEffect(
    () => () => {
      clearTimeout(answersTimer.current)
      answersTimer.current = null
    },
    [],
  )

  useLive(['quiz_state'], loadState)
  useLive(['quiz_questions'], loadQuestions)
  useLive(['quiz_answers'], scheduleAnswers)

  // ---------- resilience: phones drop realtime when the screen locks ----------

  useEffect(() => {
    const refetchAll = () => {
      loadState()
      loadQuestions()
      loadAnswers(runIdRef.current)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refetchAll()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refetchAll)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', refetchAll)
    }
  }, [loadState, loadQuestions, loadAnswers])

  const status = state?.status || 'idle'
  const isLive = status === 'question' || status === 'reveal'

  useEffect(() => {
    const id = setInterval(loadState, isLive ? LIVE_POLL_MS : IDLE_POLL_MS)
    return () => clearInterval(id)
  }, [isLive, loadState])

  useEffect(() => {
    if (!(isAdmin || watchAnswers) || status !== 'question') return undefined
    const id = setInterval(() => loadAnswers(runIdRef.current), ANSWER_POLL_MS)
    return () => clearInterval(id)
  }, [isAdmin, watchAnswers, status, loadAnswers])

  // ---------- derived ----------

  const questionsById = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions])
  // the set this run plays (or, with no run on, the one the admin has selected)
  const quizSet = status === 'idle' ? selectedSet : setOf(state)
  const isKahoot = quizSet === QUIZ_SET_KAHOOT
  const quizTitle = quizSetTitle(quizSet)
  const selectedQuestions = useMemo(() => inQuizSet(questions, selectedSet), [questions, selectedSet])
  const runId = state?.run_id || null
  const currentQuestionId = state?.current_question_id || null
  const currentQuestion = (currentQuestionId && questionsById.get(currentQuestionId)) || null
  const questionNumber = Number(state?.question_number) || 0
  const runQuestionCount = Array.isArray(state?.question_ids) ? state.question_ids.length : 0

  const currentAnswers = useMemo(
    () => answers.filter((a) => a.run_id === runId && a.question_id === currentQuestionId),
    [answers, runId, currentQuestionId],
  )

  const myAnswer = useMemo(() => {
    const server = playerId ? currentAnswers.find((a) => a.player_id === playerId) : null
    if (server) return server
    if (pending && pending.runId === runId && pending.questionId === currentQuestionId) {
      return {
        run_id: pending.runId,
        question_id: pending.questionId,
        player_id: playerId,
        choice: pending.choice,
        ms_taken: pending.msTaken,
        pending: true,
      }
    }
    return null
  }, [currentAnswers, pending, playerId, runId, currentQuestionId])

  const answeredCount = currentAnswers.length
  const playerList = players || []
  // admins run the quiz and do not answer
  const totalPlayers = playerList.filter((p) => !p.is_admin).length

  // This run's results: individual points (admin/TV see all, a guest only their own) and per TEAM
  const counted = countedQuestionIds(state)
  const standings = quizStandings(answers, questionsById, counted, playerList)
  const myStanding = standings.find((s) => s.player_id === playerId) || null
  const teamStandings = quizTeamStandings(answers, questionsById, counted, playerList, teams || [])
  // Kahoot finale: who the high scorers are and which team(s) win the point (null in other cases)
  const kahootResult =
    isKahoot && status === 'finished'
      ? kahootTeamWinners(playerList, standings.map((s) => ({ player_id: s.player_id, points: s.points })))
      : null
  // top 5 / streaks / drops / stinkers for the TV leaderboard; a guest's own line for their phone
  const insights = useMemo(() => quizInsights(answers, questionsById, state, playerList), [answers, questionsById, state, playerList])
  const myInsight = (playerId && insights.byPlayer.get(playerId)) || null
  const currentOptionCounts = useMemo(() => optionCounts(currentAnswers, currentQuestionId), [currentAnswers, currentQuestionId])

  const summary = useMemo(
    () => ({ available, status, questionNumber, runQuestionCount, questionCount: selectedQuestions.length, quizSet, title: quizTitle }),
    [available, status, questionNumber, runQuestionCount, selectedQuestions.length, quizSet, quizTitle],
  )

  // ---------- actions ----------

  // One admin action at a time. Always refetches what it touched so the acting device updates instantly.
  const exec = useCallback(async (fn, refetch) => {
    if (busyRef.current) return { error: null, applied: false, skipped: true }
    busyRef.current = true
    setBusy(true)
    setLastError(null)
    let res
    try {
      res = await fn()
    } catch (e) {
      res = { error: e?.message || String(e) }
    }
    try {
      await refetch?.()
    } catch {
      // the next poll will catch up
    }
    busyRef.current = false
    setBusy(false)
    if (res?.error) setLastError(res.error)
    return res
  }, [])

  const actions = useMemo(() => {
    const byId = () => new Map(questionsRef.current.map((q) => [q.id, q]))
    const refreshState = async () => {
      await loadState()
      await loadAnswers(runIdRef.current)
    }
    const editLocked = () => {
      const s = statusRef.current
      return s === 'question' || s === 'reveal'
    }
    const edit = (fn) => {
      if (editLocked()) {
        setLastError(LOCKED_MSG)
        return Promise.resolve({ error: LOCKED_MSG })
      }
      return exec(fn, loadQuestions)
    }

    return {
      // `set` is the game's quiz set; without it the manual start uses the admin's selected set
      start: (set) => exec(() => startQuiz(supabase, stateRef.current, questionsRef.current, set || selectedSetRef.current), refreshState),
      reveal: () => exec(() => revealQuestion(supabase, stateRef.current, byId()), refreshState),
      next: () => exec(() => nextQuestion(supabase, stateRef.current, byId()), refreshState),
      end: () => exec(() => endQuiz(supabase, stateRef.current, byId()), refreshState),
      reset: () => exec(() => resetQuiz(supabase, stateRef.current, byId()), refreshState),
      // pause / resume the Kahoot auto-advance (not through exec: it never moves the quiz)
      setAutoAdvance: async (on) => {
        const res = await setAutoAdvance(supabase, on)
        await loadState()
        return res
      },

      async answer(choice, msTaken) {
        const st = stateRef.current
        if (!st || st.status !== 'question' || !playerId) return { error: null, skipped: true }
        const run = st.run_id
        const questionId = st.current_question_id
        const cur = pendingRef.current
        if (cur && cur.runId === run && cur.questionId === questionId) return { error: null, skipped: true }
        const mine = { runId: run, questionId, choice, msTaken: Math.max(0, Math.round(Number(msTaken) || 0)) }
        pendingRef.current = mine
        setPending(mine) // lock the UI instantly
        const res = await submitAnswer(supabase, {
          runId: run,
          questionId,
          playerId,
          choice,
          msTaken: mine.msTaken,
        })
        if (res.error && !res.duplicate) {
          if (pendingRef.current === mine) {
            pendingRef.current = null
            setPending(null) // roll back so the guest can try again
          }
          return res
        }
        await loadAnswers(run)
        if (res.duplicate && pendingRef.current === mine) {
          // the server already had an answer from this device/player: show that one
          pendingRef.current = null
          setPending(null)
        }
        return res
      },

      add: (input) => edit(() => addQuestion(supabase, input, questionsRef.current, selectedSetRef.current)),
      update: (id, input) => edit(() => updateQuestion(supabase, id, input)),
      remove: (id) => edit(() => deleteQuestion(supabase, id)),
      loadSamples: () => edit(() => loadSampleQuestions(supabase, questionsRef.current, selectedSetRef.current)),
      clearError: () => setLastError(null),
    }
  }, [exec, loadState, loadAnswers, loadQuestions, playerId])

  return {
    loaded,
    available,
    state,
    status,
    runId,
    questions: selectedQuestions, // the selected set's questions, already sorted by fetchQuestions
    allQuestions: questions,
    questionsById,
    quizSet,
    isKahoot,
    autoAdvance: autoAdvanceOn(state),
    offsetMs,
    clockReady,
    quizTitle,
    selectedSet,
    setSelectedSet,
    kahootResult,
    runQuestionCount,
    questionNumber,
    currentQuestion,
    currentAnswers,
    myAnswer,
    answeredCount,
    totalPlayers,
    standings,
    myStanding,
    teamStandings,
    insights,
    myInsight,
    currentOptionCounts,
    isLive,
    summary,
    busy,
    lastError,
    actions,
  }
}

// Admin devices only: when the question's timer runs out, or everyone has answered, reveal it
// (after a short beat so guests see "Answer locked"). Runs in Shell so it works wherever the admin
// is in the app. Several admins doing this at once is safe: the transition is compare-and-set and
// the awarding is idempotent. Fires at most once per run + question (retries only after a failure).
export function useQuizAutoReveal(quiz, isAdmin) {
  const { status, runId, questionNumber, currentQuestion, answeredCount, totalPlayers, actions, state } = quiz
  // Kahoot reveals through useKahootAutoRun (server clock, can be paused); this one is the Sesh Quiz's
  const active = !!isAdmin && status === 'question' && !quiz.isKahoot
  const clock = useQuestionClock(runId, state?.current_question_id || null, currentQuestion?.time_limit_s, active)
  const everyoneAnswered = totalPlayers > 0 && answeredCount >= totalPlayers
  const due = active && (clock.expired || everyoneAnswered)
  const key = `${runId}:${questionNumber}`

  const firedKey = useRef(null)
  const [attempt, setAttempt] = useState({ key: null, n: 0 })
  const attempts = attempt.key === key ? attempt.n : 0

  useEffect(() => {
    if (!due || firedKey.current === key || attempts >= 5) return undefined
    const t = setTimeout(async () => {
      firedKey.current = key
      const res = await actions.reveal()
      if (res?.error || res?.skipped) {
        // try again a bit later (network blip, or another action was in flight)
        firedKey.current = null
        setAttempt({ key, n: attempts + 1 })
      }
    }, attempts === 0 ? 700 : 3000)
    return () => clearTimeout(t)
  }, [due, key, attempts, actions])
}

// The Kahoot driver. Runs on every admin phone and on the TV (`drives`), never on guest phones. For a
// Kahoot run it reveals the question when its time is up or everyone has answered, then, a few
// seconds into the reveal, moves to the next question (or finishes after the last one, which awards
// the Kahoot team point). All deadlines are server time (the quiz_state.started_at written with the
// server clock + this device's measured offset). Several drivers at once is safe: reveal/next are
// compare-and-set on quiz_state.version, so exactly one of them moves the quiz and the rest just
// refetch. Admin buttons stay as overrides, and an admin can pause the whole thing
// (quiz_state.auto_advance = false). Does nothing for the Sesh Quiz, which stays manual.
export function useKahootAutoRun(quiz, drives) {
  const { state, status, isKahoot, currentQuestion, answeredCount, totalPlayers, offsetMs, clockReady, actions, runId, questionNumber } = quiz
  const on = !!drives && clockReady && isKahoot && (status === 'question' || status === 'reveal') && autoAdvanceOn(state)
  const key = `${runId}:${questionNumber}:${status}`

  // when this device first saw the phase (server time): stands in for a missing started_at
  const seen = useRef({ key: null, at: 0 })
  const [attempt, setAttempt] = useState({ key: null, n: 0 })
  const attempts = attempt.key === key ? attempt.n : 0
  const startedAt = state?.started_at || null
  const limit = currentQuestion?.time_limit_s

  useEffect(() => {
    if (!on || attempts >= 6) return undefined
    const nowMs = () => Date.now() + offsetMs
    if (seen.current.key !== key) seen.current = { key, at: nowMs() }
    const plan = kahootAutoPlan({
      state: { ...state, started_at: startedAt },
      question: limit ? { time_limit_s: limit } : null,
      answered: answeredCount,
      total: totalPlayers,
      serverNowMs: nowMs(),
      fallbackStartMs: seen.current.at,
    })
    if (!plan) return undefined
    const t = setTimeout(
      async () => {
        const res = plan.step === 'reveal' ? await actions.reveal() : await actions.next()
        // an error, or another action in flight on this device: try again shortly. (applied: false
        // without an error means another driver won the race: the refetch moves us on.)
        if (res?.error || res?.skipped) setAttempt({ key, n: attempts + 1 })
      },
      attempts === 0 ? plan.inMs : Math.max(plan.inMs, 3000),
    )
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key, startedAt, limit, answeredCount, totalPlayers, offsetMs, attempts, actions])
}

// The server-corrected clock. Read from a render that the 250 ms ticker below re-runs on purpose.
const serverClock = (offsetMs) => Date.now() + offsetMs

// "Next question in N" for the reveal screen (phones and TV): whole seconds left, or null when the
// run will not advance by itself (Sesh Quiz, paused, not a reveal). Re-renders only the caller, once
// a second, while a Kahoot reveal is on screen.
export function useNextQuestionCountdown(quiz) {
  const { state, status, isKahoot, offsetMs } = quiz
  const live = isKahoot && status === 'reveal' && autoAdvanceOn(state)
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!live) return undefined
    const id = setInterval(() => setTick((n) => n + 1), 250)
    return () => clearInterval(id)
  }, [live])
  return live ? kahootNextInSeconds(state, serverClock(offsetMs)) : null
}
