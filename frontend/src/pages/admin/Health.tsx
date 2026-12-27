import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileText,
  Layers,
  RefreshCw,
  Server,
  Users,
  XCircle,
} from 'lucide-react'
import { adminApi } from '../../api/services'
import { EmptyState, ErrorBanner, OllamaBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { errorMessage, formatDateTime, isOllamaOffline } from '../../lib/hooks'
import type { AdminHealth, OllamaStatus, Role } from '../../types'

const ROLE_ORDER: Role[] = ['student', 'teacher', 'admin']
const ROLE_LABEL: Record<Role, string> = { student: 'Students', teacher: 'Teachers', admin: 'Admins' }
const ROLE_BADGE: Record<Role, string> = { student: 'badge-slate', teacher: 'badge-blue', admin: 'badge-amber' }

/** Fallback used whenever the engine cannot be reached, so the page never crashes on a timeout. */
const OFFLINE_STATUS: OllamaStatus = {
  reachable: false,
  model: '',
  model_available: false,
  loaded_models: [],
  installed_models: [],
}

type LoadMode = 'initial' | 'manual' | 'auto'

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-slate-400">{empty}</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <span key={item} className="badge-slate font-mono">
          {item}
        </span>
      ))}
    </div>
  )
}

export default function AdminHealth() {
  const [health, setHealth] = useState<AdminHealth | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastChecked, setLastChecked] = useState<Date | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [rechecking, setRechecking] = useState(false)
  const [ollamaError, setOllamaError] = useState<string | null>(null)

  // Read the latest payload without making `load` depend on mutable state.
  const healthRef = useRef<AdminHealth | null>(null)

  const load = useCallback(async (mode: LoadMode) => {
    if (mode === 'initial') setLoading(true)
    if (mode === 'manual') setRefreshing(true)
    try {
      const data = await adminApi.health()
      healthRef.current = data
      setHealth(data)
      setError(null)
      setLastChecked(new Date())
    } catch (err) {
      // Keep serving the last good snapshot on silent background refreshes.
      if (mode !== 'auto' || !healthRef.current) setError(errorMessage(err))
    } finally {
      if (mode === 'initial') setLoading(false)
      if (mode === 'manual') setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void load('initial')
  }, [load])

  useEffect(() => {
    const id = window.setInterval(() => {
      void load('auto')
    }, 15000)
    return () => window.clearInterval(id)
  }, [load])

  const recheck = useCallback(async () => {
    setRechecking(true)
    setOllamaError(null)
    try {
      const status = await adminApi.ollama()
      setHealth((prev) => (prev ? { ...prev, ollama: status } : prev))
      setLastChecked(new Date())
    } catch (err) {
      // A timeout or offline engine must render the offline state instead of crashing.
      setOllamaError(isOllamaOffline(err) ? null : errorMessage(err))
      setHealth((prev) => (prev ? { ...prev, ollama: { ...OFFLINE_STATUS, model: prev.ollama.model } } : prev))
    } finally {
      setRechecking(false)
    }
  }, [])

  if (loading && !health) {
    return (
      <div>
        <PageHeader title="System Health" subtitle="Live snapshot of the LearnSphere AI backend and local AI engine." />
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      </div>
    )
  }

  if (!health) {
    return (
      <div>
        <PageHeader title="System Health" subtitle="Live snapshot of the LearnSphere AI backend and local AI engine." />
        {error ? (
          <ErrorBanner message={error} onRetry={() => void load('manual')} />
        ) : (
          <EmptyState
            title="No health data"
            description="The backend did not return a health snapshot."
            action={
              <button type="button" className="btn-secondary btn-sm" onClick={() => void load('manual')}>
                Retry
              </button>
            }
          />
        )}
      </div>
    )
  }

  const ollama = health.ollama
  const roleCounts = ROLE_ORDER.map((role) => ({ role, count: health.users_by_role[role] ?? 0 }))

  return (
    <div>
      <PageHeader
        title="System Health"
        subtitle="Live snapshot of the LearnSphere AI backend and local AI engine."
        actions={
          <>
            {lastChecked && <span className="text-xs text-slate-500">Last checked {formatDateTime(lastChecked.toISOString())}</span>}
            <button type="button" className="btn-secondary btn-sm" onClick={() => void load('manual')} disabled={refreshing}>
              {refreshing ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void load('manual')} />}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Total users" value={health.users} icon={<Users className="h-4 w-4" />} hint="Registered accounts" />
        <StatCard label="Courses" value={health.courses} icon={<BookOpen className="h-4 w-4" />} hint="Across all teachers" />
        <StatCard label="Indexed PDFs" value={health.indexed_pdfs} icon={<FileText className="h-4 w-4" />} hint="Ready for retrieval" />
        <StatCard label="Vectors" value={health.vector_count} icon={<Layers className="h-4 w-4" />} hint="In the FAISS index" />
        <StatCard label="Quiz attempts" value={health.quiz_attempts} icon={<ClipboardCheck className="h-4 w-4" />} hint="All submissions" />
        <StatCard label="Database" value={health.database} icon={<Database className="h-4 w-4" />} hint="Primary datastore" />
      </div>

      <div className="card mt-4 p-5">
        <h2 className="text-sm font-semibold text-slate-900">Accounts by role</h2>
        <p className="mt-0.5 text-xs text-slate-500">Distribution of the {health.users} registered accounts.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {roleCounts.map(({ role, count }) => (
            <div key={role} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <span className={ROLE_BADGE[role]}>{ROLE_LABEL[role]}</span>
              <span className="text-lg font-semibold text-slate-900">{count}</span>
            </div>
          ))}
        </div>
      </div>

      {!ollama.reachable && <OllamaBanner />}

      <div className="card mt-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Server className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Local AI engine (Ollama)</h2>
              <p className="text-xs text-slate-500">Runs entirely on this machine.</p>
            </div>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => void recheck()} disabled={rechecking}>
            {rechecking ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Recheck
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Connection</p>
            <div className="mt-2">
              <span className={ollama.reachable ? 'badge-green' : 'badge-red'}>
                {ollama.reachable ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                {ollama.reachable ? 'Reachable' : 'Offline'}
              </span>
              {ollamaError && <p className="mt-2 text-xs text-red-600">{ollamaError}</p>}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Configured model</p>
            <div className="mt-2 flex items-center gap-2">
              <span className="font-mono text-sm text-slate-800">{ollama.model || '—'}</span>
              <span className={ollama.model_available ? 'badge-green' : 'badge-amber'}>
                {ollama.model_available ? 'Available' : 'Not pulled'}
              </span>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Loaded in memory</p>
            <div className="mt-2">
              <ChipList items={ollama.loaded_models} empty="None loaded" />
            </div>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Installed</p>
            <div className="mt-2">
              <ChipList items={ollama.installed_models} empty="No models installed" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
