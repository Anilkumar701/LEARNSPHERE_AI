import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Bot, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, Clock, Download, FileText, Loader2, Sparkles } from 'lucide-react'
import { courseApi } from '../../api/services'
import { Markdown } from '../../components/Markdown'
import { EmptyState, ErrorBanner, OllamaBanner, PageHeader, ProgressBar, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import {
  MATERIALS_UPDATED_EVENT,
  downloadCourseMaterial,
  formatBytes,
  listCourseMaterials,
} from '../../lib/courseMaterials'
import { awardXp } from '../../lib/gamification'
import { errorMessage, formatDuration, isOllamaOffline, useStudyTimer } from '../../lib/hooks'
import type { CourseDetail, CourseMaterialRecord, Lesson, Module } from '../../types'

function LessonButton({
  lesson,
  active,
  onSelect,
}: {
  lesson: Lesson
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${
        active ? 'bg-[var(--ls-navy)] text-white' : 'text-slate-600 hover:bg-slate-100'
      }`}
    >
      {lesson.completed ? (
        <Check className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-emerald-600'}`} />
      ) : (
        <Circle className={`h-4 w-4 shrink-0 ${active ? 'text-white/60' : 'text-slate-300'}`} />
      )}
      <span className="min-w-0 flex-1 truncate">{lesson.title}</span>
    </button>
  )
}

function ModuleGroup({
  module,
  open,
  activeLessonId,
  onToggle,
  onSelectLesson,
}: {
  module: Module
  open: boolean
  activeLessonId: number | null
  onToggle: () => void
  onSelectLesson: (lesson: Lesson) => void
}) {
  const completed = module.lessons.filter((lesson) => lesson.completed).length
  return (
    <div className="border-b border-slate-100 last:border-b-0">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-2 px-3 py-3 text-left">
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? '' : '-rotate-90'}`} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-800">{module.title}</span>
          <span className="block text-xs text-slate-500">
            {completed}/{module.lessons.length} completed
          </span>
        </span>
      </button>
      {open && (
        <div className="space-y-0.5 px-1.5 pb-2">
          {module.lessons.length === 0 ? (
            <p className="px-2.5 py-1.5 text-xs text-slate-400">No lessons in this module.</p>
          ) : (
            module.lessons.map((lesson) => (
              <LessonButton
                key={lesson.id}
                lesson={lesson}
                active={lesson.id === activeLessonId}
                onSelect={() => onSelectLesson(lesson)}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}

export default function StudentCourseView() {
  const { user } = useAuth()
  const { courseId } = useParams()
  const navigate = useNavigate()
  const id = (courseId ?? '') as unknown as number
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [materials, setMaterials] = useState<CourseMaterialRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())
  const [progressBusy, setProgressBusy] = useState(false)
  const [enrolling, setEnrolling] = useState(false)

  useEffect(() => {
    if (!courseId) return
    const sync = () => setMaterials(listCourseMaterials(id))
    sync()
    window.addEventListener(MATERIALS_UPDATED_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(MATERIALS_UPDATED_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [courseId, id])

  const lessons = useMemo(() => (course ? course.modules.flatMap((module) => module.lessons) : []), [course])
  const selectedLesson = useMemo<Lesson | null>(() => {
    if (lessons.length === 0) return null
    return lessons.find((lesson) => lesson.id === selectedLessonId) ?? lessons[0]
  }, [lessons, selectedLessonId])
  const currentIndex = selectedLesson ? lessons.findIndex((lesson) => lesson.id === selectedLesson.id) : -1
  const prevLesson = currentIndex > 0 ? lessons[currentIndex - 1] : null
  const nextLesson = currentIndex >= 0 && currentIndex < lessons.length - 1 ? lessons[currentIndex + 1] : null

  const visibleMaterials = useMemo(() => {
    if (!selectedLesson) return materials
    const topicMatches = materials.filter((item) => item.topic_id === String(selectedLesson.id))
    const generalMatches = materials.filter(
      (item) => item.topic_id === 'overview' || item.topic_id === 'general' || item.topic_id === 'new-course',
    )
    return [...topicMatches, ...generalMatches.filter((g) => !topicMatches.some((t) => t.id === g.id))]
  }, [materials, selectedLesson])

  const { seconds } = useStudyTimer(
    course && selectedLesson ? { courseId: course.id, lessonId: selectedLesson.id } : null,
  )

  const load = useCallback(async () => {
    if (!courseId) {
      setError(new Error('This course link is invalid.'))
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      setCourse(await courseApi.get(courseId))
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [courseId])

  useEffect(() => {
    void load()
  }, [load])

  const toggleModule = (moduleId: number) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(moduleId)) next.delete(moduleId)
      else next.add(moduleId)
      return next
    })
  }

  const toggleComplete = async () => {
    if (!selectedLesson) return
    setProgressBusy(true)
    setActionError(null)
    try {
      const markingComplete = !selectedLesson.completed
      await courseApi.setProgress(selectedLesson.id, markingComplete)
      if (markingComplete && user) {
        awardXp({
          userId: user.id,
          actionType: 'topic_completed',
          label: `Completed topic: ${selectedLesson.title}`,
          dedupKey: `topic:${selectedLesson.id}`,
        })
      }
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setProgressBusy(false)
    }
  }

  const enroll = async () => {
    if (!courseId) return
    setEnrolling(true)
    setActionError(null)
    try {
      setCourse(await courseApi.enroll(courseId))
    } catch (err) {
      setActionError(err)
    } finally {
      setEnrolling(false)
    }
  }

  const askTutorAbout = (material: CourseMaterialRecord) => {
    const params = new URLSearchParams()
    params.set('courseId', String(id))
    if (material.document_id) params.set('docId', String(material.document_id))
    params.set('material', material.title)
    params.set(
      'prompt',
      `Summarize the key concepts and exam-important points from "${material.title}" (${material.subject || course?.subject || 'Course'} · ${material.topic_title || selectedLesson?.title || 'Overview'}).`,
    )
    navigate(`/student/tutor?${params.toString()}`)
  }

  const generateQuizAbout = (material: CourseMaterialRecord) => {
    const params = new URLSearchParams()
    params.set('generate', '1')
    params.set('sourceKey', material.s3_key)
    params.set('title', material.title)
    navigate(`/student/quizzes?${params.toString()}`)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400">
        <Spinner className="h-6 w-6" />
      </div>
    )
  }

  if (error || !course) {
    return (
      <div>
        <PageHeader title="Course" />
        {isOllamaOffline(error) && <OllamaBanner />}
        <ErrorBanner message={errorMessage(error) || 'This course could not be found.'} onRetry={load} />
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={course.title}
        subtitle={`By ${course.teacher_name}`}
        actions={
          <>
            <span className="badge-slate">{course.subject}</span>
            {course.published ? <span className="badge-green">Published</span> : <span className="badge-amber">Draft</span>}
            {course.enrolled ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500">
                <Clock className="h-3.5 w-3.5" /> {formatDuration(seconds)} this session
              </span>
            ) : (
              <button type="button" className="btn-primary btn-sm" disabled={enrolling} onClick={enroll}>
                {enrolling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enroll
              </button>
            )}
          </>
        }
      />

      {actionError ? <ErrorBanner message={errorMessage(actionError)} onRetry={() => setActionError(null)} /> : null}

      {course.enrolled && (
        <div className="mb-6">
          <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
            <span>Course progress</span>
            <span className="font-medium text-slate-700">{Math.round(course.completion_percent)}%</span>
          </div>
          <ProgressBar value={course.completion_percent} />
        </div>
      )}

      {lessons.length === 0 ? (
        <EmptyState
          title="No lessons yet"
          description="This course does not have any lessons published at the moment."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="card h-fit overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">Curriculum</h2>
            </div>
            <div>
              {course.modules.map((module) => (
                <ModuleGroup
                  key={module.id}
                  module={module}
                  open={!collapsed.has(module.id)}
                  activeLessonId={selectedLesson?.id ?? null}
                  onToggle={() => toggleModule(module.id)}
                  onSelectLesson={(lesson) => setSelectedLessonId(lesson.id)}
                />
              ))}
            </div>
          </aside>

          <section>
            {selectedLesson ? (
              <div className="card p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-slate-900">{selectedLesson.title}</h2>
                    <p className="mt-1 text-xs text-slate-500">About {selectedLesson.estimated_minutes} min read</p>
                  </div>
                  <button
                    type="button"
                    className={selectedLesson.completed ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'}
                    disabled={progressBusy}
                    onClick={toggleComplete}
                  >
                    {progressBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {selectedLesson.completed ? 'Mark as incomplete' : 'Mark Lesson Complete (+20 XP)'}
                  </button>
                </div>

                {selectedLesson.content_md ? (
                  <Markdown source={selectedLesson.content_md} />
                ) : (
                  <p className="text-sm text-slate-500">This lesson has no content yet.</p>
                )}

                {visibleMaterials.length > 0 && (
                  <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <h3 className="mb-3 text-sm font-semibold text-slate-900">
                      Topic Notes &amp; Slides ({visibleMaterials.length})
                    </h3>
                    <div className="space-y-2">
                      {visibleMaterials.map((mat) => (
                        <div
                          key={mat.id}
                          className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[var(--ls-primary)]">
                              <FileText className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">{mat.title}</p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                <span className="badge-blue">{mat.file_type}</span>
                                <span className="badge-slate">{mat.branch}</span>
                                <span>
                                  Sem {mat.semester}
                                  {mat.scheme ? ` · ${mat.scheme}` : ''}
                                </span>
                                {mat.size_bytes ? <span>· {formatBytes(mat.size_bytes)}</span> : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() =>
                                void downloadCourseMaterial(mat).catch((err) => setActionError(err))
                              }
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </button>
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              onClick={() => askTutorAbout(mat)}
                            >
                              <Bot className="h-3.5 w-3.5" />
                              Ask AI Tutor
                            </button>
                            {mat.filename.toLowerCase().endsWith('.pdf') && (
                              <button
                                type="button"
                                className="btn-teal btn-sm"
                                onClick={() => generateQuizAbout(mat)}
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                                Generate Quiz
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={!prevLesson}
                    onClick={() => prevLesson && setSelectedLessonId(prevLesson.id)}
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </button>
                  <span className="text-xs text-slate-400">
                    Lesson {currentIndex + 1} of {lessons.length}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={!nextLesson}
                    onClick={() => nextLesson && setSelectedLessonId(nextLesson.id)}
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  )
}
