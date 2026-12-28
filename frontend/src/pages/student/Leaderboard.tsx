import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Award,
  BookOpen,
  Crown,
  Flame,
  Lock,
  Medal,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react'
import { analyticsApi, courseApi, quizApi } from '../../api/services'
import { EmptyState, PageHeader, ProgressBar, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import {
  TIER_THRESHOLDS,
  XP_UPDATED_EVENT,
  buildAchievements,
  fetchLeaderboard,
  getTier,
  readGamificationState,
  type AchievementRecord,
  type LeaderboardEntry,
  type TierName,
  type UserGamificationState,
} from '../../lib/gamification'
import { formatDateTime } from '../../lib/hooks'
import { ACADEMIC_BRANCHES, type Attempt, type Branch, type CourseSummary, type StudentAnalytics } from '../../types'

type ScopeFilter = 'overall' | 'my-branch' | Branch

function tierBadgeClass(tier: TierName): string {
  return TIER_THRESHOLDS.find((t) => t.name === tier)?.badgeClass ?? 'bg-slate-100 text-slate-700'
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  )
}

function shortDay(iso: string): string {
  const date = new Date(iso.endsWith('Z') ? iso : `${iso}Z`)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString(undefined, { weekday: 'short' })
}

function AchievementIcon({ badgeKey, unlocked }: { badgeKey: string; unlocked: boolean }) {
  const cls = `h-5 w-5 ${unlocked ? '' : 'opacity-40'}`
  switch (badgeKey) {
    case 'first_pdf_mastered':
      return <BookOpen className={cls} />
    case 'streak_7_days':
      return <Flame className={cls} />
    case 'branch_top_10':
      return <Trophy className={cls} />
    case 'library_contributor':
      return <ShieldCheck className={cls} />
    default:
      return <Award className={cls} />
  }
}

export default function Leaderboard() {
  const { user } = useAuth()
  const userBranch: Branch = user?.branch ?? 'CSE'

  const [scope, setScope] = useState<ScopeFilter>('overall')
  const [loading, setLoading] = useState(true)
  const [entries, setEntries] = useState<LeaderboardEntry[]>([])
  const [xpState, setXpState] = useState<UserGamificationState>(() =>
    user ? readGamificationState(user.id) : { xp: 0, streak_days: 0, last_study_date: null, logs: [], unlocked_badges: {} },
  )
  const [analytics, setAnalytics] = useState<StudentAnalytics | null>(null)
  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [attempts, setAttempts] = useState<Attempt[]>([])

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const [studentStats, courseList, attemptList] = await Promise.all([
        user.role === 'student' ? analyticsApi.student().catch(() => null) : Promise.resolve(null),
        courseApi.list().catch(() => [] as CourseSummary[]),
        user.role === 'student' ? quizApi.myAttempts().catch(() => [] as Attempt[]) : Promise.resolve([] as Attempt[]),
      ])
      setAnalytics(studentStats)
      setCourses(courseList)
      setAttempts(attemptList)
      const local = readGamificationState(user.id)
      setXpState(local)
      const board = await fetchLeaderboard(user, studentStats?.streak_days ?? 0)
      setEntries(board)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void load()
    const onXpUpdated = () => {
      if (user) {
        setXpState(readGamificationState(user.id))
        void fetchLeaderboard(user, analytics?.streak_days ?? 0).then(setEntries)
      }
    }
    window.addEventListener(XP_UPDATED_EVENT, onXpUpdated)
    window.addEventListener('storage', onXpUpdated)
    return () => {
      window.removeEventListener(XP_UPDATED_EVENT, onXpUpdated)
      window.removeEventListener('storage', onXpUpdated)
    }
  }, [load, user, analytics?.streak_days])

  const filteredBoard = useMemo(() => {
    const base =
      scope === 'overall'
        ? entries
        : scope === 'my-branch'
          ? entries.filter((row) => row.branch === userBranch)
          : entries.filter((row) => row.branch === scope)
    return base.map((row, idx) => ({ ...row, rank: idx + 1 }))
  }, [entries, scope, userBranch])

  const selfId = user ? String(user.id) : ''
  const myEntry = filteredBoard.find((row) => row.user_id === selfId) ?? null
  const myOverallEntry = entries.find((row) => row.user_id === selfId) ?? null
  const myBranchRank = useMemo(() => {
    const branchRows = entries.filter((row) => row.branch === userBranch)
    const idx = branchRows.findIndex((row) => row.user_id === selfId)
    return idx >= 0 ? idx + 1 : null
  }, [entries, userBranch, selfId])

  const xpNeededNextRank = useMemo(() => {
    if (!myEntry || myEntry.rank <= 1) return null
    const above = filteredBoard[myEntry.rank - 2]
    if (!above) return null
    return { rank: above.rank, xp: Math.max(1, above.xp - myEntry.xp + 1) }
  }, [filteredBoard, myEntry])

  const myXp = myOverallEntry?.xp ?? xpState.xp
  const myStreak = Math.max(myOverallEntry?.streak_days ?? xpState.streak_days, analytics?.streak_days ?? 0)
  const tierInfo = getTier(myXp)
  const achievements: AchievementRecord[] = useMemo(
    () => buildAchievements({ ...xpState, xp: myXp, streak_days: myStreak }, myBranchRank),
    [xpState, myXp, myStreak, myBranchRank],
  )

  const podium = [filteredBoard[1] ?? null, filteredBoard[0] ?? null, filteredBoard[2] ?? null]

  // ---- Charts ----
  const weeklyStudyData = useMemo(() => {
    if (analytics?.study_series?.length) {
      return analytics.study_series.slice(-7).map((pt) => ({
        day: shortDay(pt.date),
        minutes: Math.round(pt.minutes),
      }))
    }
    // Derive last 7 days from XP activity logs if study_series is empty
    const map = new Map<string, number>()
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const label = d.toLocaleDateString(undefined, { weekday: 'short' })
      map.set(label, 0)
    }
    for (const log of xpState.logs) {
      const label = shortDay(log.created_at)
      if (map.has(label)) map.set(label, (map.get(label) ?? 0) + log.xp_earned)
    }
    return Array.from(map.entries()).map(([day, minutes]) => ({ day, minutes }))
  }, [analytics, xpState.logs])

  const quizAccuracyData = useMemo(() => {
    if (analytics?.recent_scores?.length) {
      return analytics.recent_scores.slice(-8).map((item, idx) => ({
        quiz: item.quiz_title.length > 14 ? `${item.quiz_title.slice(0, 14)}…` : item.quiz_title || `Quiz ${idx + 1}`,
        accuracy: Math.round(item.score_percent),
      }))
    }
    return attempts.slice(-8).map((att, idx) => ({
      quiz: att.quiz_title.length > 14 ? `${att.quiz_title.slice(0, 14)}…` : att.quiz_title || `Quiz ${idx + 1}`,
      accuracy: Math.round(att.score_percent),
    }))
  }, [analytics, attempts])

  const subjectMasteryData = useMemo(() => {
    const bySubject = new Map<string, { total: number; count: number }>()
    for (const c of courses) {
      if (!c.enrolled && c.completion_percent <= 0) continue
      const key = c.subject || c.title
      const prev = bySubject.get(key) ?? { total: 0, count: 0 }
      bySubject.set(key, { total: prev.total + c.completion_percent, count: prev.count + 1 })
    }
    for (const att of attempts) {
      for (const ans of att.answers ?? []) {
        const key = ans.topic || 'General'
        const prev = bySubject.get(key) ?? { total: 0, count: 0 }
        bySubject.set(key, { total: prev.total + (ans.correct ? 100 : 0), count: prev.count + 1 })
      }
    }
    return Array.from(bySubject.entries())
      .map(([subject, stat]) => ({
        subject: subject.length > 16 ? `${subject.slice(0, 16)}…` : subject,
        mastery: Math.round(stat.total / Math.max(1, stat.count)),
      }))
      .slice(0, 6)
  }, [courses, attempts])

  return (
    <div className="space-y-6">
      <PageHeader
        title={user?.role === 'student' ? 'Leaderboard & Progress' : 'Student Rankings (Class View)'}
        subtitle={
          user?.role === 'student'
            ? 'Track your XP, daily study streaks, branch rankings, subject mastery, and unlockable badges.'
            : 'Read-only view of active student rankings (teachers and admins are excluded).'
        }
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* Personal Summary KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Your Total XP</span>
            <Zap className="h-4 w-4 text-[var(--ls-primary)]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{myXp.toLocaleString()} XP</p>
          <div className="mt-2">
            <ProgressBar value={tierInfo.tierProgressPercent} />
            <p className="mt-1 text-xs text-slate-500">
              {tierInfo.nextTier
                ? `${tierInfo.xpToNextTier} XP to ${tierInfo.nextTier.name}`
                : 'Highest tier unlocked'}
            </p>
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Current Tier</span>
            <Medal className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className={`inline-flex rounded-full px-3 py-1 text-sm font-bold ${tierInfo.badgeClass}`}>
              {tierInfo.name}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">Bronze → Silver → Gold → Platinum</p>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Study Streak</span>
            <Flame className="h-4 w-4 text-orange-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{myStreak} days</p>
          <p className="mt-1 text-xs text-slate-500">
            {myStreak >= 7 ? '7-Day Streak badge unlocked!' : `${Math.max(0, 7 - myStreak)} more days for 7-Day Streak badge`}
          </p>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Rank ({userBranch})</span>
            <Trophy className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {myBranchRank ? `#${myBranchRank}` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {xpNeededNextRank
              ? `${xpNeededNextRank.xp} XP needed for Rank #${xpNeededNextRank.rank}`
              : 'Leading your current filter'}
          </p>
        </div>
      </div>

      {/* Top 3 Podium + Leaderboard Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--ls-line)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Rankings</h2>
            <p className="text-xs text-slate-500">
              {entries.length <= 1
                ? 'Peer rankings populate automatically as students sync their profiles.'
                : `Showing ${filteredBoard.length} learners`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setScope('overall')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                scope === 'overall' ? 'bg-[var(--ls-primary)] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Overall
            </button>
            <button
              type="button"
              onClick={() => setScope('my-branch')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                scope === 'my-branch' ? 'bg-[var(--ls-primary)] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              My Branch ({userBranch})
            </button>
            <select
              className="input h-8 w-36 py-1 text-xs"
              value={scope === 'overall' || scope === 'my-branch' ? '' : scope}
              onChange={(event) => setScope((event.target.value || 'overall') as ScopeFilter)}
              aria-label="Filter leaderboard by branch"
            >
              <option value="">Branch filter…</option>
              {ACADEMIC_BRANCHES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20 text-slate-400">
            <Spinner className="h-6 w-6" />
          </div>
        ) : filteredBoard.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Trophy className="h-5 w-5" />}
              title="No learners in this branch yet"
              description="Switch to Overall or earn XP by completing topics, reading PDFs, or passing quizzes."
            />
          </div>
        ) : (
          <div className="space-y-6 p-5">
            {/* Top 3 Podium */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
              {podium.map((slot, visualIdx) => {
                const place = visualIdx === 0 ? 2 : visualIdx === 1 ? 1 : 3
                const heightCls = place === 1 ? 'sm:min-h-[190px] ring-2 ring-amber-300 bg-gradient-to-b from-amber-50 to-white' : place === 2 ? 'sm:min-h-[160px] bg-slate-50' : 'sm:min-h-[145px] bg-orange-50/40'
                if (!slot) {
                  return (
                    <div
                      key={`empty-${place}`}
                      className={`hidden flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 p-4 text-center sm:flex ${heightCls}`}
                    >
                      <span className="text-xs font-semibold text-slate-400">#{place} Open Spot</span>
                    </div>
                  )
                }
                const isSelf = slot.user_id === selfId
                return (
                  <div
                    key={slot.user_id}
                    className={`flex flex-col items-center justify-center rounded-2xl border border-slate-200 p-4 text-center shadow-sm ${heightCls} ${
                      isSelf ? 'ring-2 ring-[var(--ls-primary)]' : ''
                    }`}
                  >
                    {place === 1 ? (
                      <Crown className="mb-1.5 h-6 w-6 text-amber-500" />
                    ) : (
                      <Medal className={`mb-1.5 h-5 w-5 ${place === 2 ? 'text-slate-400' : 'text-amber-700'}`} />
                    )}
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ls-primary)] text-sm font-bold text-white shadow">
                      {initials(slot.full_name)}
                    </span>
                    <p className="mt-2 truncate text-sm font-bold text-slate-900">
                      {slot.full_name} {isSelf && <span className="badge-blue ml-1">You</span>}
                    </p>
                    <p className="text-xs text-slate-500">{slot.branch}</p>
                    <p className="mt-1.5 text-lg font-extrabold text-[var(--ls-primary)]">{slot.xp.toLocaleString()} XP</p>
                    <div className="mt-1.5 flex items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-orange-600">
                        <Flame className="h-3.5 w-3.5" /> {slot.streak_days}d
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tierBadgeClass(slot.tier)}`}>
                        {slot.tier}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Leaderboard Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="table-head">Rank #</th>
                    <th className="table-head">Student Name</th>
                    <th className="table-head">Branch</th>
                    <th className="table-head">Study Streak</th>
                    <th className="table-head">Total XP</th>
                    <th className="table-head">Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredBoard.map((row) => {
                    const isSelf = row.user_id === selfId
                    const above = row.rank > 1 ? filteredBoard[row.rank - 2] : null
                    const diff = isSelf && above ? Math.max(1, above.xp - row.xp + 1) : null
                    return (
                      <tr
                        key={row.user_id}
                        className={isSelf ? 'bg-indigo-50/70 font-medium' : 'hover:bg-slate-50/70'}
                      >
                        <td className="table-cell font-bold text-slate-900">#{row.rank}</td>
                        <td className="table-cell">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700">
                              {initials(row.full_name)}
                            </span>
                            <div>
                              <span className="text-sm font-semibold text-slate-900">{row.full_name}</span>
                              {isSelf && <span className="badge-blue ml-2">You</span>}
                              {diff !== null && (
                                <p className="text-[11px] font-medium text-[var(--ls-primary)]">
                                  {diff} XP needed for Rank #{row.rank - 1}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="table-cell">
                          <span className="badge-slate">{row.branch}</span>
                        </td>
                        <td className="table-cell">
                          <span className="inline-flex items-center gap-1 text-orange-600">
                            <Flame className="h-3.5 w-3.5" /> {row.streak_days} days
                          </span>
                        </td>
                        <td className="table-cell font-bold text-slate-900">{row.xp.toLocaleString()} XP</td>
                        <td className="table-cell">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${tierBadgeClass(row.tier)}`}>
                            {row.tier}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Analytics Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Weekly Study Activity</h3>
            <TrendingUp className="h-4 w-4 text-[var(--ls-primary)]" />
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyStudyData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="weeklyActivityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2b3a8f" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#2b3a8f" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="minutes"
                  name={analytics?.study_series?.length ? 'Study mins' : 'XP earned'}
                  stroke="#2b3a8f"
                  strokeWidth={2}
                  fill="url(#weeklyActivityGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Quiz Accuracy %</h3>
            <Target className="h-4 w-4 text-emerald-600" />
          </div>
          {quizAccuracyData.length === 0 ? (
            <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center text-xs text-slate-400">
              Complete a quiz to track accuracy over time.
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={quizAccuracyData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="quiz" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="accuracy" name="Accuracy %" stroke="#0e93a4" strokeWidth={2.5} dot={{ r: 3.5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Subject-Wise Mastery</h3>
            <Sparkles className="h-4 w-4 text-indigo-500" />
          </div>
          {subjectMasteryData.length === 0 ? (
            <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center text-xs text-slate-400">
              Enroll in courses or take quizzes to build subject mastery.
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectMasteryData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="subject" tick={{ fontSize: 10, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Bar dataKey="mastery" name="Mastery %" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Achievements Shelf */}
      <div className="card p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Achievements Shelf</h2>
            <p className="text-xs text-slate-500">
              {achievements.filter((a) => a.unlocked_at).length} of {achievements.length} badges unlocked
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {achievements.map((badge) => {
            const unlocked = Boolean(badge.unlocked_at)
            return (
              <div
                key={badge.badge_key}
                className={`rounded-xl border p-4 transition ${
                  unlocked
                    ? 'border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      unlocked ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    <AchievementIcon badgeKey={badge.badge_key} unlocked={unlocked} />
                  </span>
                  {unlocked ? (
                    <span className="badge-green">Unlocked</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      <Lock className="h-3 w-3" /> Locked
                    </span>
                  )}
                </div>
                <h3 className="mt-3 text-sm font-bold text-slate-900">{badge.badge_title}</h3>
                <p className="mt-1 text-xs text-slate-500">{badge.description}</p>
                <div className="mt-3">
                  <ProgressBar value={badge.progress_percent} />
                  <p className="mt-1 text-[11px] font-medium text-slate-500">
                    {unlocked && badge.unlocked_at
                      ? `Earned ${formatDateTime(badge.unlocked_at)}`
                      : badge.progress_label}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Recent XP Log */}
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Recent XP Activity</h2>
          <span className="text-xs text-slate-400">
            +25 topic · +15 PDF read · +10 download · +50 share · +40 quiz pass
          </span>
        </div>
        {xpState.logs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-400">
            No XP logged yet. Complete a topic, read a library PDF, share a note, or pass a quiz to start earning XP.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {xpState.logs.slice(0, 12).map((log) => (
              <li key={log.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-slate-900">{log.label}</p>
                  <p className="text-xs text-slate-400">{formatDateTime(log.created_at)}</p>
                </div>
                <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-[var(--ls-primary)]">
                  +{log.xp_earned} XP
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
