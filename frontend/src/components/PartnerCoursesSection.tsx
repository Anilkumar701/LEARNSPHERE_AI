import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  PlayCircle,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react'
import { CourseWorkspaceModal } from './CourseWorkspaceModal'
import { useAuth } from '../context/AuthContext'
import {
  CURATED_CATALOG,
  type CuratedCourseTrack,
  type CuratedPlatform,
} from '../data/curatedCatalog'
import { XP_UPDATED_EVENT, awardXp, readGamificationState } from '../lib/gamification'
import { ACADEMIC_BRANCHES, type Branch } from '../types'

const PLATFORM_STYLE: Record<CuratedPlatform, { pill: string; bar: string }> = {
  W3Schools: {
    pill: 'bg-teal-50 text-teal-800 ring-1 ring-teal-200',
    bar: 'from-teal-600 to-cyan-600',
  },
  GeeksforGeeks: {
    pill: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    bar: 'from-emerald-600 to-green-600',
  },
  'roadmap.sh': {
    pill: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
    bar: 'from-indigo-600 to-violet-600',
  },
}

const PLATFORMS: ('All' | CuratedPlatform)[] = ['All', 'W3Schools', 'GeeksforGeeks', 'roadmap.sh']

export function PartnerCoursesSection({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth()
  const [platform, setPlatform] = useState<'All' | CuratedPlatform>('All')
  const [branchFilter, setBranchFilter] = useState<'All' | Branch>('All')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [completedCounts, setCompletedCounts] = useState<Record<string, number>>({})
  const [openTrack, setOpenTrack] = useState<CuratedCourseTrack | null>(null)

  const syncCounts = () => {
    if (!user) return
    const state = readGamificationState(user.id)
    const map: Record<string, number> = {}
    for (const log of state.logs) {
      if (log.dedup_key?.startsWith('partner:')) {
        const courseId = log.dedup_key.split(':')[1]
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
    const q = search.trim().toLowerCase()
    return CURATED_CATALOG.filter((course) => {
      if (platform !== 'All' && course.platform !== platform) return false
      if (branchFilter !== 'All' && !course.branches.includes(branchFilter)) return false
      if (!q) return true
      return (
        course.title.toLowerCase().includes(q) ||
        course.subject.toLowerCase().includes(q) ||
        course.platform.toLowerCase().includes(q) ||
        course.description.toLowerCase().includes(q)
      )
    })
  }, [platform, branchFilter, search])

  const completeModule = (course: CuratedCourseTrack) => {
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
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <Sparkles className="h-5 w-5 text-[var(--ls-primary)]" />
            Free Courses &amp; Roadmaps
          </h2>
          <p className="text-xs text-slate-500">
            18 curated tracks from W3Schools, GeeksforGeeks &amp; roadmap.sh — each with downloadable 4-page PDF notes, YouTube lectures, and a grounded AI Tutor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PLATFORMS.map((p) => {
            const count =
              p === 'All'
                ? CURATED_CATALOG.length
                : CURATED_CATALOG.filter((c) => c.platform === p).length
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPlatform(p)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  platform === p
                    ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {p}
                <span className={platform === p ? 'text-white/80' : 'text-slate-400'}>({count})</span>
              </button>
            )
          })}
          <select
            className="input h-8 w-32 py-1 text-xs"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value as 'All' | Branch)}
            aria-label="Filter courses by branch"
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

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          className="input pl-9"
          placeholder="Search W3Schools, GeeksforGeeks, or roadmap.sh tracks by title or skill…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {notice && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
          {notice}
        </p>
      )}

      <div className={`grid gap-4 sm:grid-cols-2 ${compact ? 'lg:grid-cols-2 xl:grid-cols-3' : 'lg:grid-cols-3'}`}>
        {filtered.map((course) => {
          const style = PLATFORM_STYLE[course.platform]
          const doneCount = completedCounts[course.id] ?? 0
          return (
            <article key={course.id} className="card card-hover flex flex-col overflow-hidden">
              <div className={`h-1.5 bg-gradient-to-r ${style.bar}`} />
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${style.pill}`}>
                    {course.platform}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">{course.level}</span>
                </div>

                <h3 className="mt-2.5 text-sm font-bold leading-snug text-slate-900 line-clamp-2">
                  {course.title}
                </h3>
                <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">{course.description}</p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    <PlayCircle className="h-3 w-3 text-[var(--ls-primary)]" />
                    {course.videos.length} Videos
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    <FileText className="h-3 w-3 text-emerald-600" />
                    {course.page_count}p PDF Notes
                  </span>
                  <span className="text-slate-400">· {course.duration_hint}</span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1">
                  {course.branches.slice(0, 4).map((b) => (
                    <span key={b} className="badge-slate text-[10px]">
                      {b}
                    </span>
                  ))}
                  {doneCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> {doneCount} done
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn-primary btn-sm flex-1"
                      onClick={() => setOpenTrack(course)}
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      Open Course
                    </button>
                    <a
                      href={course.external_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary btn-sm px-2.5"
                      title={`Open official ${course.platform} page`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm w-full"
                    onClick={() => completeModule(course)}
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

      {filtered.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          No courses match those filters. Try clearing the search or choosing <strong>All</strong> platforms.
        </p>
      )}

      <CourseWorkspaceModal track={openTrack} onClose={() => setOpenTrack(null)} />
    </section>
  )
}
