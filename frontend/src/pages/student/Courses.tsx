import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, GraduationCap, Loader2 } from 'lucide-react'
import { courseApi } from '../../api/services'
import { PartnerCoursesSection } from '../../components/PartnerCoursesSection'
import { EmptyState, ErrorBanner, OllamaBanner, PageHeader, ProgressBar, Spinner } from '../../components/ui'
import { errorMessage, isOllamaOffline } from '../../lib/hooks'
import type { CourseSummary } from '../../types'

function CourseCardBody({ course }: { course: CourseSummary }) {
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900 line-clamp-2">{course.title}</h3>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="badge-slate">{course.subject}</span>
          {course.published ? <span className="badge-green">Published</span> : <span className="badge-amber">Draft</span>}
        </div>
      </div>
      {course.description && (
        <p className="mt-2 text-sm text-slate-600 line-clamp-2">{course.description}</p>
      )}
      <p className="mt-3 text-xs text-slate-500">By {course.teacher_name}</p>
      <div className="mt-3 flex items-center gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1">
          <BookOpen className="h-3.5 w-3.5" /> {course.module_count} modules
        </span>
        <span>{course.lesson_count} lessons</span>
      </div>
      {course.enrolled && (
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
            <span>Progress</span>
            <span className="font-medium text-slate-700">{Math.round(course.completion_percent)}%</span>
          </div>
          <ProgressBar value={course.completion_percent} />
        </div>
      )}
    </>
  )
}

function EnrolledCard({ course }: { course: CourseSummary }) {
  return (
    <Link to={`/student/courses/${course.id}`} className="card block p-5 transition hover:border-slate-300 hover:shadow-md">
      <CourseCardBody course={course} />
    </Link>
  )
}

function CatalogCard({
  course,
  enrolling,
  onEnroll,
}: {
  course: CourseSummary
  enrolling: boolean
  onEnroll: (course: CourseSummary) => void
}) {
  return (
    <div className="card flex flex-col p-5">
      <CourseCardBody course={course} />
      <div className="mt-4 flex flex-1 items-end">
        <button type="button" className="btn-primary btn-sm w-full" disabled={enrolling} onClick={() => onEnroll(course)}>
          {enrolling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Enroll
        </button>
      </div>
    </div>
  )
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
        <span className="text-sm text-slate-500">{count}</span>
      </div>
      {children}
    </section>
  )
}

export default function StudentCourses() {
  const navigate = useNavigate()
  const [mine, setMine] = useState<CourseSummary[]>([])
  const [catalog, setCatalog] = useState<CourseSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [enrollingId, setEnrollingId] = useState<number | null>(null)
  const [viewTab, setViewTab] = useState<'all' | 'partner'>('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [enrolled, all] = await Promise.all([courseApi.list(), courseApi.catalog()])
      setMine(enrolled)
      setCatalog(all)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const handleEnroll = async (course: CourseSummary) => {
    setEnrollingId(course.id)
    setActionError(null)
    try {
      await courseApi.enroll(course.id)
      navigate(`/student/courses/${course.id}`)
    } catch (err) {
      setActionError(err)
    } finally {
      setEnrollingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Courses"
        subtitle="Enrolled courses, published catalog, and curated free partner tracks (GeeksforGeeks, W3Schools, Coursera)."
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setViewTab('all')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            viewTab === 'all'
              ? 'bg-[var(--ls-primary)] text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          University Courses
        </button>
        <button
          type="button"
          onClick={() => setViewTab('partner')}
          className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
            viewTab === 'partner'
              ? 'bg-[var(--ls-primary)] text-white shadow-sm'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Free Courses &amp; Roadmaps (18)
        </button>
      </div>

      {viewTab === 'partner' ? (
        <PartnerCoursesSection />
      ) : (
        <>
          {actionError ? <ErrorBanner message={errorMessage(actionError)} onRetry={() => setActionError(null)} /> : null}
          {isOllamaOffline(error) && <OllamaBanner />}
          {error ? <ErrorBanner message={errorMessage(error)} onRetry={load} /> : null}

          {loading ? (
            <div className="flex items-center justify-center py-24 text-slate-400">
              <Spinner className="h-6 w-6" />
            </div>
          ) : (
            <div className="space-y-10">
              <Section title="My courses" count={mine.length}>
                {mine.length === 0 ? (
                  <EmptyState
                    icon={<GraduationCap className="h-5 w-5" />}
                    title="You are not enrolled in any course yet"
                    description="Browse the catalog below and enroll to start learning."
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {mine.map((course) => (
                      <EnrolledCard key={course.id} course={course} />
                    ))}
                  </div>
                )}
              </Section>

              <Section title="Course catalog" count={catalog.length}>
                {catalog.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen className="h-5 w-5" />}
                    title="No published courses yet"
                    description="Check back once your teachers publish their material."
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {catalog.map((course) => (
                      <CatalogCard
                        key={course.id}
                        course={course}
                        enrolling={enrollingId === course.id}
                        onEnroll={handleEnroll}
                      />
                    ))}
                  </div>
                )}
              </Section>

              <PartnerCoursesSection />
            </div>
          )}
        </>
      )}
    </div>
  )
}
