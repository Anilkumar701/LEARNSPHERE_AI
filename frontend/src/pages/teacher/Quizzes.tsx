import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ClipboardCheck, FileText, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react'
import { courseApi, quizApi, ragApi } from '../../api/services'
import { EmptyState, ErrorBanner, Modal, OllamaBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { errorMessage, isOllamaOffline } from '../../lib/hooks'
import type { CourseSummary, DocumentOut, Question, Quiz } from '../../types'

type QuizFilter = 'all' | 'published' | 'draft'

export default function TeacherQuizzes() {
  const { quizId } = useParams()
  const id = quizId ? Number(quizId) : null
  if (id !== null && Number.isFinite(id)) return <QuizEditor quizId={id} />
  return <QuizList />
}

function QuizList() {
  const navigate = useNavigate()
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null)
  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<QuizFilter>('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [createTitle, setCreateTitle] = useState('')
  const [createDescription, setCreateDescription] = useState('')
  const [createCourseId, setCreateCourseId] = useState('')
  const [createPublished, setCreatePublished] = useState(false)
  const [createSaving, setCreateSaving] = useState(false)
  const [createError, setCreateError] = useState<unknown>(null)

  const [genOpen, setGenOpen] = useState(false)
  const [documents, setDocuments] = useState<DocumentOut[]>([])
  const [docsLoading, setDocsLoading] = useState(false)
  const [genDocId, setGenDocId] = useState('')
  const [genCount, setGenCount] = useState('5')
  const [genTitle, setGenTitle] = useState('')
  const [genCourseId, setGenCourseId] = useState('')
  const [genSaving, setGenSaving] = useState(false)
  const [genError, setGenError] = useState<unknown>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [quizList, courseList] = await Promise.all([quizApi.list(), courseApi.list()])
      setQuizzes(quizList)
      setCourses(courseList)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const courseName = (courseId: number | null): string | null => {
    if (courseId === null) return null
    return courses.find((course) => course.id === courseId)?.title ?? null
  }

  const togglePublish = async (quiz: Quiz) => {
    setBusyId(quiz.id)
    setActionError(null)
    try {
      await quizApi.update(quiz.id, { published: !quiz.published })
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  const deleteQuiz = async (quiz: Quiz) => {
    if (!window.confirm(`Delete quiz "${quiz.title}" and its questions?`)) return
    setBusyId(quiz.id)
    setActionError(null)
    try {
      await quizApi.remove(quiz.id)
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  const openCreate = () => {
    setCreateTitle('')
    setCreateDescription('')
    setCreateCourseId('')
    setCreatePublished(false)
    setCreateError(null)
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    if (!createTitle.trim()) {
      setCreateError(new Error('A quiz title is required.'))
      return
    }
    setCreateSaving(true)
    setCreateError(null)
    try {
      const created = await quizApi.create({
        title: createTitle.trim(),
        description: createDescription.trim(),
        course_id: createCourseId === '' ? null : Number(createCourseId),
        module_id: null,
        published: createPublished,
      })
      setCreateOpen(false)
      navigate(`/teacher/quizzes/${created.id}`)
    } catch (err) {
      setCreateError(err)
    } finally {
      setCreateSaving(false)
    }
  }

  const openGenerate = async () => {
    setGenDocId('')
    setGenCount('5')
    setGenTitle('')
    setGenCourseId('')
    setGenError(null)
    setGenOpen(true)
    setDocsLoading(true)
    try {
      setDocuments(await ragApi.listDocuments())
    } catch (err) {
      setGenError(err)
    } finally {
      setDocsLoading(false)
    }
  }

  const submitGenerate = async () => {
    if (genDocId === '') {
      setGenError(new Error('Choose a source PDF to generate from.'))
      return
    }
    const count = Number(genCount)
    if (!Number.isFinite(count) || count < 1 || count > 10) {
      setGenError(new Error('Question count must be between 1 and 10.'))
      return
    }
    setGenSaving(true)
    setGenError(null)
    try {
      const quiz = await quizApi.generate({
        document_id: Number(genDocId),
        count: Math.round(count),
        title: genTitle.trim() || undefined,
        course_id: genCourseId === '' ? null : Number(genCourseId),
      })
      setGenOpen(false)
      navigate(`/teacher/quizzes/${quiz.id}`)
    } catch (err) {
      setGenError(err)
    } finally {
      setGenSaving(false)
    }
  }

  const allQuizzes = quizzes ?? []
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return allQuizzes.filter((quiz) => {
      if (filter === 'published' && !quiz.published) return false
      if (filter === 'draft' && quiz.published) return false
      if (!needle) return true
      return quiz.title.toLowerCase().includes(needle) || quiz.description.toLowerCase().includes(needle)
    })
  }, [allQuizzes, query, filter])
  const publishedCount = allQuizzes.filter((quiz) => quiz.published).length
  const totalQuestions = allQuizzes.reduce((sum, quiz) => sum + quiz.question_count, 0)
  const readyDocuments = documents.filter((doc) => doc.indexed && doc.status === 'ready')

  return (
    <div>
      <PageHeader
        title="Quiz studio"
        subtitle="Author question banks or generate them from your indexed PDFs."
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={openGenerate}>
              <Sparkles className="h-4 w-4" /> Generate from PDF
            </button>
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" /> New quiz
            </button>
          </>
        }
      />

      {error !== null && <ErrorBanner message={errorMessage(error)} onRetry={load} />}
      {error !== null && isOllamaOffline(error) && <OllamaBanner />}
      {actionError !== null && <ErrorBanner message={errorMessage(actionError)} />}
      {actionError !== null && isOllamaOffline(actionError) && <OllamaBanner />}

      {loading && !quizzes ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !quizzes ? null : allQuizzes.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No quizzes yet"
          description="Create a quiz manually, or generate one from an indexed PDF in your library."
          action={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" /> New quiz
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Quizzes" value={allQuizzes.length} hint="Question banks" icon={<ClipboardCheck className="h-4 w-4" />} />
            <StatCard
              label="Published"
              value={publishedCount}
              hint={`${allQuizzes.length - publishedCount} in draft`}
              tone="teal"
              icon={<Sparkles className="h-4 w-4" />}
            />
            <StatCard label="Questions" value={totalQuestions} hint="Across all quizzes" icon={<FileText className="h-4 w-4" />} />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                style={{ minWidth: 240 }}
                placeholder="Search quizzes"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search quizzes"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'All'],
                ['published', 'Published'],
                ['draft', 'Drafts'],
              ] as [QuizFilter, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    filter === key
                      ? 'bg-[var(--ls-navy)] text-white'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {list.length === 0 ? (
            <div className="card px-5 py-10 text-center text-sm text-slate-500">No quizzes match your filters.</div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((quiz) => {
                const course = courseName(quiz.course_id)
                return (
                  <div key={quiz.id} className="card card-hover flex flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/teacher/quizzes/${quiz.id}`} className="text-sm font-semibold text-slate-900 hover:underline">
                        {quiz.title}
                      </Link>
                      <span className={`${quiz.published ? 'badge-green' : 'badge-slate'} shrink-0`}>
                        {quiz.published ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-2 flex-1 text-sm text-slate-500">
                      {quiz.description || 'No description yet.'}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="badge-slate">
                        {quiz.question_count} {quiz.question_count === 1 ? 'question' : 'questions'}
                      </span>
                      {course && <span className="badge-blue">{course}</span>}
                    </div>
                    <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                      <Link to={`/teacher/quizzes/${quiz.id}`} className="btn-secondary btn-sm">
                        Edit questions
                      </Link>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        disabled={busyId === quiz.id}
                        onClick={() => togglePublish(quiz)}
                      >
                        {quiz.published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm ml-auto text-red-600 hover:bg-red-50"
                        disabled={busyId === quiz.id}
                        onClick={() => deleteQuiz(quiz)}
                        aria-label="Delete quiz"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      <Modal
        open={createOpen}
        title="New quiz"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={submitCreate} disabled={createSaving}>
              {createSaving && <Spinner />} Create quiz
            </button>
          </>
        }
      >
        {createError !== null && <ErrorBanner message={errorMessage(createError)} />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="create-quiz-title">
              Title
            </label>
            <input
              id="create-quiz-title"
              className="input"
              value={createTitle}
              onChange={(event) => setCreateTitle(event.target.value)}
              placeholder="Cell biology check-in"
            />
          </div>
          <div>
            <label className="label" htmlFor="create-quiz-description">
              Description
            </label>
            <textarea
              id="create-quiz-description"
              className="input min-h-[80px]"
              value={createDescription}
              onChange={(event) => setCreateDescription(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="create-quiz-course">
              Course (optional)
            </label>
            <select
              id="create-quiz-course"
              className="input"
              value={createCourseId}
              onChange={(event) => setCreateCourseId(event.target.value)}
            >
              <option value="">No course</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              checked={createPublished}
              onChange={(event) => setCreatePublished(event.target.checked)}
            />
            Publish immediately
          </label>
        </div>
      </Modal>

      <Modal
        open={genOpen}
        title="Generate quiz from PDF"
        onClose={() => setGenOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setGenOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={submitGenerate} disabled={genSaving}>
              {genSaving && <Spinner />} Generate quiz
            </button>
          </>
        }
      >
        {genError !== null && <ErrorBanner message={errorMessage(genError)} />}
        {genError !== null && isOllamaOffline(genError) && <OllamaBanner />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="gen-doc">
              Source PDF
            </label>
            {docsLoading ? (
              <div className="flex items-center gap-2 py-2 text-sm text-slate-500">
                <Spinner /> Loading your documents...
              </div>
            ) : readyDocuments.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-sm text-slate-500">
                No indexed documents available. Upload and index a PDF in your library first.
              </p>
            ) : (
              <select
                id="gen-doc"
                className="input"
                value={genDocId}
                onChange={(event) => setGenDocId(event.target.value)}
              >
                <option value="">Choose a document</option>
                {readyDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label" htmlFor="gen-count">
                Questions (1-10)
              </label>
              <input
                id="gen-count"
                type="number"
                min={1}
                max={10}
                className="input"
                value={genCount}
                onChange={(event) => setGenCount(event.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="gen-course">
                Course (optional)
              </label>
              <select
                id="gen-course"
                className="input"
                value={genCourseId}
                onChange={(event) => setGenCourseId(event.target.value)}
              >
                <option value="">No course</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="gen-title">
              Title (optional)
            </label>
            <input
              id="gen-title"
              className="input"
              value={genTitle}
              onChange={(event) => setGenTitle(event.target.value)}
              placeholder="Auto-generated from document"
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}

function QuizEditor({ quizId }: { quizId: number }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [toggling, setToggling] = useState(false)

  const [qOpen, setQOpen] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null)
  const [prompt, setPrompt] = useState('')
  const [options, setOptions] = useState<string[]>(['', ''])
  const [correctIndex, setCorrectIndex] = useState(0)
  const [topic, setTopic] = useState('')
  const [qSaving, setQSaving] = useState(false)
  const [qError, setQError] = useState<unknown>(null)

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

  const togglePublish = async () => {
    if (!quiz) return
    setToggling(true)
    setActionError(null)
    try {
      await quizApi.update(quiz.id, { published: !quiz.published })
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setToggling(false)
    }
  }

  const openAddQuestion = () => {
    setEditingQuestion(null)
    setPrompt('')
    setOptions(['', ''])
    setCorrectIndex(0)
    setTopic('')
    setQError(null)
    setQOpen(true)
  }

  const openEditQuestion = (question: Question) => {
    setEditingQuestion(question)
    setPrompt(question.prompt)
    setOptions(question.options.length >= 2 ? [...question.options] : ['', ''])
    setCorrectIndex(question.correct_index ?? 0)
    setTopic(question.topic)
    setQError(null)
    setQOpen(true)
  }

  const updateOption = (index: number, value: string) =>
    setOptions((prev) => prev.map((option, i) => (i === index ? value : option)))

  const addOption = () => setOptions((prev) => (prev.length >= 6 ? prev : [...prev, '']))

  const removeOption = (index: number) => {
    if (options.length <= 2) return
    const next = options.filter((_, i) => i !== index)
    setOptions(next)
    setCorrectIndex((current) => {
      if (current >= next.length) return next.length - 1
      return current > index ? current - 1 : current
    })
  }

  const saveQuestion = async () => {
    const trimmedOptions = options.map((option) => option.trim())
    if (!prompt.trim()) {
      setQError(new Error('A question prompt is required.'))
      return
    }
    if (trimmedOptions.length < 2) {
      setQError(new Error('Provide at least two options.'))
      return
    }
    if (trimmedOptions.some((option) => !option)) {
      setQError(new Error('Every option needs text.'))
      return
    }
    const safeCorrect = Math.max(0, Math.min(correctIndex, trimmedOptions.length - 1))
    setQSaving(true)
    setQError(null)
    try {
      if (editingQuestion) {
        await quizApi.updateQuestion(editingQuestion.id, {
          prompt: prompt.trim(),
          options: trimmedOptions,
          correct_index: safeCorrect,
          topic: topic.trim(),
        })
      } else {
        await quizApi.addQuestion(quizId, {
          prompt: prompt.trim(),
          options: trimmedOptions,
          correct_index: safeCorrect,
          topic: topic.trim(),
        })
      }
      setQOpen(false)
      await load()
    } catch (err) {
      setQError(err)
    } finally {
      setQSaving(false)
    }
  }

  const deleteQuestion = async (question: Question) => {
    if (!window.confirm('Delete this question?')) return
    setActionError(null)
    try {
      await quizApi.removeQuestion(question.id)
      await load()
    } catch (err) {
      setActionError(err)
    }
  }

  if (loading && !quiz) {
    return (
      <div>
        <PageHeader title="Quiz" subtitle="Loading quiz..." />
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      </div>
    )
  }

  if (!quiz) {
    return (
      <div>
        <PageHeader
          title="Quiz"
          actions={
            <Link to="/teacher/quizzes" className="btn-secondary">
              <ClipboardCheck className="h-4 w-4" /> All quizzes
            </Link>
          }
        />
        <ErrorBanner message={error !== null ? errorMessage(error) : 'Quiz not found.'} onRetry={load} />
        {error !== null && isOllamaOffline(error) && <OllamaBanner />}
      </div>
    )
  }

  const questions = [...quiz.questions].sort((a, b) => a.position - b.position)

  return (
    <div>
      <PageHeader
        title={quiz.title}
        subtitle={quiz.description || 'No description yet.'}
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={togglePublish} disabled={toggling}>
              {toggling && <Spinner />} {quiz.published ? 'Unpublish' : 'Publish'}
            </button>
            <Link to="/teacher/quizzes" className="btn-secondary">
              <ClipboardCheck className="h-4 w-4" /> All quizzes
            </Link>
          </>
        }
      />

      {actionError !== null && <ErrorBanner message={errorMessage(actionError)} />}
      {actionError !== null && isOllamaOffline(actionError) && <OllamaBanner />}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className={quiz.published ? 'badge-green' : 'badge-slate'}>{quiz.published ? 'Published' : 'Draft'}</span>
        <span className="badge-slate">
          {questions.length} {questions.length === 1 ? 'question' : 'questions'}
        </span>
        {quiz.document_id !== null && (
          <span className="badge-blue">
            <FileText className="h-3 w-3" /> Generated from PDF
          </span>
        )}
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">Questions</h2>
        <button type="button" className="btn-primary btn-sm" onClick={openAddQuestion}>
          <Plus className="h-4 w-4" /> Add question
        </button>
      </div>

      {questions.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No questions yet"
          description="Add your first question to build out this quiz."
          action={
            <button type="button" className="btn-primary" onClick={openAddQuestion}>
              <Plus className="h-4 w-4" /> Add question
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {questions.map((question, index) => (
            <div key={question.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    <span className="text-slate-400">Q{index + 1}.</span> {question.prompt}
                  </p>
                  {question.topic && <span className="badge-slate mt-2 inline-flex">{question.topic}</span>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => openEditQuestion(question)}
                    aria-label="Edit question"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                    onClick={() => deleteQuestion(question)}
                    aria-label="Delete question"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5">
                {question.options.map((option, optionIndex) => {
                  const isCorrect = optionIndex === question.correct_index
                  return (
                    <li
                      key={optionIndex}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                        isCorrect
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                          isCorrect ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {String.fromCharCode(65 + optionIndex)}
                      </span>
                      <span className="flex-1">{option}</span>
                      {isCorrect && <span className="text-xs font-medium">Correct</span>}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={qOpen}
        wide
        title={editingQuestion ? 'Edit question' : 'Add question'}
        onClose={() => setQOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setQOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={saveQuestion} disabled={qSaving}>
              {qSaving && <Spinner />} {editingQuestion ? 'Save question' : 'Add question'}
            </button>
          </>
        }
      >
        {qError !== null && <ErrorBanner message={errorMessage(qError)} />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="question-prompt">
              Prompt
            </label>
            <textarea
              id="question-prompt"
              className="input min-h-[88px]"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Which organelle produces ATP?"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">Options</span>
              <button type="button" className="btn-ghost btn-sm" onClick={addOption} disabled={options.length >= 6}>
                <Plus className="h-3.5 w-3.5" /> Add option
              </button>
            </div>
            <div className="space-y-2">
              {options.map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCorrectIndex(index)}
                    title="Mark as correct answer"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold ${
                      index === correctIndex
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        : 'border-slate-300 bg-white text-slate-500'
                    }`}
                  >
                    {String.fromCharCode(65 + index)}
                  </button>
                  <input
                    className="input"
                    value={option}
                    onChange={(event) => updateOption(index, event.target.value)}
                    placeholder={`Option ${String.fromCharCode(65 + index)}`}
                  />
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => removeOption(index)}
                    disabled={options.length <= 2}
                    aria-label="Remove option"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">Click a letter to mark the correct answer. Between 2 and 6 options.</p>
          </div>
          <div>
            <label className="label" htmlFor="question-topic">
              Topic
            </label>
            <input
              id="question-topic"
              className="input"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="e.g. Cellular respiration"
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
