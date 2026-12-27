import { useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Clock, GraduationCap, Loader2, LogOut, MailCheck, RefreshCw, ShieldAlert } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Spinner } from './ui'
import type { Role, UserStatus } from '../types'

export const HOME_BY_ROLE: Record<Role, string> = {
  student: '/student',
  teacher: '/teacher',
  admin: '/admin',
}

const ROLE_LABEL: Record<Role, string> = { student: 'Student', teacher: 'Teacher', admin: 'Administrator' }

/**
 * Lockout screen for privileged accounts that are still awaiting (or were denied)
 * administrator verification. Confidential dashboards stay unreachable until the
 * account status becomes active.
 */
function VerificationPending({ status }: { status: UserStatus }) {
  const { user, logout, refresh } = useAuth()
  const navigate = useNavigate()
  const [checking, setChecking] = useState(false)
  const rejected = status === 'rejected'

  const recheck = async () => {
    setChecking(true)
    try {
      await refresh()
    } finally {
      setChecking(false)
    }
  }

  const signOut = async () => {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="ls-auth-shell flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="card overflow-hidden text-center">
          <div
            className={`flex flex-col items-center px-6 py-8 text-white ${
              rejected ? 'bg-gradient-to-br from-rose-600 to-rose-800' : 'bg-gradient-to-br from-[#243178] to-[#141c3a]'
            }`}
          >
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
              {rejected ? <ShieldAlert className="h-7 w-7" /> : <Clock className="h-7 w-7" />}
            </span>
            <h1 className="text-xl font-bold tracking-tight">
              {rejected ? 'Access request declined' : 'Verification pending'}
            </h1>
            <p className="mt-1.5 max-w-sm text-sm text-white/80">
              {rejected
                ? 'An administrator has declined this access request. Contact your institution to appeal.'
                : 'An administrator must verify your credentials before confidential access is unlocked.'}
            </p>
          </div>

          <div className="space-y-4 px-6 py-6 text-left">
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--ls-line)] px-4 py-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Account</dt>
                <dd className="mt-1 truncate text-sm font-medium text-[var(--ls-ink)]">{user?.full_name}</dd>
                <dd className="truncate text-xs text-slate-500">{user?.email}</dd>
                {user?.branch && <dd className="mt-1 text-xs font-medium text-slate-500">Branch: {user.branch}</dd>}
              </div>
              <div className="rounded-xl border border-[var(--ls-line)] px-4 py-3">
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Requested role</dt>
                <dd className="mt-1 text-sm font-medium text-[var(--ls-ink)]">
                  {user ? ROLE_LABEL[user.requested_role ?? user.role] : '—'}
                </dd>
                <dd className="text-xs text-slate-500">{user?.institution_id ? `ID: ${user.institution_id}` : 'No ID provided'}</dd>
                <dd className="mt-1">
                  <span className={rejected ? 'badge-red' : 'badge-amber'}>
                    {rejected ? 'rejected' : 'pending_approval'}
                  </span>
                </dd>
              </div>
            </dl>

            {!rejected && (
              <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ls-primary)]" />
                You will gain access automatically once an administrator approves this account.
              </p>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              {!rejected && (
                <button type="button" className="btn-primary flex-1" onClick={() => void recheck()} disabled={checking}>
                  {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Check status
                </button>
              )}
              <button type="button" className="btn-secondary flex-1" onClick={() => void signOut()}>
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>

        <p className="mt-5 flex items-center justify-center gap-2 text-center text-xs text-slate-400">
          <GraduationCap className="h-3.5 w-3.5" />
          LearnSphere AI · role-based access control
        </p>
      </div>
    </div>
  )
}

/** Blocks every nested route until a token is present and /api/auth/me succeeded. */
export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-400">
        <Spinner className="h-6 w-6" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  // Privileged roles only reach their dashboard once approved and active.
  if (user.status !== 'active') return <VerificationPending status={user.status} />
  return <Outlet />
}

/** Sends the visitor to their own portal when they open a page their role cannot use. */
export function RequireRole({ role, roles, children }: { role?: Role; roles?: Role[]; children: ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  const allowed = roles ?? (role ? [role] : [])
  if (!allowed.includes(user.role)) return <Navigate to={HOME_BY_ROLE[user.role]} replace />
  return <>{children}</>
}

/** `/` lands on the portal that matches the signed-in role. */
export function RoleHome() {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={HOME_BY_ROLE[user.role]} replace />
}
