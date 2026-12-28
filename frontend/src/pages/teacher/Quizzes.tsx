import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ClipboardCheck, FileText, Pencil, Plus, Search, Sparkles, Trash2, UploadCloud, X } from 'lucide-react'
import { authFetch } from '../../api/client'
import { quizApi } from '../../api/services'
import { GenerateQuizModal } from '../../components/GenerateQuizModal'
import { EmptyState, ErrorBanner, Modal, OllamaBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { SEEDED_LIBRARY_RESOURCES } from '../../data/seededLibrary'
import { errorMessage, isOllamaOffline } from '../../lib/hooks'
import { fetchRemoteLibraryResources, uploadLibraryResource } from '../../lib/libraryResources'
import { ACCEPTED_MATERIAL_EXTENSIONS, type LibraryResourceRecord, type Question, type Quiz } from '../../types'

type QuizFilter = 'all' | 'published' | 'draft'

export default function TeacherQuizzes() {
  const { quizId } = useParams()
  const id = quizId ? Number(quizId) : null
  if (id !== null && Number.isFinite(id)) return <QuizEditor quizId={id} />
  return <QuizList />
}

function QuizList() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null)
  const [libraryItems, setLibraryItems] = useState<LibraryResourceRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<QuizFilter>('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [createTitle, setCreateTitle] = useState('')
  const [createDescription, setCreateDescription] = useState('')
  const [createPublished, setCreatePublished] = useState(true)
  const [sourceMode, setSourceMode] = useState<'library' | 'upload'>('library')
  const [selectedLibraryKey, setSelectedLibraryKey] = useState('')
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [questionCount, setQuestionCount] = useState<5 | 10 | 15>(5)
  const [createStage, setCreateStage] = useState('')
  const [createSaving, setCreateSaving] = useState(false)
  const [createError, setCreateError] = useState<unknown>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [genOpen, setGenOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [quizList, remoteLib] = await Promise.all([
        quizApi.list(),
        fetchRemoteLibraryResources().catch(() => [] as LibraryResourceRecord[]),
      ])
      setQuizzes(quizList)
      const knownKeys = new Set(remoteLib.map((r) => r.s3_key))
      setLibraryItems([
        ...remoteLib,
        ...SEEDED_LIBRARY_RESOURCES.filter((s) => !knownKeys.has(s.s3_key)),
      ])
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const courseName = (_courseId: number | null): string | null => null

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
    setSelectedLibraryKey(libraryItems[0]?.s3_key ?? '')
    setUploadedFile(null)
    setSourceMode(libraryItems.length > 0 ? 'library' : 'upload')
    setQuestionCount(5)
    setCreatePublished(true)
    setCreateStage('')
    setCreateError(null)
    setCreateOpen(true)
  }

  const submitCreate = async () => {
    const chosenLib = libraryItems.find((i) => i.s3_key === selectedLibraryKey) ?? null
    const derivedTitle =
      createTitle.trim() ||
      (sourceMode === 'upload' && uploadedFile ? uploadedFile.name.replace(/\.(pdf|docx?|pptx?)$/i, '') : chosenLib?.title ?? '')
    if (!derivedTitle) {
      setCreateError(new Error('Enter a quiz title or choose/upload a study material.'))
      return
    }
    setCreateSaving(true)
    setCreateError(null)
    try {
      let targetS3Key = sourceMode === 'library' ? selectedLibraryKey : ''
      let targetTitle = derivedTitle
      let pdfBase64: string | undefined

      if (sourceMode === 'upload' && uploadedFile) {
        setCreateStage('Uploading material to S3 & Digital Library…')
        const saved = await uploadLibraryResource({
          file: uploadedFile,
          title: derivedTitle,
          branch: user?.branch ?? 'CSE',
          semester: 4,
          subject: derivedTitle,
          category: 'Course Notes',
          academicYear: '2025-26',
          uploaderId: String(user?.id ?? 'teacher'),
          uploaderName: user?.full_name ?? 'Teacher',
          uploaderRole: user?.role ?? 'teacher',
        })
        targetS3Key = saved.s3_key
        targetTitle = saved.title
        if (uploadedFile.name.toLowerCase().endsWith('.pdf') && uploadedFile.size <= 4.2 * 1024 * 1024) {
          pdfBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result ?? '').split(',')[1] ?? '')
            reader.onerror = () => reject(new Error('Could not read uploaded PDF.'))
            reader.readAsDataURL(uploadedFile)
          })
        }
      }

      setCreateStage('Creating quiz record…')
      const created = await quizApi.create({
        title: derivedTitle,
        description: createDescription.trim() || (targetS3Key ? `Generated from ${targetTitle}` : ''),
        course_id: null,
        module_id: null,
        published: createPublished,
      })

      if (targetS3Key || pdfBase64) {
        setCreateStage(`Generating ${questionCount} MCQs from study material…`)
        const genResp = await authFetch('/api/quizzes/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: targetTitle,
            s3_key: pdfBase64 ? undefined : targetS3Key,
            pdf_base64: pdfBase64,
            question_count: questionCount,
            difficulty: 'Medium',
          }),
        })
        if (genResp.ok) {
          const genData = (await genResp.json()) as {
            questions?: Array<{ question: string; options: string[]; correctIndex: number }>
          }
          for (const q of Array.isArray(genData.questions) ? genData.questions : []) {
            await quizApi
              .addQuestion(created.id, {
                prompt: q.question,
                options: q.options,
                correct_index: q.correctIndex,
                topic: targetTitle,
              })
              .catch(() => undefined)
          }
        }
      }

      setCreateOpen(false)
      await load()
      if (created?.id) navigate(`/teacher/quizzes/${created.id}`)
    } catch (err) {
      setCreateError(err)
    } finally {
      setCreateSaving(false)
      setCreateStage('')
    }
  }

  const openGenerate = () => {
    setGenOpen(true)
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
  const totalQuestions = allQuizzes.reduce((sum, quiz) => sum + Number(quiz.question_count || 0), 0)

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
                      ? 'bg-indigo-900 text-white shadow-sm'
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
        wide
        title="New quiz"
        onClose={() => !createSaving && setCreateOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" disabled={createSaving} onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={() => void submitCreate()} disabled={createSaving}>
              {createSaving && <Spinner />} {createSaving ? createStage || 'Creating…' : 'Create quiz'}
            </button>
          </>
        }
      >
        {createError !== null && <ErrorBanner message={errorMessage(createError)} />}
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="create-quiz-title">
                Quiz Title
              </label>
              <input
                id="create-quiz-title"
                className="input"
                value={createTitle}
                onChange={(event) => setCreateTitle(event.target.value)}
                placeholder="e.g. Operating Systems Unit 1"
              />
            </div>
            <div>
              <label className="label">Number of Questions</label>
              <div className="grid grid-cols-3 gap-1.5">
                {([5, 10, 15] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setQuestionCount(cnt)}
                    className={`rounded-lg py-2 text-xs font-bold transition ${
                      questionCount === cnt
                        ? 'bg-indigo-900 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {cnt} MCQs
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="label">Study Material Source</label>
            <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  sourceMode === 'upload' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Upload PDF / Study Notes
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('library')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  sourceMode === 'library' ? 'bg-white text-indigo-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Select Digital Library Material
              </button>
            </div>

            {sourceMode === 'upload' ? (
              <div
                onClick={() => !createSaving && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center transition hover:border-[var(--ls-primary)]"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_MATERIAL_EXTENSIONS}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null
                    setUploadedFile(f)
                    if (f && !createTitle.trim()) {
                      setCreateTitle(f.name.replace(/\.(pdf|docx?|pptx?)$/i, ''))
                    }
                    e.target.value = ''
                  }}
                />
                {uploadedFile ? (
                  <p className="text-xs font-semibold text-emerald-700">
                    Selected: {uploadedFile.name} (auto-saved as Faculty Verified in Digital Library)
                  </p>
                ) : (
                  <>
                    <UploadCloud className="mb-1.5 h-6 w-6 text-[var(--ls-primary)]" />
                    <p className="text-xs font-medium text-slate-700">
                      Click to upload PDF, DOC, DOCX, PPT, or PPTX
                    </p>
                  </>
                )}
              </div>
            ) : (
              <select
                className="input"
                value={selectedLibraryKey}
                onChange={(event) => setSelectedLibraryKey(event.target.value)}
                aria-label="Select Digital Library Material"
              >
                <option value="">No source (manual blank quiz)</option>
                {libraryItems.map((item) => (
                  <option key={item.s3_key} value={item.s3_key}>
                    {item.title} ({item.branch} · {item.is_verified ? 'Verified' : 'Student Shared'})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="label" htmlFor="create-quiz-description">
              Description (optional)
            </label>
            <textarea
              id="create-quiz-description"
              className="input min-h-[68px]"
              value={createDescription}
              onChange={(event) => setCreateDescription(event.target.value)}
              placeholder="Short instructions for students…"
            />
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

      <GenerateQuizModal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        onGenerated={async (quiz) => {
          try {
            const created = await quizApi.create({
              title: quiz.title,
              description: `Generated from ${quiz.source_title} (${quiz.difficulty})`,
              course_id: null,
              module_id: null,
              published: true,
            })
            for (const q of quiz.questions) {
              await quizApi.addQuestion(created.id, {
                prompt: q.question,
                options: q.options,
                correct_index: q.correctIndex,
                topic: quiz.subject || 'General',
              }).catch(() => undefined)
            }
            await load()
          } catch (err) {
            setActionError(err)
          }
        }}
      />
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
