import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  BookOpen,
  Bot,
  ClipboardCheck,
  Clock,
  FileText,
  Flame,
  GraduationCap,
  Target,
  TrendingUp,
} from 'lucide-react'
import { analyticsApi } from '../../api/services'
import { EmptyState, ErrorBanner, OllamaBanner, ProgressBar, Spinner, StatCard } from '../../components/ui'
import { errorMessage, formatDateTime, formatMinutes, isOllamaOffline } from '../../lib/hooks'
import type { StudentAnalytics, WeakTopic } from '../../types'

function shortDate(value: string): string {
  const date = new Date(value.endsWith('Z') ? value : `${value}Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** error_rate may arrive as a 0..1 fraction or an already-scaled percentage. */
function errorPercent(value: number): number {
  const scaled = value <= 1 ? value * 100 : value
  return Math.max(0, Math.min(100, scaled))
}

function SectionCard({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="card flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--ls-line)] px-5 py-4">
        <h2 className="ls-section-card-title truncate">{title}</h2>
        {action}
      </div>
      <div className="flex-1 p-5">{children}</div>
    </div>
  )
}

function QuickLink({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  return (
    <Link
      to={to}
      className="card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <span className="ls-stat-icon h-9 w-9">{icon}</span>
      <span className="text-sm font-semibold text-[var(--ls-navy)]">{label}</span>
    </Link>
  )
}

function WeakTopicRow({ topic }: { topic: WeakTopic }) {
  const percent = errorPercent(topic.error_rate)
  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium text-slate-800">{topic.topic}</span>
        <span className="shrink-0 text-xs font-semibold text-slate-500">{percent.toFixed(0)}% wrong</span>
      </div>
      <div className="mt-2">
        <ProgressBar value={percent} />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {topic.incorrect} incorrect of {topic.attempts} attempts
      </p>
    </li>
  )
}

function DashboardBody({ data }: { data: StudentAnalytics }) {
  const series = data.study_series.map((point) => ({ ...point, label: shortDate(point.date) }))

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Overall completion"
          value={`${Math.round(data.completion_percent)}%`}
          hint="Across your enrolled courses"
          icon={<Target className="h-4 w-4" />}
        />
        <StatCard
          label="Study time"
          value={formatMinutes(data.study_minutes)}
          hint="Tracked active learning"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Average quiz score"
          value={data.average_quiz_score === null ? '—' : `${Math.round(data.average_quiz_score)}%`}
          hint={`${data.quiz_attempts} attempt${data.quiz_attempts === 1 ? '' : 's'}`}
          icon={<ClipboardCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Streak"
          value={`${data.streak_days}d`}
          hint="Consecutive study days"
          icon={<Flame className="h-4 w-4" />}
        />
        <StatCard
          label="Enrolled courses"
          value={data.enrolled_count}
          hint="Active enrolments"
          icon={<GraduationCap className="h-4 w-4" />}
        />
      </div>

      <SectionCard title="Study time">
        {series.length === 0 ? (
          <EmptyState title="No study time recorded yet" description="Open a lesson or document to start tracking." />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="studyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2a3b7d" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#2a3b7d" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={40} />
                <Tooltip
                  formatter={(value) => [`${String(value)} min`, 'Study']}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Area type="monotone" dataKey="minutes" stroke="#2a3b7d" strokeWidth={2} fill="url(#studyFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title="Continue learning"
          action={
            <Link to="/student/courses" className="ls-link-soft">
              All courses
            </Link>
          }
        >
          {data.continue_learning.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="Nothing in progress"
              description="Enroll in a course to see your next lesson here."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.continue_learning.map((item) => (
                <li key={`${item.course_id}-${item.lesson_id}`}>
                  <Link
                    to={`/student/courses/${item.course_id}`}
                    className="flex items-center gap-3 py-3 transition hover:opacity-80"
                  >
                    <span className="ls-stat-icon h-9 w-9 shrink-0">
                      <BookOpen className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{item.lesson_title}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {item.course_title} · {item.module_title}
                      </span>
                    </span>
                    <TrendingUp className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>

        <SectionCard
          title="Weak topics"
          action={
            <Link to="/student/quizzes" className="ls-link-soft">
              Practice
            </Link>
          }
        >
          {data.weak_topics.length === 0 ? (
            <EmptyState
              icon={<Target className="h-5 w-5" />}
              title="No weak topics detected"
              description="Take a quiz to see where you can improve."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.weak_topics.slice(0, 6).map((topic) => (
                <WeakTopicRow key={topic.topic} topic={topic} />
              ))}
            </ul>
          )}
        </SectionCard>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Recent scores</h2>
        </div>
        {data.recent_scores.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<ClipboardCheck className="h-5 w-5" />}
              title="No quiz attempts yet"
              description="Your most recent results will appear here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-head">Quiz</th>
                  <th className="table-head">Score</th>
                  <th className="table-head">Taken</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_scores.map((score, index) => (
                  <tr key={`${score.quiz_title}-${index}`}>
                    <td className="table-cell font-medium text-slate-900">{score.quiz_title}</td>
                    <td className="table-cell">{Math.round(score.score_percent)}%</td>
                    <td className="table-cell text-slate-500">{formatDateTime(score.taken_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <QuickLink to="/student/discover" label="Free Courses" icon={<BookOpen className="h-4 w-4" />} />
        <QuickLink to="/student/library" label="Digital Library" icon={<FileText className="h-4 w-4" />} />
        <QuickLink to="/student/tutor" label="AI Tutor" icon={<Bot className="h-4 w-4" />} />
        <QuickLink to="/student/quizzes" label="Quizzes" icon={<ClipboardCheck className="h-4 w-4" />} />
      </div>
    </div>
  )
}

export default function StudentDashboard() {
  const [data, setData] = useState<StudentAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await analyticsApi.student())
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <div>
      <div className="mb-5">
        <h1 className="ls-section-title text-xl">Your learning overview</h1>
        <p className="mt-1 text-sm text-slate-500">{today}</p>
      </div>
      {isOllamaOffline(error) && <OllamaBanner />}
      {error ? <ErrorBanner message={errorMessage(error)} onRetry={load} /> : null}
      {loading ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : data ? (
        <DashboardBody data={data} />
      ) : null}
    </div>
  )
}
