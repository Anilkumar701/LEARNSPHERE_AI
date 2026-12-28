import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Compass,
  ShieldCheck,
  Sparkles,
  Trophy,
  UploadCloud,
  Users,
} from 'lucide-react'
import { authFetch } from '../../api/client'
import { quizApi } from '../../api/services'
import { ErrorBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { SEEDED_LIBRARY_RESOURCES } from '../../data/seededLibrary'
import { errorMessage } from '../../lib/hooks'
import { fetchRemoteLibraryResources } from '../../lib/libraryResources'
import type { LibraryResourceRecord, Quiz } from '../../types'

export default function TeacherOverview() {
  const { user } = useAuth()
  const [library, setLibrary] = useState<LibraryResourceRecord[]>([])
  const [quizzes, setQuizzes] = useState<Quiz[]>([])
  const [activeStudents, setActiveStudents] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [remoteLib, quizList, boardResp] = await Promise.all([
        fetchRemoteLibraryResources().catch(() => [] as LibraryResourceRecord[]),
        quizApi.list().catch(() => [] as Quiz[]),
        authFetch('/api/leaderboard').catch(() => null),
      ])

      const knownKeys = new Set(remoteLib.map((r) => r.s3_key))
      const mergedLib = [
        ...remoteLib,
        ...SEEDED_LIBRARY_RESOURCES.filter((s) => !knownKeys.has(s.s3_key)),
      ]
      setLibrary(mergedLib)
      setQuizzes(quizList)

      if (boardResp && boardResp.ok) {
        const json = (await boardResp.json()) as { entries?: Array<{ role?: string }> }
        const students = Array.isArray(json.entries)
          ? json.entries.filter((e) => (e.role ?? 'student') === 'student')
          : []
        setActiveStudents(students.length)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const pendingStudentNotes = useMemo(
    () => library.filter((item) => !item.is_verified),
    [library],
  )
  const publishedQuizzes = useMemo(
    () => quizzes.filter((q) => q.published).length,
    [quizzes],
  )
  const facultyVerifiedCount = useMemo(
    () => library.filter((item) => item.is_verified).length,
    [library],
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teacher overview"
        subtitle={`Welcome back, ${user?.full_name?.split(' ')[0] ?? 'Teacher'}. Manage verified study materials, quizzes, and student progress from one hub.`}
        actions={
          <Link to="/teacher/library" className="btn-primary">
            <UploadCloud className="h-4 w-4" /> Upload Study Material to Library
          </Link>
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
              label="Digital Library Uploads"
              value={library.length}
              hint={`${facultyVerifiedCount} Faculty Verified`}
              icon={<BookOpen className="h-4 w-4" />}
            />
            <StatCard
              label="Pending Student Notes"
              value={pendingStudentNotes.length}
              hint="Awaiting faculty verification"
              tone={pendingStudentNotes.length > 0 ? 'teal' : undefined}
              icon={<ShieldCheck className="h-4 w-4" />}
            />
            <StatCard
              label="Published Quizzes"
              value={publishedQuizzes}
              hint={`${quizzes.length} total in Quiz Studio`}
              icon={<ClipboardCheck className="h-4 w-4" />}
            />
            <StatCard
              label="Active Learners"
              value={activeStudents}
              hint="Verified student accounts"
              icon={<Users className="h-4 w-4" />}
            />
          </div>

          {/* Pending Student Uploads Queue */}
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ls-line)] px-5 py-4">
              <div>
                <h2 className="ls-section-card-title">Pending Student Notes to Verify</h2>
                <p className="text-xs text-slate-500">
                  Review Student Shared uploads in the Digital Library and mark them Faculty Verified with one click.
                </p>
              </div>
              <Link to="/teacher/library" className="btn-secondary btn-sm">
                Open Digital Library <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {pendingStudentNotes.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-slate-500">
                All student-shared uploads are verified! Click{' '}
                <Link to="/teacher/library" className="font-semibold text-[var(--ls-primary)] underline">
                  Upload Study Material to Library
                </Link>{' '}
                to share new Faculty Verified notes or books.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pendingStudentNotes.slice(0, 6).map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500">
                        {item.branch} · Sem {item.semester} · {item.subject} · {item.academic_year || '2025-26'}
                      </p>
                    </div>
                    <Link to="/teacher/library" className="btn-primary btn-sm shrink-0">
                      Review &amp; Verify
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Quick Teacher Shortcuts */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link to="/teacher/library" className="card card-hover flex flex-col gap-2 p-5">
              <span className="ls-stat-icon h-10 w-10"><UploadCloud className="h-5 w-5" /></span>
              <h3 className="text-sm font-bold text-slate-900">Digital Library</h3>
              <p className="text-xs text-slate-500">Upload Faculty Verified PDFs, verify student notes, and launch quizzes.</p>
            </Link>
            <Link to="/teacher/discover" className="card card-hover flex flex-col gap-2 p-5">
              <span className="ls-stat-icon is-teal h-10 w-10"><Compass className="h-5 w-5" /></span>
              <h3 className="text-sm font-bold text-slate-900">Free Courses</h3>
              <p className="text-xs text-slate-500">Browse 22 curated W3Schools, GeeksforGeeks, roadmap.sh &amp; Coursera tracks.</p>
            </Link>
            <Link to="/teacher/quizzes" className="card card-hover flex flex-col gap-2 p-5">
              <span className="ls-stat-icon h-10 w-10"><Sparkles className="h-5 w-5" /></span>
              <h3 className="text-sm font-bold text-slate-900">Quiz Studio</h3>
              <p className="text-xs text-slate-500">Create or auto-generate practice quizzes from any PDF in the library.</p>
            </Link>
            <Link to="/teacher/leaderboard" className="card card-hover flex flex-col gap-2 p-5">
              <span className="ls-stat-icon is-teal h-10 w-10"><Trophy className="h-5 w-5" /></span>
              <h3 className="text-sm font-bold text-slate-900">Student Rankings</h3>
              <p className="text-xs text-slate-500">View active student XP rankings across branches (read-only class view).</p>
            </Link>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-indigo-50/60 px-5 py-4">
            <div className="flex items-center gap-3">
              <BarChart3 className="h-5 w-5 text-[var(--ls-primary)]" />
              <p className="text-sm text-slate-700">
                Want to monitor learner completion and study time? Open <strong>Class Progress</strong>.
              </p>
            </div>
            <Link to="/teacher/analytics" className="btn-secondary btn-sm shrink-0">
              Class Progress <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
