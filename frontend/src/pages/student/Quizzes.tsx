import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { quizApi } from '../../api/services'
import { GenerateQuizModal } from '../../components/GenerateQuizModal'
import { EmptyState, ErrorBanner, Modal, PageHeader, ProgressBar, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { awardXp } from '../../lib/gamification'
import {
  GENERATED_QUIZZES_EVENT,
  deleteGeneratedQuiz,
  getGeneratedQuiz,
  listGeneratedAttempts,
  listGeneratedQuizzes,
  saveGeneratedAttempt,
  type GeneratedAttemptAnswer,
  type GeneratedAttemptRecord,
  type GeneratedQuizRecord,
} from '../../lib/generatedQuizzes'
import { errorMessage, formatDateTime } from '../../lib/hooks'
import type { Attempt, AttemptReviewItem, Quiz } from '../../types'

/* ---------------------------------------------------------- Review Modal */

function ReviewExplanationsModal({
  open,
  title,
  scorePercent,
  correctCount,
  total,
  answers,
  onClose,
}: {
  open: boolean
  title: string
  scorePercent: number
  correctCount: number
  total: number
  answers: Array<{
    key: string
    question: string
    options: string[]
    selected_index: number | null
    correct_index: number
    correct: boolean
    explanation?: string
  }>
  onClose: () => void
}) {
  return (
    <Modal open={open} wide title={`Review: ${title}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-slate-900">
              Score: {Math.round(scorePercent)}% ({correctCount}/{total} correct)
            </p>
            <p className="text-xs text-slate-500">
              Review every option and cited explanation below.
            </p>
          </div>
          <span className={scorePercent >= 60 ? 'badge-green' : 'badge-amber'}>
            {scorePercent >= 60 ? 'Passed' : 'Needs Review'}
          </span>
        </div>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          {answers.map((item, idx) => (
            <div key={item.key} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">
                  {idx + 1}. {item.question}
                </p>
                <span className={item.correct ? 'badge-green shrink-0' : 'badge-red shrink-0'}>
                  {item.correct ? 'Correct' : 'Incorrect'}
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                {item.options.map((opt, oi) => {
                  const isCorrect = oi === item.correct_index
                  const isSelected = oi === item.selected_index
                  let cls = 'border-slate-200 bg-white text-slate-600'
                  if (isCorrect) cls = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium'
                  else if (isSelected && !isCorrect) cls = 'border-red-300 bg-red-50 text-red-900'
                  return (
                    <div key={oi} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${cls}`}>
                      <span>
                        <strong className="mr-1.5">{String.fromCharCode(65 + oi)}.</strong>
                        {opt}
                      </span>
                      {isCorrect ? (
                        <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : isSelected ? (
                        <X className="h-4 w-4 shrink-0 text-red-600" />
                      ) : null}
                    </div>
                  )
                })}
              </div>

              {item.explanation && (
                <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-xs text-slate-700">
                  <strong className="text-[var(--ls-primary)]">Explanation: </strong>
                  {item.explanation}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------- list view */

function QuizList() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [genQuizzes, setGenQuizzes] = useState<GeneratedQuizRecord[]>([])
  const [genAttempts, setGenAttempts] = useState<GeneratedAttemptRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const [generateOpen, setGenerateOpen] = useState(false)
  const [initialSourceKey, setInitialSourceKey] = useState<string | null>(null)
  const [initialTitle, setInitialTitle] = useState<string | null>(null)

  const [reviewingGen, setReviewingGen] = useState<GeneratedAttemptRecord | null>(null)
  const [reviewingApi, setReviewingApi] = useState<Attempt | null>(null)

  const syncGenerated = useCallback(() => {
    setGenQuizzes(listGeneratedQuizzes())
    setGenAttempts(listGeneratedAttempts(user?.id))
  }, [user?.id])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    syncGenerated()
    try {
      const [quizList, attemptList] = await Promise.all([
        quizApi.list().catch(() => [] as Quiz[]),
        quizApi.myAttempts().catch(() => [] as Attempt[]),
      ])
      setQuizzes(quizList)
      setAttempts(attemptList)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [syncGenerated])

  useEffect(() => {
    void load()
    window.addEventListener(GENERATED_QUIZZES_EVENT, syncGenerated)
    return () => window.removeEventListener(GENERATED_QUIZZES_EVENT, syncGenerated)
  }, [load, syncGenerated])

  // Open modal pre-selected when navigated from Digital Library / CourseView "Generate Quiz"
  useEffect(() => {
    if (searchParams.get('generate') === '1') {
      setInitialSourceKey(searchParams.get('sourceKey'))
      setInitialTitle(searchParams.get('title'))
      setGenerateOpen(true)
      searchParams.delete('generate')
      searchParams.delete('sourceKey')
      searchParams.delete('title')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const openModalFor = (sourceKey?: string | null, title?: string | null) => {
    setInitialSourceKey(sourceKey ?? null)
    setInitialTitle(title ?? null)
    setGenerateOpen(true)
  }

  const totalQuizzes = genQuizzes.length + quizzes.length
  const totalAttempts = genAttempts.length + attempts.length

  return (
    <div>
      <PageHeader
        title="Quizzes"
        subtitle="Generate unlimited practice quizzes from your Course Materials & Digital Library PDFs, track attempts, and earn XP."
        actions={
          <button type="button" className="btn-primary btn-sm" onClick={() => openModalFor()}>
            <Sparkles className="h-4 w-4" /> Generate from PDF
          </button>
        }
      />

      {error ? <ErrorBanner message={errorMessage(error)} onRetry={load} /> : null}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : (
        <div className="space-y-10">
          {/* Available Quizzes */}
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">Available quizzes</h2>
              <span className="text-sm text-slate-500">{totalQuizzes}</span>
            </div>

            {totalQuizzes === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="h-5 w-5" />}
                title="No quizzes yet"
                description="Generate practice MCQs from any Course Material or Digital Library PDF, or wait for teachers to publish quizzes."
                action={
                  <button type="button" className="btn-primary btn-sm" onClick={() => openModalFor()}>
                    <Sparkles className="h-4 w-4" /> Generate from PDF
                  </button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {genQuizzes.map((quiz) => (
                  <div key={quiz.id} className="card card-hover flex flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 text-base font-semibold text-slate-900">{quiz.title}</h3>
                      <span
                        className={
                          quiz.difficulty === 'Hard'
                            ? 'badge-red shrink-0'
                            : quiz.difficulty === 'Easy'
                              ? 'badge-green shrink-0'
                              : 'badge-amber shrink-0'
                        }
                      >
                        {quiz.difficulty}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="badge-blue">
                        {quiz.source_type === 'course'
                          ? 'Course Material'
                          : quiz.source_type === 'library'
                            ? 'Digital Library'
                            : 'Personal PDF'}
                      </span>
                      {quiz.branch && <span className="badge-slate">{quiz.branch}</span>}
                    </div>
                    <p className="mt-2.5 text-xs text-slate-500">
                      {quiz.questions.length} MCQs
                      {quiz.pages_used.length > 0 ? ` · Pages ${quiz.pages_used.slice(0, 6).join(', ')}` : ''}
                      {quiz.focus ? ` · Focus: ${quiz.focus}` : ''}
                    </p>
                    <div className="mt-4 flex flex-1 flex-wrap items-end justify-between gap-2 border-t border-slate-100 pt-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="btn-ghost btn-sm text-xs"
                          onClick={() => openModalFor(quiz.source_key, quiz.source_title)}
                          title="Generate a fresh non-duplicate question set from the same PDF"
                        >
                          <Sparkles className="h-3.5 w-3.5" /> Another Set
                        </button>
                        <button
                          type="button"
                          className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                          onClick={() => deleteGeneratedQuiz(quiz.id)}
                          aria-label="Delete generated quiz"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => navigate(`/student/quizzes/${quiz.id}`)}
                      >
                        Start
                      </button>
                    </div>
                  </div>
                ))}

                {quizzes.map((quiz) => (
                  <div key={quiz.id} className="card card-hover flex flex-col p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="line-clamp-2 text-base font-semibold text-slate-900">{quiz.title}</h3>
                      <span className={quiz.published ? 'badge-green' : 'badge-amber'}>
                        {quiz.published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    {quiz.description && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{quiz.description}</p>}
                    <p className="mt-3 text-xs text-slate-500">{quiz.question_count} questions</p>
                    <div className="mt-4 flex flex-1 items-end justify-between gap-3 border-t border-slate-100 pt-3">
                      {quiz.course_id !== null ? (
                        <Link
                          to={`/student/courses/${quiz.course_id}`}
                          className="truncate text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          View course
                        </Link>
                      ) : (
                        <span className="text-xs text-slate-400">Standalone</span>
                      )}
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={() => navigate(`/student/quizzes/${quiz.id}`)}
                      >
                        Start
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My Attempts */}
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900">My attempts</h2>
              <span className="text-sm text-slate-500">{totalAttempts}</span>
            </div>

            {totalAttempts === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="h-5 w-5" />}
                title="No attempts yet"
                description="Your quiz scores, XP earned, and answer explanations will appear here after your first attempt."
              />
            ) : (
              <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="border-b border-slate-100 bg-slate-50">
                      <tr>
                        <th className="table-head">Quiz</th>
                        <th className="table-head">Score</th>
                        <th className="table-head">Correct</th>
                        <th className="table-head">XP</th>
                        <th className="table-head">Taken</th>
                        <th className="table-head text-right">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {genAttempts.map((att) => (
                        <tr key={att.id} className="hover:bg-slate-50/70">
                          <td className="table-cell font-medium text-slate-900">{att.quiz_title}</td>
                          <td className="table-cell font-semibold">
                            <span className={att.score_percent >= 60 ? 'text-emerald-700' : 'text-amber-700'}>
                              {Math.round(att.score_percent)}%
                            </span>
                          </td>
                          <td className="table-cell">
                            {att.correct_count}/{att.total}
                          </td>
                          <td className="table-cell">
                            {att.xp_awarded > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-bold text-[var(--ls-primary)]">
                                <Zap className="h-3 w-3" /> +{att.xp_awarded} XP
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="table-cell text-slate-500">{formatDateTime(att.created_at)}</td>
                          <td className="table-cell text-right">
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => setReviewingGen(att)}
                            >
                              <Eye className="h-3.5 w-3.5" /> Review Answers &amp; Explanations
                            </button>
                          </td>
                        </tr>
                      ))}

                      {attempts.map((att) => (
                        <tr key={att.id} className="hover:bg-slate-50/70">
                          <td className="table-cell font-medium text-slate-900">{att.quiz_title}</td>
                          <td className="table-cell font-semibold">{Math.round(att.score_percent)}%</td>
                          <td className="table-cell">
                            {att.correct_count}/{att.total}
                          </td>
                          <td className="table-cell text-xs text-slate-400">—</td>
                          <td className="table-cell text-slate-500">{formatDateTime(att.created_at)}</td>
                          <td className="table-cell text-right">
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => setReviewingApi(att)}
                            >
                              <Eye className="h-3.5 w-3.5" /> Review Answers
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <GenerateQuizModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        initialSourceKey={initialSourceKey}
        initialTitle={initialTitle}
        onGenerated={(quiz) => navigate(`/student/quizzes/${quiz.id}`)}
      />

      {reviewingGen && (
        <ReviewExplanationsModal
          open
          title={reviewingGen.quiz_title}
          scorePercent={reviewingGen.score_percent}
          correctCount={reviewingGen.correct_count}
          total={reviewingGen.total}
          answers={reviewingGen.answers.map((a) => ({
            key: a.question_id,
            question: a.question,
            options: a.options,
            selected_index: a.selected_index,
            correct_index: a.correct_index,
            correct: a.correct,
            explanation: a.explanation,
          }))}
          onClose={() => setReviewingGen(null)}
        />
      )}

      {reviewingApi && (
        <ReviewExplanationsModal
          open
          title={reviewingApi.quiz_title}
          scorePercent={reviewingApi.score_percent}
          correctCount={reviewingApi.correct_count}
          total={reviewingApi.total}
          answers={(reviewingApi.answers ?? []).map((a: AttemptReviewItem) => ({
            key: String(a.question_id),
            question: a.prompt,
            options: a.options,
            selected_index: a.selected_index,
            correct_index: a.correct_index,
            correct: a.correct,
          }))}
          onClose={() => setReviewingApi(null)}
        />
      )}
    </div>
  )
}

/* ----------------------------------------------------- Generated Quiz Player */

function GeneratedQuizRunner({ quizId }: { quizId: string }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [quiz, setQuiz] = useState<GeneratedQuizRecord | null>(() => getGeneratedQuiz(quizId))
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<Record<string, number>>({})
  const [result, setResult] = useState<GeneratedAttemptRecord | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [anotherOpen, setAnotherOpen] = useState(false)

  useEffect(() => {
    setQuiz(getGeneratedQuiz(quizId))
    setIndex(0)
    setSelected({})
    setResult(null)
  }, [quizId])

  if (!quiz) {
    return (
      <div>
        <PageHeader title="Quiz not found" />
        <EmptyState
          title="This practice quiz could not be found"
          description="Return to Quizzes to generate a new set from any PDF."
          action={
            <Link to="/student/quizzes" className="btn-primary btn-sm">
              Back to quizzes
            </Link>
          }
        />
      </div>
    )
  }

  const questions = quiz.questions
  const current = questions[index]
  const answeredCount = Object.keys(selected).length
  const progressPct = Math.round(((index + 1) / Math.max(1, questions.length)) * 100)

  const handleSubmit = () => {
    let correctCount = 0
    const answers: GeneratedAttemptAnswer[] = questions.map((q) => {
      const picked = selected[q.id] ?? null
      const correct = picked === q.correctIndex
      if (correct) correctCount += 1
      return {
        question_id: q.id,
        question: q.question,
        options: q.options,
        selected_index: picked,
        correct_index: q.correctIndex,
        correct,
        explanation: q.explanation,
      }
    })

    const scorePercent = questions.length > 0 ? (correctCount / questions.length) * 100 : 0
    let xpAwarded = 0
    if (user) {
      const bonus = scorePercent >= 90 ? 60 : scorePercent >= 60 ? 40 : 10
      const xpRes = awardXp({
        userId: user.id,
        actionType: 'quiz_passed',
        xpOverride: bonus,
        label:
          scorePercent >= 60
            ? `Passed PDF quiz: ${quiz.source_title} (${Math.round(scorePercent)}%)`
            : `Practiced PDF quiz: ${quiz.source_title} (${Math.round(scorePercent)}%)`,
        dedupKey: `gen_quiz_attempt:${quiz.id}:${Date.now()}`,
      })
      if (xpRes.awarded) xpAwarded = xpRes.xpEarned
    }

    const attempt: GeneratedAttemptRecord = {
      id: `att-${Date.now()}`,
      quiz_id: quiz.id,
      quiz_title: quiz.title,
      score_percent: scorePercent,
      correct_count: correctCount,
      total: questions.length,
      xp_awarded: xpAwarded,
      created_at: new Date().toISOString(),
      answers,
    }

    if (user) saveGeneratedAttempt(user.id, attempt)
    setResult(attempt)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={quiz.title}
        subtitle={`${quiz.difficulty} · ${quiz.questions.length} MCQs${
          quiz.pages_used.length ? ` · Grounded on pages ${quiz.pages_used.join(', ')}` : ''
        }`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/student/quizzes" className="btn-secondary btn-sm">
              <ArrowLeft className="h-4 w-4" /> All quizzes
            </Link>
            <button type="button" className="btn-teal btn-sm" onClick={() => setAnotherOpen(true)}>
              <Sparkles className="h-4 w-4" /> Generate Another Set
            </button>
          </div>
        }
      />

      {result ? (
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Score: {Math.round(result.score_percent)}%
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                You answered <strong>{result.correct_count}</strong> out of <strong>{result.total}</strong> questions correctly.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {result.xp_awarded > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3.5 py-1.5 text-sm font-bold text-[var(--ls-primary)]">
                  <Zap className="h-4 w-4" /> +{result.xp_awarded} XP awarded!
                </span>
              )}
              <span className={result.score_percent >= 60 ? 'badge-green' : 'badge-amber'}>
                {result.score_percent >= 60 ? 'Passed' : 'Keep Practicing'}
              </span>
            </div>
          </div>

          <ProgressBar value={result.score_percent} />

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => setReviewOpen(true)}>
              <Eye className="h-4 w-4" /> Review Answers &amp; Explanations
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSelected({})
                setIndex(0)
                setResult(null)
              }}
            >
              <RotateCcw className="h-4 w-4" /> Retake Quiz
            </button>
            <button type="button" className="btn-teal" onClick={() => setAnotherOpen(true)}>
              <Sparkles className="h-4 w-4" /> Generate Another Set
            </button>
          </div>
        </div>
      ) : (
        <div className="card space-y-6 p-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Question <strong>{index + 1}</strong> of <strong>{questions.length}</strong>
              </span>
              <span>
                {answeredCount}/{questions.length} answered
              </span>
            </div>
            <ProgressBar value={progressPct} />
          </div>

          <div>
            <h2 className="text-lg font-semibold leading-snug text-slate-900">{current.question}</h2>

            <div className="mt-4 space-y-2.5">
              {current.options.map((opt, oi) => {
                const active = selected[current.id] === oi
                return (
                  <button
                    key={oi}
                    type="button"
                    onClick={() => setSelected((prev) => ({ ...prev, [current.id]: oi }))}
                    className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                      active
                        ? 'border-[var(--ls-primary)] bg-indigo-50/80 font-medium text-slate-900 ring-1 ring-[var(--ls-primary)]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        active ? 'bg-[var(--ls-primary)] text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {String.fromCharCode(65 + oi)}
                    </span>
                    <span className="flex-1">{opt}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>

            <div className="flex items-center gap-2">
              {index < questions.length - 1 ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              ) : null}
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={answeredCount === 0}
                onClick={handleSubmit}
              >
                <Check className="h-4 w-4" /> Submit Quiz
              </button>
            </div>
          </div>
        </div>
      )}

      {result && (
        <ReviewExplanationsModal
          open={reviewOpen}
          title={result.quiz_title}
          scorePercent={result.score_percent}
          correctCount={result.correct_count}
          total={result.total}
          answers={result.answers.map((a) => ({
            key: a.question_id,
            question: a.question,
            options: a.options,
            selected_index: a.selected_index,
            correct_index: a.correct_index,
            correct: a.correct,
            explanation: a.explanation,
          }))}
          onClose={() => setReviewOpen(false)}
        />
      )}

      <GenerateQuizModal
        open={anotherOpen}
        onClose={() => setAnotherOpen(false)}
        initialSourceKey={quiz.source_key}
        initialTitle={quiz.source_title}
        onGenerated={(nextQuiz) => navigate(`/student/quizzes/${nextQuiz.id}`)}
      />
    </div>
  )
}

/* ----------------------------------------------------- Backend API Quiz Runner */

function ApiQuizRunner({ quizId }: { quizId: number }) {
  const { user } = useAuth()
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<Record<number, number>>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setQuiz(await quizApi.get(quizId))
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [quizId])

  useEffect(() => {
    void load()
  }, [load])

  const submit = async () => {
    if (!quiz) return
    const payload = quiz.questions
      .filter((q) => selected[q.id] !== undefined)
      .map((q) => ({ question_id: q.id, selected_index: selected[q.id] }))
    setSubmitting(true)
    setSubmitError(null)
    try {
      const submitted = await quizApi.submit(quiz.id, payload)
      setAttempt(submitted)
      if (user && submitted.score_percent >= 60) {
        const bonus = submitted.score_percent >= 90 ? 60 : 40
        awardXp({
          userId: user.id,
          actionType: 'quiz_passed',
          xpOverride: bonus,
          label: `Passed quiz: ${quiz.title} (${Math.round(submitted.score_percent)}%)`,
          dedupKey: `quiz_pass:${quiz.id}:${submitted.id}`,
        })
      }
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Spinner className="h-6 w-6" />
      </div>
    )
  }

  if (error || !quiz) {
    return (
      <div>
        <PageHeader title="Quiz" />
        <ErrorBanner message={errorMessage(error) || 'Could not load quiz.'} onRetry={load} />
      </div>
    )
  }

  const current = quiz.questions[index]
  const answeredCount = Object.keys(selected).length

  return (
    <div className="space-y-6">
      <PageHeader
        title={quiz.title}
        subtitle={quiz.description || `${quiz.questions.length} questions`}
        actions={
          <Link to="/student/quizzes" className="btn-secondary btn-sm">
            <ArrowLeft className="h-4 w-4" /> All quizzes
          </Link>
        }
      />

      {submitError ? <ErrorBanner message={errorMessage(submitError)} /> : null}

      {attempt ? (
        <div className="card space-y-5 p-6">
          <h2 className="text-2xl font-bold text-slate-900">
            Score: {Math.round(attempt.score_percent)}% ({attempt.correct_count}/{attempt.total})
          </h2>
          <ProgressBar value={attempt.score_percent} />
          <div className="space-y-3">
            {attempt.answers.map((ans, idx) => (
              <div key={ans.question_id} className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-semibold text-slate-900">
                  {idx + 1}. {ans.prompt}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {ans.correct ? 'Correct' : `Incorrect — Correct: ${ans.options[ans.correct_index]}`}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : current ? (
        <div className="card space-y-5 p-6">
          <ProgressBar value={Math.round(((index + 1) / Math.max(1, quiz.questions.length)) * 100)} />
          <h2 className="text-lg font-semibold text-slate-900">
            {index + 1}. {current.prompt}
          </h2>
          <div className="space-y-2">
            {current.options.map((opt, oi) => {
              const active = selected[current.id] === oi
              return (
                <button
                  key={oi}
                  type="button"
                  onClick={() => setSelected((prev) => ({ ...prev, [current.id]: oi }))}
                  className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                    active ? 'border-[var(--ls-primary)] bg-indigo-50/80 ring-1 ring-[var(--ls-primary)]' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-bold">{String.fromCharCode(65 + oi)}.</span>
                  <span>{opt}</span>
                </button>
              )
            })}
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <div className="flex gap-2">
              {index < quiz.questions.length - 1 && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setIndex((i) => Math.min(quiz.questions.length - 1, i + 1))}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={submitting || answeredCount === 0}
                onClick={() => void submit()}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />} Submit Quiz
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default function StudentQuizzes() {
  const { quizId } = useParams()
  if (!quizId) return <QuizList />
  if (quizId.startsWith('gen-')) return <GeneratedQuizRunner quizId={quizId} />
  const id = Number(quizId)
  if (!Number.isFinite(id)) return <QuizList />
  return <ApiQuizRunner quizId={id} />
}
