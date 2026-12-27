import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarChart3, Download, Search, TrendingUp, Users, Wifi, X } from 'lucide-react'
import { getToken } from '../../api/client'
import { analyticsApi } from '../../api/services'
import { EmptyState, ErrorBanner, Modal, OllamaBanner, PageHeader, ProgressBar, Spinner, StatCard } from '../../components/ui'
import { downloadCsv, errorMessage, formatMinutes, isOllamaOffline } from '../../lib/hooks'
import type { StudentProgress, TeacherAnalytics } from '../../types'

const AT_RISK_THRESHOLD = 50

type FilterKey = 'all' | 'atRisk' | 'online'
type SortKey = 'completion-asc' | 'completion-desc' | 'quiz' | 'study' | 'name'

/** Best-effort extraction of online user ids from an unknown presence frame. */
function extractOnlineIds(payload: unknown): number[] | null {
  const toIds = (value: unknown[]): number[] =>
    value.filter((item): item is number => typeof item === 'number')
  if (Array.isArray(payload)) {
    const ids = toIds(payload)
    return ids.length ? ids : null
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>
    for (const key of ['online_user_ids', 'user_ids', 'online']) {
      const value = record[key]
      if (Array.isArray(value)) return toIds(value)
    }
  }
  return null
}

function OnlineDot({ online }: { online: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={`inline-block h-2.5 w-2.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-slate-300'}`}
        aria-label={online ? 'Online' : 'Offline'}
      />
      <span className="text-xs text-slate-500">{online ? 'Online' : 'Offline'}</span>
    </span>
  )
}

export default function TeacherAnalytics() {
  const [data, setData] = useState<TeacherAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [liveOnline, setLiveOnline] = useState<Set<number> | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterKey>('all')
  const [sortBy, setSortBy] = useState<SortKey>('completion-asc')
  const [selected, setSelected] = useState<StudentProgress | null>(null)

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

  useEffect(() => {
    if (!data || data.courses.length === 0) return
    setActiveId((current) => {
      if (current !== null && data.courses.some((course) => course.course_id === current)) return current
      return data.courses[0].course_id
    })
  }, [data])

  const activeCourse = courses.find((course) => course.course_id === activeId) ?? courses[0] ?? null
  const activeCourseId = activeCourse?.course_id ?? null

  // Live presence: the socket keeps us registered in the course room; the REST
  // `online` flags are the baseline and any recognised frame can refine them.
  useEffect(() => {
    setLiveOnline(null)
    if (activeCourseId === null) return
    const token = getToken()
    if (!token) return
    let socket: WebSocket | null = null
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const url = `${protocol}//${window.location.host}/api/ws/presence?token=${encodeURIComponent(token)}&course_id=${activeCourseId}`
      socket = new WebSocket(url)
      socket.addEventListener('message', (event: MessageEvent) => {
        if (typeof event.data !== 'string' || !event.data.trim()) return
        try {
          const ids = extractOnlineIds(JSON.parse(event.data) as unknown)
          if (ids) setLiveOnline(new Set(ids))
        } catch {
          /* ignore empty or non-JSON frames */
        }
      })
      socket.addEventListener('error', () => {
        /* presence is best-effort: never let a socket error break the page */
      })
    } catch {
      /* ignore connection failures */
    }
    return () => {
      try {
        socket?.close()
      } catch {
        /* ignore */
      }
    }
  }, [activeCourseId])

  const isOnline = (student: StudentProgress): boolean =>
    liveOnline ? liveOnline.has(student.user_id) : student.online

  const students = activeCourse?.students ?? []
  const onlineNow = students.filter(isOnline).length
  const quizScores = students
    .map((student) => student.quiz_average)
    .filter((score): score is number => score !== null)
  const averageQuiz = quizScores.length ? quizScores.reduce((sum, score) => sum + score, 0) / quizScores.length : null
  const atRiskCount = students.filter((student) => student.completion_percent < AT_RISK_THRESHOLD).length
  const totalStudyMinutes = students.reduce((sum, student) => sum + student.study_minutes, 0)

  const visibleStudents = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = students.filter((student) => {
      if (filter === 'atRisk' && student.completion_percent >= AT_RISK_THRESHOLD) return false
      if (filter === 'online' && !isOnline(student)) return false
      if (!needle) return true
      return student.full_name.toLowerCase().includes(needle) || student.email.toLowerCase().includes(needle)
    })
    const sorted = [...filtered]
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'completion-desc':
          return b.completion_percent - a.completion_percent
        case 'quiz':
          return (b.quiz_average ?? -1) - (a.quiz_average ?? -1)
        case 'study':
          return b.study_minutes - a.study_minutes
        case 'name':
          return a.full_name.localeCompare(b.full_name)
        case 'completion-asc':
        default:
          return a.completion_percent - b.completion_percent
      }
    })
    return sorted
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, query, filter, sortBy, liveOnline])

  const chartData = students.map((student) => ({
    name: student.full_name,
    completion: Math.round(student.completion_percent),
  }))

  const exportCourse = () => {
    if (!activeCourse) return
    downloadCsv(
      `${activeCourse.title.replace(/[^\w-]+/g, '-').toLowerCase() || 'course'}-progress.csv`,
      ['Student', 'Email', 'Completion %', 'Study minutes', 'Quiz average %', 'Status'],
      visibleStudents.map((student) => [
        student.full_name,
        student.email,
        Math.round(student.completion_percent),
        student.study_minutes,
        student.quiz_average === null ? '' : Math.round(student.quiz_average),
        isOnline(student) ? 'Online' : 'Offline',
      ]),
    )
  }

  return (
    <div>
      <PageHeader
        title="Class progress"
        subtitle="Track each learner's completion, study time, and weak topics."
      />

      {error !== null && <ErrorBanner message={errorMessage(error)} onRetry={load} />}
      {error !== null && isOllamaOffline(error) && <OllamaBanner />}

      {loading && !data ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !data ? null : courses.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No courses to analyse yet"
          description="Once you create a course and learners enrol, their progress will show up here."
          action={
            <Link to="/teacher/courses" className="btn-primary">
              Go to curriculum builder
            </Link>
          }
        />
      ) : activeCourse ? (
        <div className="space-y-6">
          {courses.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {courses.map((course) => (
                <button
                  key={course.course_id}
                  type="button"
                  onClick={() => setActiveId(course.course_id)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    course.course_id === activeCourseId
                      ? 'bg-[var(--ls-navy)] text-white'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {course.title}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <StatCard label="Students" value={activeCourse.student_count} icon={<Users className="h-4 w-4" />} />
            <StatCard
              label="Avg completion"
              value={`${Math.round(activeCourse.average_completion)}%`}
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <StatCard
              label="Online now"
              value={onlineNow}
              hint="Live study room presence"
              tone="teal"
              icon={<Wifi className="h-4 w-4" />}
            />
            <StatCard
              label="Avg quiz score"
              value={averageQuiz === null ? '—' : `${Math.round(averageQuiz)}%`}
              icon={<BarChart3 className="h-4 w-4" />}
            />
            <StatCard
              label="At risk"
              value={atRiskCount}
              hint={`Below ${AT_RISK_THRESHOLD}% completion`}
              icon={<TrendingUp className="h-4 w-4" />}
            />
          </div>

          <div className="card p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Completion by student</h2>
                <p className="text-xs text-slate-500">
                  Individual progress in {activeCourse.title} (%) · {formatMinutes(totalStudyMinutes)} studied in total.
                </p>
              </div>
            </div>
            {chartData.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">No learners enrolled in this course yet.</p>
            ) : (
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
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Students</h2>
                <p className="text-xs text-slate-500">
                  {visibleStudents.length} of {students.length} learners in {activeCourse.title}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input pl-9"
                    style={{ minWidth: 190 }}
                    placeholder="Search students"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="Search students"
                  />
                </div>
                <select
                  className="input"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value as FilterKey)}
                  aria-label="Filter students"
                >
                  <option value="all">All learners</option>
                  <option value="atRisk">At risk</option>
                  <option value="online">Online now</option>
                </select>
                <select
                  className="input"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as SortKey)}
                  aria-label="Sort students"
                >
                  <option value="completion-asc">Completion: low to high</option>
                  <option value="completion-desc">Completion: high to low</option>
                  <option value="quiz">Quiz score</option>
                  <option value="study">Study time</option>
                  <option value="name">Name</option>
                </select>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={exportCourse}
                  disabled={visibleStudents.length === 0}
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </button>
              </div>
            </div>
            {students.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">No students enrolled yet.</div>
            ) : visibleStudents.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">No students match your filters.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="table-head">Student</th>
                      <th className="table-head">Completion</th>
                      <th className="table-head">Study time</th>
                      <th className="table-head">Quiz avg</th>
                      <th className="table-head">Status</th>
                      <th className="table-head" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleStudents.map((student) => (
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
                          <OnlineDot online={isOnline(student)} />
                        </td>
                        <td className="table-cell text-right">
                          <button type="button" className="btn-ghost btn-sm" onClick={() => setSelected(student)}>
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">Weak topics</h2>
              <p className="text-xs text-slate-500">Where learners struggle most, based on quiz attempts.</p>
            </div>
            {activeCourse.weak_topics.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500">
                No weak topics flagged for this course yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="table-head">Topic</th>
                      <th className="table-head">Incorrect</th>
                      <th className="table-head">Attempts</th>
                      <th className="table-head">Error rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeCourse.weak_topics.map((topic) => (
                      <tr key={topic.topic} className="hover:bg-slate-50">
                        <td className="table-cell font-medium text-slate-900">{topic.topic}</td>
                        <td className="table-cell">{topic.incorrect}</td>
                        <td className="table-cell">{topic.attempts}</td>
                        <td className="table-cell">
                          <span className={topic.error_rate >= 0.5 ? 'badge-red' : 'badge-amber'}>
                            {Math.round(topic.error_rate * 100)}%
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
      ) : null}

      <Modal
        open={selected !== null}
        title={selected ? selected.full_name : 'Student'}
        onClose={() => setSelected(null)}
        footer={
          <button type="button" className="btn-secondary" onClick={() => setSelected(null)}>
            <X className="h-4 w-4" /> Close
          </button>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900">{selected.full_name}</p>
                <p className="text-xs text-slate-500">{selected.email}</p>
              </div>
              <OnlineDot online={isOnline(selected)} />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[var(--ls-line)] p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Completion</p>
                <p className="mt-1 text-lg font-bold text-[var(--ls-ink)]">{Math.round(selected.completion_percent)}%</p>
              </div>
              <div className="rounded-xl border border-[var(--ls-line)] p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Study time</p>
                <p className="mt-1 text-lg font-bold text-[var(--ls-ink)]">{formatMinutes(selected.study_minutes)}</p>
              </div>
              <div className="rounded-xl border border-[var(--ls-line)] p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Quiz avg</p>
                <p className="mt-1 text-lg font-bold text-[var(--ls-ink)]">
                  {selected.quiz_average === null ? '—' : `${Math.round(selected.quiz_average)}%`}
                </p>
              </div>
            </div>

            <div>
              <ProgressBar
                value={selected.completion_percent}
                variant={selected.completion_percent < AT_RISK_THRESHOLD ? 'teal' : 'navy'}
              />
              <p className="mt-1.5 text-xs text-slate-500">
                {selected.completion_percent < AT_RISK_THRESHOLD
                  ? `Below the ${AT_RISK_THRESHOLD}% mark — this learner may need support.`
                  : 'On track with the rest of the class.'}
              </p>
            </div>

            {activeCourse && activeCourse.weak_topics.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
                  Course weak topics
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeCourse.weak_topics.slice(0, 6).map((topic) => (
                    <span key={topic.topic} className={topic.error_rate >= 0.5 ? 'badge-red' : 'badge-amber'}>
                      {topic.topic} · {Math.round(topic.error_rate * 100)}%
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
