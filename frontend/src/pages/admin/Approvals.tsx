import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock, RefreshCw, ShieldCheck, UserCheck, XCircle } from 'lucide-react'
import { adminApi } from '../../api/services'
import { EmptyState, ErrorBanner, Modal, PageHeader, Spinner } from '../../components/ui'
import { errorMessage, formatDate } from '../../lib/hooks'
import type { Role, User } from '../../types'

const ROLE_LABEL: Record<Role, string> = { student: 'Student', teacher: 'Teacher', admin: 'Administrator' }
const ROLE_BADGE: Record<Role, string> = { student: 'badge-slate', teacher: 'badge-blue', admin: 'badge-amber' }

type QueueFilter = 'all' | 'teacher' | 'admin'

export default function AdminApprovals() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<User | null>(null)
  const [roleFilter, setRoleFilter] = useState<QueueFilter>('all')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminApi.listApprovals()
      setUsers(data)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const counts = useMemo(() => {
    const list = users ?? []
    const teachers = list.filter((u) => (u.requested_role ?? u.role) === 'teacher').length
    const admins = list.filter((u) => (u.requested_role ?? u.role) === 'admin').length
    return { total: list.length, teachers, admins }
  }, [users])

  const filtered = useMemo(() => {
    const list = users ?? []
    if (roleFilter === 'all') return list
    return list.filter((u) => (u.requested_role ?? u.role) === roleFilter)
  }, [users, roleFilter])

  const approve = async (row: User) => {
    setBusyId(row.id)
    setError(null)
    setNotice(null)
    try {
      const result = await adminApi.approveUser(row.id)
      setNotice(`${result.user.full_name} was approved as ${ROLE_LABEL[result.user.role]} (status: active).`)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const reject = async (row: User) => {
    setBusyId(row.id)
    setError(null)
    setNotice(null)
    try {
      const result = await adminApi.rejectUser(row.id)
      setNotice(`${result.user.full_name} was rejected (status: rejected) and deactivated.`)
      setRejecting(null)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Role Verification Queue"
        subtitle="Inspect pending Teacher and Administrator requests and verify their Employee/Faculty ID before unlocking access."
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Clock className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">Pending Requests</p>
            <p className="text-xl font-bold text-slate-900">{counts.total}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <UserCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">Teacher Requests</p>
            <p className="text-xl font-bold text-slate-900">{counts.teachers}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">Admin Requests</p>
            <p className="text-xl font-bold text-slate-900">{counts.admins}</p>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && (
        <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {notice}
        </p>
      )}

      {users !== null && users.length > 0 && (
        <div className="mb-4 flex items-center gap-2">
          {(['all', 'teacher', 'admin'] as QueueFilter[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRoleFilter(item)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                roleFilter === item
                  ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {item === 'all' ? 'All pending' : ROLE_LABEL[item]}
            </button>
          ))}
        </div>
      )}

      {loading && users === null ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : users === null ? (
        <EmptyState
          title="Could not load the verification queue"
          description="Retry to fetch pending requests."
          action={
            <button type="button" className="btn-secondary btn-sm" onClick={() => void load()}>
              Retry
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="No pending verifications"
          description="New teacher and administrator requests will appear here with status pending_approval."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="table-head">Applicant</th>
                  <th className="table-head">Branch</th>
                  <th className="table-head">Requested Role</th>
                  <th className="table-head">Employee / Faculty ID</th>
                  <th className="table-head">Status</th>
                  <th className="table-head">Requested On</th>
                  <th className="table-head text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => {
                  const requested: Role = row.requested_role ?? row.role
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="table-cell">
                        <div className="font-medium text-slate-900">{row.full_name}</div>
                        <div className="text-xs text-slate-500">{row.email}</div>
                      </td>
                      <td className="table-cell text-slate-600">{row.branch ?? '—'}</td>
                      <td className="table-cell">
                        <span className={ROLE_BADGE[requested]}>{ROLE_LABEL[requested]}</span>
                      </td>
                      <td className="table-cell font-mono text-xs text-slate-600">{row.institution_id || '—'}</td>
                      <td className="table-cell">
                        <span className="badge-amber">pending_approval</span>
                      </td>
                      <td className="table-cell text-slate-500">{formatDate(row.created_at)}</td>
                      <td className="table-cell">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            disabled={busyId !== null}
                            onClick={() => void approve(row)}
                          >
                            {busyId === row.id ? <Spinner className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            Approve
                          </button>
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            disabled={busyId !== null}
                            onClick={() => setRejecting(row)}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={rejecting !== null} title="Reject access request" onClose={() => setRejecting(null)}>
        <p className="text-sm text-slate-600">
          Reject the request from <strong className="text-slate-900">{rejecting?.full_name}</strong> (
          {rejecting?.email})? Their profile status will be set to <strong>rejected</strong> and they will not be able to
          access any dashboard.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => setRejecting(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger"
            disabled={busyId !== null}
            onClick={() => rejecting && void reject(rejecting)}
          >
            {busyId !== null && <Spinner className="h-4 w-4" />}
            Reject request
          </button>
        </div>
      </Modal>
    </div>
  )
}
