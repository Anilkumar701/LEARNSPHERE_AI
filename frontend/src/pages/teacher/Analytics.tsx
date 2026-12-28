import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  Flame,
  RefreshCw,
  Search,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { authFetch } from '../../api/client'
import { quizApi } from '../../api/services'
import { ErrorBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { SEEDED_LIBRARY_RESOURCES } from '../../data/seededLibrary'
import { errorMessage } from '../../lib/hooks'
import { fetchRemoteLibraryResources } from '../../lib/libraryResources'
import type { LibraryResourceRecord, Quiz } from '../../types'

interface ActiveStudentRow {
  user_id: string
  full_name: string
  branch: string
  xp: number
  streak_days: number
  role: string
}

export default function TeacherAnalytics() {
  const [students, setStudents] = useState<ActiveStudentRow[]>([])
  const [library, setLibrary] = useState<LibraryResourceRecord[]>([])
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [branchFilter, setBranchFilter] = useState('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [boardResp, remoteLib, quizList] = await Promise.all([
        authFetch('/api/leaderboard').catch(() => null),
        fetchRemoteLibraryResources().catch(() => [] as LibraryResourceRecord[]),
        quizApi.list().catch(() => [] as Quiz[]),
      ])

      if (boardResp && boardResp.ok) {
        const json = (await boardResp.json()) as { entries?: ActiveStudentRow[] }
        const list = Array.isArray(json.entries)
          ? json.entries.filter((r) => (r.role ?? 'student') === 'student')
          : []
        setStudents(list)
      }

      const knownKeys = new Set(remoteLib.map((r) => r.s3_key))
      setLibrary([...remoteLib, ...SEEDED_LIBRARY_RESOURCES.filter((s) => !knownKeys.has(s.s3_key))])
      setQuizzes(quizList)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const branches = useMemo(() => {
    return [...new Set(students.map((s) => s.branch || 'Common'))].sort()
  }, [students])

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase()
    return students.filter((s) => {
      if (branchFilter !== 'all' && (s.branch || 'Common') !== branchFilter) return false
      if (!q) return true
      return s.full_name.toLowerCase().includes(q) || (s.branch || '').toLowerCase().includes(q)
    })
  }, [students, query, branchFilter])

  const totalXp = useMemo(() => students.reduce((sum, s) => sum + Number(s.xp || 0), 0), [students])
  const publishedQuizzes = useMemo(() => quizzes.filter((q) => q.published).length, [quizzes])
  const verifiedMaterials = useMemo(() => library.filter((m) => m.is_verified).length, [library])

  const branchChart = useMemo(() => {
    const map = new Map<string, { branch: string; students: number; xp: number }>()
    for (const s of students) {
      const b = s.branch || 'Common'
      const cur = map.get(b) ?? { branch: b, students: 0, xp: 0 }
      cur.students += 1
      cur.xp += Number(s.xp || 0)
      map.set(b, cur)
    }
    return [...map.values()].sort((a, b) => b.xp - a.xp)
  }, [students])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Class Progress"
        subtitle="Compact live metrics across active students, Digital Library materials, and Quiz Studio."
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Library Materials"
              value={library.length}
              hint={`${verifiedMaterials} Faculty Verified`}
              icon={<BookOpen className="h-4 w-4" />}
            />
            <StatCard
              label="Published Quizzes"
              value={publishedQuizzes}
              hint={`${quizzes.length} total in Quiz Studio`}
              icon={<ClipboardCheck className="h-4 w-4" />}
            />
            <StatCard
              label="Active Students"
              value={students.length}
              hint="Verified student accounts"
              tone="teal"
              icon={<Users className="h-4 w-4" />}
            />
            <StatCard
              label="Total Student XP"
              value={totalXp.toLocaleString()}
              hint="Combined class engagement"
              icon={<Zap className="h-4 w-4" />}
            />
          </div>

          {branchChart.length > 0 && (
            <div className="card p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Class XP by Branch</h2>
                  <p className="text-xs text-slate-500">Live engagement aggregated from active student profiles.</p>
                </div>
                <Link to="/teacher/leaderboard" className="btn-ghost btn-sm">
                  Leaderboard <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={branchChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="branch" tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} tickLine={false} axisLine={false} width={40} />
                    <Tooltip cursor={{ fill: 'rgba(43, 58, 143, 0.06)' }} />
                    <Bar dataKey="xp" fill="#2b3a8f" radius={[6, 6, 0, 0]} maxBarSize={52} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Trophy className="h-4 w-4 text-amber-500" />
                  Active Student Activity ({filteredStudents.length})
                </h2>
                <p className="text-xs text-slate-500">Teachers and admins are excluded from student rankings.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input h-9 pl-8 text-xs"
                    placeholder="Search student…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  className="input h-9 w-36 py-1 text-xs"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  aria-label="Filter by branch"
                >
                  <option value="all">All branches</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="table-head">Rank</th>
                    <th className="table-head">Student</th>
                    <th className="table-head">Branch</th>
                    <th className="table-head">Streak</th>
                    <th className="table-head text-right">Total XP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.map((s, idx) => (
                    <tr key={s.user_id} className="hover:bg-slate-50/70">
                      <td className="table-cell font-mono text-xs font-bold text-slate-500">#{idx + 1}</td>
                      <td className="table-cell font-medium text-slate-900">{s.full_name}</td>
                      <td className="table-cell"><span className="badge-blue">{s.branch || 'Common'}</span></td>
                      <td className="table-cell">
                        <span className="inline-flex items-center gap-1 text-xs text-slate-600">
                          <Flame className="h-3.5 w-3.5 text-amber-500" />
                          {Number(s.streak_days || 0)}d
                        </span>
                      </td>
                      <td className="table-cell text-right font-semibold text-slate-900">
                        {Number(s.xp || 0).toLocaleString()} XP
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
