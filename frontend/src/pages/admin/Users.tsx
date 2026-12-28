import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Search, UserPlus, Users as UsersIcon } from 'lucide-react'
import { adminApi } from '../../api/services'
import { EmptyState, ErrorBanner, Modal, OllamaBanner, PageHeader, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { errorMessage, formatDate, isOllamaOffline } from '../../lib/hooks'
import type { Role, User } from '../../types'

const ROLE_OPTIONS: Role[] = ['student', 'teacher', 'admin']
const ROLE_LABEL: Record<Role, string> = { student: 'Student', teacher: 'Teacher', admin: 'Admin' }
const ROLE_BADGE: Record<Role, string> = { student: 'badge-slate', teacher: 'badge-blue', admin: 'badge-amber' }

type RoleFilter = 'all' | Role

function CreateUserModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('student')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await adminApi.createUser({ email: email.trim(), full_name: fullName.trim(), password, role })
      await onCreated()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title="New user" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="create-email">
            Email
          </label>
          <input
            id="create-email"
            type="email"
            required
            autoComplete="off"
            className="input"
            placeholder="person@school.edu"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>

        <div>
          <label className="label" htmlFor="create-name">
            Full name
          </label>
          <input
            id="create-name"
            required
            minLength={2}
            className="input"
            placeholder="Jane Doe"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="create-password">
              Password
            </label>
            <input
              id="create-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="input"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="create-role">
              Role
            </label>
            <select id="create-role" className="input" value={role} onChange={(event) => setRole(event.target.value as Role)}>
              {ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABEL[option]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />}
            Create user
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ManageUserModal({
  user,
  isSelf,
  onClose,
  onRefresh,
}: {
  user: User
  isSelf: boolean
  onClose: () => void
  onRefresh: () => Promise<void>
}) {
  const [fullName, setFullName] = useState(user.full_name)
  const [role, setRole] = useState<Role>(user.role)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const run = async (label: string, action: () => Promise<unknown>, success: string): Promise<boolean> => {
    setBusy(label)
    setError(null)
    setNotice(null)
    try {
      await action()
      await onRefresh()
      setNotice(success)
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    } finally {
      setBusy(null)
    }
  }

  const nameChanged = fullName.trim().length > 0 && fullName.trim() !== user.full_name

  return (
    <Modal open title={`Manage ${user.full_name}`} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={ROLE_BADGE[user.role]}>{ROLE_LABEL[user.role]}</span>
          <span className={user.is_active ? 'badge-green' : 'badge-red'}>{user.is_active ? 'Active' : 'Deactivated'}</span>
          {isSelf && <span className="badge-blue">You</span>}
        </div>

        <div>
          <label className="label" htmlFor="manage-name">
            Full name
          </label>
          <div className="flex gap-2">
            <input id="manage-name" className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} />
            <button
              type="button"
              className="btn-secondary shrink-0"
              disabled={!nameChanged || busy !== null}
              onClick={() => void run('name', () => adminApi.patchUser(user.id, { full_name: fullName.trim() }), 'Name updated.')}
            >
              {busy === 'name' && <Spinner className="h-4 w-4" />}
              Save
            </button>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="manage-role">
            Role
          </label>
          <div className="flex gap-2">
            <select
              id="manage-role"
              className="input"
              value={role}
              disabled={isSelf}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {ROLE_LABEL[option]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn-secondary shrink-0"
              disabled={isSelf || role === user.role || busy !== null}
              title={isSelf ? 'You cannot change your own role.' : undefined}
              onClick={() => void run('role', () => adminApi.patchUser(user.id, { role }), 'Role updated.')}
            >
              {busy === 'role' && <Spinner className="h-4 w-4" />}
              Update
            </button>
          </div>
          {isSelf && <p className="mt-1.5 text-xs text-slate-500">You cannot change your own role.</p>}
        </div>

        <div>
          <label className="label">Status</label>
          <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
            <span className="text-sm text-slate-600">{user.is_active ? 'Account is active' : 'Account is deactivated'}</span>
            <button
              type="button"
              className={user.is_active ? 'btn-danger btn-sm' : 'btn-secondary btn-sm'}
              disabled={isSelf || busy !== null}
              title={isSelf ? 'You cannot deactivate your own account.' : undefined}
              onClick={() =>
                void run(
                  'status',
                  () => adminApi.patchUser(user.id, { is_active: !user.is_active }),
                  user.is_active ? 'Account deactivated.' : 'Account activated.',
                )
              }
            >
              {busy === 'status' && <Spinner className="h-3.5 w-3.5" />}
              {user.is_active ? 'Deactivate' : 'Activate'}
            </button>
          </div>
          {isSelf && <p className="mt-1.5 text-xs text-slate-500">You cannot deactivate your own account.</p>}
        </div>

        <div>
          <label className="label" htmlFor="manage-password">
            Reset password
          </label>
          <div className="flex gap-2">
            <input
              id="manage-password"
              type="password"
              minLength={8}
              autoComplete="new-password"
              className="input"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="btn-secondary shrink-0"
              disabled={password.length < 8 || busy !== null}
              onClick={() =>
                void run('password', () => adminApi.patchUser(user.id, { password }), 'Password reset.').then((ok) => {
                  if (ok) setPassword('')
                })
              }
            >
              {busy === 'password' && <Spinner className="h-4 w-4" />}
              Reset
            </button>
          </div>
          {password.length > 0 && password.length < 8 && (
            <p className="mt-1.5 text-xs text-red-600">Password must be at least 8 characters.</p>
          )}
        </div>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>}
      </div>
    </Modal>
  )
}

export default function AdminUsers() {
  const { user: authUser } = useAuth()
  const [users, setUsers] = useState<User[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [createOpen, setCreateOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | string | null>(null)
  const [quickBusyId, setQuickBusyId] = useState<number | string | null>(null)

  const quickUpdate = async (userId: number, patch: Partial<{ role: Role; is_active: boolean }>) => {
    setQuickBusyId(userId)
    try {
      await adminApi.patchUser(userId, patch)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setQuickBusyId(null)
    }
  }

  const quickDelete = async (row: User) => {
    if (!window.confirm(`Delete account "${row.full_name}" (${row.email})?`)) return
    setQuickBusyId(row.id)
    try {
      await adminApi.deleteUser(row.id)
      await load()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setQuickBusyId(null)
    }
  }

  const load = useCallback(async () => {
    try {
      const data = await adminApi.listUsers()
      setUsers(data)
      setError(null)
      setOffline(false)
    } catch (err) {
      setError(errorMessage(err))
      setOffline(isOllamaOffline(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const list = users ?? []
    const query = search.trim().toLowerCase()
    return list.filter((row) => {
      const matchesRole = roleFilter === 'all' || row.role === roleFilter
      const matchesQuery =
        !query || row.full_name.toLowerCase().includes(query) || row.email.toLowerCase().includes(query)
      return matchesRole && matchesQuery
    })
  }, [users, search, roleFilter])

  const editingUser = editingId === null ? null : users?.find((row) => row.id === editingId) ?? null

  return (
    <div>
      <PageHeader
        title="Users & Roles"
        subtitle="Create accounts, adjust roles, and manage access."
        actions={
          <button type="button" className="btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" />
            New user
          </button>
        }
      />

      {error && (offline ? <OllamaBanner /> : <ErrorBanner message={error} onRetry={() => void load()} />)}

      {loading && users === null ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : users === null ? (
        <EmptyState
          title="Could not load users"
          description="Retry to fetch the account list."
          action={
            <button type="button" className="btn-secondary btn-sm" onClick={() => void load()}>
              Retry
            </button>
          }
        />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<UsersIcon className="h-5 w-5" />}
          title="No users yet"
          description="Create the first account to get started."
          action={
            <button type="button" className="btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
              <UserPlus className="h-4 w-4" />
              New user
            </button>
          }
        />
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                placeholder="Search by name or email"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm text-slate-500" htmlFor="role-filter">
                Role
              </label>
              <div className="w-40">
                <select
                  id="role-filter"
                  className="input"
                  value={roleFilter}
                  onChange={(event) => setRoleFilter(event.target.value as RoleFilter)}
                >
                  <option value="all">All</option>
                  {ROLE_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {ROLE_LABEL[option]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No users match your filters"
              description="Try a different search term or role."
              action={
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => {
                    setSearch('')
                    setRoleFilter('all')
                  }}
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <>
              {/* Mobile responsive cards (< 768px) */}
              <div className="space-y-3 md:hidden">
                {filtered.map((row) => {
                  const isSelf = authUser?.id === row.id
                  const busy = quickBusyId === row.id
                  return (
                    <div key={row.id} className="card space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-slate-900">{row.full_name}</p>
                            {isSelf && <span className="badge-slate">You</span>}
                          </div>
                          <p className="truncate text-xs text-slate-500">{row.email}</p>
                        </div>
                        <span className={row.is_active ? 'badge-green shrink-0' : 'badge-red shrink-0'}>
                          {row.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Role</label>
                          <select
                            className="input h-9 py-1 text-xs"
                            value={row.role}
                            disabled={isSelf || busy}
                            onChange={(e) => void quickUpdate(row.id, { role: e.target.value as Role })}
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>{ROLE_LABEL[opt]}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Status</label>
                          <button
                            type="button"
                            disabled={isSelf || busy}
                            onClick={() => void quickUpdate(row.id, { is_active: !row.is_active })}
                            className={`${row.is_active ? 'btn-secondary' : 'btn-primary'} btn-sm h-9 w-full justify-center text-xs`}
                          >
                            {row.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <span className="text-[11px] text-slate-400">Joined {formatDate(row.created_at)}</span>
                        <div className="flex gap-2">
                          <button type="button" className="btn-secondary btn-sm" onClick={() => setEditingId(row.id)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              className="btn-danger btn-sm"
                              onClick={() => void quickDelete(row)}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Desktop table (>= 768px) */}
              <div className="card hidden overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="table-head">Name</th>
                        <th className="table-head">Email</th>
                        <th className="table-head">Role</th>
                        <th className="table-head">Status</th>
                        <th className="table-head">Created</th>
                        <th className="table-head text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/60">
                          <td className="table-cell">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900">{row.full_name}</span>
                              {authUser?.id === row.id && <span className="badge-slate">You</span>}
                            </div>
                          </td>
                          <td className="table-cell text-slate-500">{row.email}</td>
                          <td className="table-cell">
                            <span className={ROLE_BADGE[row.role]}>{ROLE_LABEL[row.role]}</span>
                          </td>
                          <td className="table-cell">
                            <span className={row.is_active ? 'badge-green' : 'badge-red'}>
                              {row.is_active ? 'Active' : 'Deactivated'}
                            </span>
                          </td>
                          <td className="table-cell text-slate-500">{formatDate(row.created_at)}</td>
                          <td className="table-cell text-right">
                            <button type="button" className="btn-secondary btn-sm" onClick={() => setEditingId(row.id)}>
                              <Pencil className="h-3.5 w-3.5" />
                              Manage
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {createOpen && <CreateUserModal onClose={() => setCreateOpen(false)} onCreated={load} />}
      {editingUser && (
        <ManageUserModal
          key={editingUser.id}
          user={editingUser}
          isSelf={authUser?.id === editingUser.id}
          onClose={() => setEditingId(null)}
          onRefresh={load}
        />
      )}
    </div>
  )
}
