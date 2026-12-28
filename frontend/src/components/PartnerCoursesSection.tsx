import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ExternalLink, Sparkles, Zap } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { PARTNER_COURSES, type PartnerCourse, type PartnerPlatform } from '../data/partnerCourses'
import { XP_UPDATED_EVENT, awardXp, readGamificationState } from '../lib/gamification'
import { ACADEMIC_BRANCHES, type Branch } from '../types'

const PLATFORM_STYLE: Record<PartnerPlatform, { pill: string; bar: string }> = {
  GeeksforGeeks: {
    pill: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    bar: 'from-emerald-600 to-teal-600',
  },
  W3Schools: {
    pill: 'bg-teal-50 text-teal-800 ring-1 ring-teal-200',
    bar: 'from-teal-600 to-cyan-600',
  },
  Coursera: {
    pill: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
    bar: 'from-blue-600 to-indigo-600',
  },
}

const PLATFORMS: ('All' | PartnerPlatform)[] = ['All', 'GeeksforGeeks', 'W3Schools', 'Coursera']

export function PartnerCoursesSection({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth()
  const [platform, setPlatform] = useState<'All' | PartnerPlatform>('All')
  const [branchFilter, setBranchFilter] = useState<'All' | Branch>('All')
  const [notice, setNotice] = useState<string | null>(null)
  const [completedCounts, setCompletedCounts] = useState<Record<string, number>>({})

  const syncCounts = () => {
    if (!user) return
    const state = readGamificationState(user.id)
    const map: Record<string, number> = {}
    for (const log of state.logs) {
      if (log.dedup_key?.startsWith('partner:')) {
        const parts = log.dedup_key.split(':')
        const courseId = parts[1]
        if (courseId) map[courseId] = (map[courseId] ?? 0) + 1
      }
    }
    setCompletedCounts(map)
  }

  useEffect(() => {
    syncCounts()
    window.addEventListener(XP_UPDATED_EVENT, syncCounts)
    return () => window.removeEventListener(XP_UPDATED_EVENT, syncCounts)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  const filtered = useMemo(() => {
    return PARTNER_COURSES.filter((course) => {
      if (platform !== 'All' && course.platform !== platform) return false
      if (branchFilter !== 'All' && !course.branches.includes(branchFilter)) return false
      return true
    })
  }, [platform, branchFilter])

  const completeModule = (course: PartnerCourse) => {
    if (!user) return
    const nextIdx = (completedCounts[course.id] ?? 0) + 1
    const res = awardXp({
      userId: user.id,
      actionType: 'topic_completed',
      xpOverride: 25,
      label: `Completed ${course.platform} module ${nextIdx}: ${course.title}`,
      dedupKey: `partner:${course.id}:m${nextIdx}`,
    })
    if (res.awarded) {
      setNotice(`+25 XP earned for completing Module ${nextIdx} of "${course.title}" (${course.platform})!`)
      syncCounts()
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <Sparkles className="h-5 w-5 text-[var(--ls-primary)]" />
            Free Partner Courses
          </h2>
          <p className="text-xs text-slate-500">
            Curated free tracks from GeeksforGeeks, W3Schools, and Coursera (Free Audit). Earn +25 XP per completed module.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PLATFORMS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlatform(p)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                platform === p
                  ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {p}
            </button>
          ))}
          <select
            className="input h-8 w-32 py-1 text-xs"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value as 'All' | Branch)}
            aria-label="Filter partner courses by branch"
          >
            <option value="All">All branches</option>
            {ACADEMIC_BRANCHES.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      </div>

      {notice && (
        <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </p>
      )}

      <div className={`grid gap-4 sm:grid-cols-2 ${compact ? 'lg:grid-cols-3' : 'lg:grid-cols-3 xl:grid-cols-4'}`}>
        {filtered.map((course) => {
          const style = PLATFORM_STYLE[course.platform]
          const done = completedCounts[course.id] ?? 0
          return (
            <article key={course.id} className="card card-hover flex flex-col overflow-hidden">
              <div className={`h-1.5 w-full bg-gradient-to-r ${style.bar}`} />
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${style.pill}`}>
                    {course.platform}
                  </span>
                  <span className="badge-slate text-[10px]">{course.level}</span>
                </div>

                <h3 className="mt-3 line-clamp-2 text-sm font-bold text-slate-900">{course.title}</h3>
                <p className="mt-1.5 line-clamp-2 flex-1 text-xs text-slate-500">{course.description}</p>

                <div className="mt-3 flex flex-wrap items-center gap-1">
                  {course.branches.slice(0, 4).map((b) => (
                    <span key={b} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {b}
                    </span>
                  ))}
                  {done > 0 && (
                    <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> {done}/{course.modules} done
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                  <a
                    href={course.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary btn-sm w-full"
                  >
                    Start Free Course
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => completeModule(course)}
                    className="btn-secondary btn-sm w-full"
                  >
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    Mark Module Completed (+25 XP)
                  </button>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
