import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Clock,
  Download,
  Search,
  TrendingUp,
  Users,
  Wifi,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { analyticsApi } from '../../api/services'
import { EmptyState, ErrorBanner, OllamaBanner, PageHeader, ProgressBar, Spinner, StatCard } from '../../components/ui'
import { downloadCsv, errorMessage, formatMinutes, isOllamaOffline } from '../../lib/hooks'
import type { StudentProgress, TeacherAnalytics, WeakTopic } from '../../types'

const AT_RISK_THRESHOLD = 50

function OnlineDot({ online }: { online: boolean }) {
  return (
    <span
      className={`inline-block h-2.5 w-2.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-300'}`}
      title={online ? 'Online' : 'Offline'}
      aria-label={online ? 'Online' : 'Offline'}
    />
  )
}

function WeakTopicChips({ topics }: { topics: WeakTopic[] }) {
  if (topics.length === 0) {
    return <p className="mt-4 text-xs text-slate-400">No weak topics flagged.</p>
  }
  return (
    <div className="mt-4">
      <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">Weak topics</p>
      <div className="flex flex-wrap gap-1.5">
        {topics.map((topic) => (
          <span key={topic.topic} className={topic.error_rate >= 0.5 ? 'badge-red' : 'badge-amber'}>
            {topic.topic} · {Math.round(topic.error_rate * 100)}%
          </span>
        ))}
      </div>
    </div>
  )
}

export default function TeacherOverview() {
  const [data, setData] = useState<TeacherAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [query, setQuery] = useState('')
  const [onlyAtRisk, setOnlyAtRisk] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await analyticsApi.teacher())
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const courses = data?.courses ?? []

  // De-duplicate learners across courses, keeping their best completion so the
  // headline numbers count each person once.
  const learners = useMemo(() => {
    const map = new Map<number, StudentProgress>()
    for (const course of courses) {
      for (const student of course.students) {
        const existing = map.get(student.user_id)
        if (!existing || student.completion_percent > existing.completion_percent) {
          map.set(student.user_id, student)
        }
      }
    }
    return Array.from(map.values())
  }, [courses])

  const courseCount = courses.length
  const totalStudents = learners.length
  const onlineNow = learners.filter((student) => student.online).length
  const totalStudyMinutes = learners.reduce((sum, student) => sum + student.study_minutes, 0)
  const averageCompletion = courseCount
    ? courses.reduce((sum, course) => sum + course.average_completion, 0) / courseCount
    : 0
  const atRisk = learners.filter((student) => student.completion_percent < AT_RISK_THRESHOLD).length

  const chartData = courses.map((course) => ({
    name: course.title,
    completion: Math.round(course.average_completion),
  }))

  // Lowest completion first so the learners who need help sit at the top.
  const snapshot = useMemo(
    () => [...learners].sort((a, b) => a.completion_percent - b.completion_percent),
    [learners],
  )

  const needsAttention = useMemo(
    () => snapshot.filter((student) => student.completion_percent < AT_RISK_THRESHOLD).slice(0, 5),
    [snapshot],
  )

  const filteredSnapshot = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return snapshot.filter((student) => {
      if (onlyAtRisk && student.completion_percent >= AT_RISK_THRESHOLD) return false
      if (!needle) return true
      return (
        student.full_name.toLowerCase().includes(needle) || student.email.toLowerCase().includes(needle)
      )
    })
  }, [snapshot, query, onlyAtRisk])

  const exportSnapshot = () => {
    downloadCsv(
      `learners-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Learner', 'Email', 'Completion %', 'Study minutes', 'Quiz average %', 'Status'],
      filteredSnapshot.map((student) => [
        student.full_name,
        student.email,
        Math.round(student.completion_percent),
        student.study_minutes,
        student.quiz_average === null ? '' : Math.round(student.quiz_average),
        student.online ? 'Online' : 'Offline',
      ]),
    )
  }

  return (
    <div>
      <PageHeader
        title="Teacher overview"
        subtitle="A live pulse on your courses, learners, and class health."
        actions={
          <Link to="/teacher/courses" className="btn-primary">
            <BookOpen className="h-4 w-4" /> Curriculum builder
          </Link>
        }
      />

      {error !== null && <ErrorBanner message={errorMessage(error)} onRetry={load} />}
      {error !== null && isOllamaOffline(error) && <OllamaBanner />}

      {loading && !data ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !data ? null : courseCount === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No courses yet"
          description="Create your first course to start building curriculum and tracking learner progress."
          action={
            <Link to="/teacher/courses" className="btn-primary">
              Create a course
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Courses" value={courseCount} hint="Published and drafts" icon={<BookOpen className="h-4 w-4" />} />
            <StatCard label="Learners" value={totalStudents} hint="Unique across your courses" icon={<Users className="h-4 w-4" />} />
            <StatCard
              label="Online now"
              value={onlineNow}
              hint="Studying right now"
              tone="teal"
              icon={<Wifi className="h-4 w-4" />}
            />
            <StatCard
              label="Avg completion"
              value={`${Math.round(averageCompletion)}%`}
              hint="Across all courses"
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <StatCard
              label="At risk"
              value={atRisk}
              hint={`Below ${AT_RISK_THRESHOLD}% completion`}
              icon={<AlertTriangle className="h-4 w-4" />}
            />
            <StatCard
              label="Study time"
              value={formatMinutes(totalStudyMinutes)}
              hint="Total across learners"
              icon={<Clock className="h-4 w-4" />}
            />
          </div>

          {needsAttention.length > 0 && (
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--ls-line)] px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="ls-stat-icon is-teal h-9 w-9">
                    <AlertTriangle className="h-4 w-4" />
                  </span>
                  <div>
                    <h2 className="ls-section-card-title">Needs attention</h2>
                    <p className="text-xs text-slate-500">Learners below {AT_RISK_THRESHOLD}% completion — consider a nudge.</p>
                  </div>
                </div>
                <Link to="/teacher/analytics" className="btn-ghost btn-sm">
                  Full analytics <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <ul className="divide-y divide-slate-100">
                {needsAttention.map((student) => (
                  <li key={student.user_id} className="flex items-center gap-4 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{student.full_name}</p>
                      <p className="truncate text-xs text-slate-500">{student.email}</p>
                    </div>
                    <div className="hidden w-40 shrink-0 sm:block">
                      <ProgressBar value={student.completion_percent} variant="teal" />
                    </div>
                    <span className="badge-red shrink-0">{Math.round(student.completion_percent)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card p-5">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-slate-900">Average completion by course</h2>
              <p className="text-xs text-slate-500">How far your learners have progressed, per course (%).</p>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 8, left: -12 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    interval={0}
                    angle={-12}
                    textAnchor="end"
                    height={64}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  <Tooltip cursor={{ fill: 'rgba(43, 58, 143, 0.06)' }} />
                  <Bar dataKey="completion" fill="#2b3a8f" radius={[6, 6, 0, 0]} maxBarSize={56} unit="%" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {courses.map((course) => (
              <div key={course.course_id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900">{course.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {course.student_count} {course.student_count === 1 ? 'learner' : 'learners'}
                    </p>
                  </div>
                  <span className="badge-slate shrink-0">{Math.round(course.average_completion)}% complete</span>
                </div>
                <div className="mt-3">
                  <ProgressBar value={course.average_completion} />
                </div>
                <WeakTopicChips topics={course.weak_topics} />
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3">
                  <Link to={`/teacher/courses/${course.course_id}`} className="btn-secondary btn-sm">
                    Manage
                  </Link>
                  <Link to="/teacher/analytics" className="btn-ghost btn-sm">
                    Analytics <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Learner snapshot</h2>
                <p className="text-xs text-slate-500">
                  {filteredSnapshot.length} of {snapshot.length} learners · lowest completion first.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input pl-9"
                    style={{ minWidth: 200 }}
                    placeholder="Search learners"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="Search learners"
                  />
                </div>
                <button
                  type="button"
                  className={onlyAtRisk ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                  onClick={() => setOnlyAtRisk((value) => !value)}
                  aria-pressed={onlyAtRisk}
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> At risk only
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={exportSnapshot} disabled={filteredSnapshot.length === 0}>
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              </div>
            </div>
            {filteredSnapshot.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                {snapshot.length === 0 ? 'No learners have enrolled yet.' : 'No learners match your filters.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="table-head">Learner</th>
                      <th className="table-head">Completion</th>
                      <th className="table-head">Study time</th>
                      <th className="table-head">Quiz avg</th>
                      <th className="table-head">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSnapshot.map((student) => (
                      <tr key={student.user_id} className="hover:bg-slate-50">
                        <td className="table-cell">
                          <p className="font-medium text-slate-900">{student.full_name}</p>
                          <p className="text-xs text-slate-500">{student.email}</p>
                        </td>
                        <td className="table-cell">
                          <div className="flex items-center gap-2">
                            <div className="hidden w-28 sm:block">
                              <ProgressBar
                                value={student.completion_percent}
                                variant={student.completion_percent < AT_RISK_THRESHOLD ? 'teal' : 'navy'}
                              />
                            </div>
                            <span className="text-xs text-slate-600">{Math.round(student.completion_percent)}%</span>
                          </div>
                        </td>
                        <td className="table-cell">{formatMinutes(student.study_minutes)}</td>
                        <td className="table-cell">
                          {student.quiz_average === null ? '—' : `${Math.round(student.quiz_average)}%`}
                        </td>
                        <td className="table-cell">
                          <span className="inline-flex items-center gap-2">
                            <OnlineDot online={student.online} />
                            <span className="text-xs text-slate-500">{student.online ? 'Online' : 'Offline'}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
