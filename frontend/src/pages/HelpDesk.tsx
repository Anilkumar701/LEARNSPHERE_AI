import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Ticket,
} from 'lucide-react'
import { authFetch } from '../api/client'
import {
  CATEGORIES,
  PRIORITIES,
  PRIORITY_BADGE,
  STATUSES,
  STATUS_BADGE,
  type SupportTicket,
  type TicketCategory,
  type TicketMessage,
  type TicketPriority,
  type TicketStatus,
} from '../components/HelpDeskWidget'
import { NOTIFICATIONS_UPDATED_EVENT } from '../components/NotificationBell'
import { EmptyState, Modal, PageHeader, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'

export default function HelpDeskPage() {
  const { user } = useAuth()
  const isStaff = user?.role === 'admin' || user?.role === 'teacher'
  const scope = user?.role === 'admin' ? 'all' : user?.role === 'teacher' ? 'assigned' : 'mine'

  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all')
  const [categoryFilter, setCategoryFilter] = useState<'all' | TicketCategory>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all')
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'teacher' | 'admin'>('all')

  // Detail & Reply Drawer/Modal
  const [selected, setSelected] = useState<SupportTicket | null>(null)
  const [messages, setMessages] = useState<TicketMessage[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [busy, setBusy] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets?scope=${scope}`)
      if (resp.ok) {
        const data = (await resp.json()) as { tickets?: SupportTicket[] }
        setTickets(Array.isArray(data.tickets) ? data.tickets : [])
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false)
    }
  }, [scope])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
      if (roleFilter !== 'all' && t.user_role !== roleFilter) return false
      if (!q) return true
      return (
        t.ticket_code.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.user_name.toLowerCase().includes(q) ||
        t.user_email.toLowerCase().includes(q)
      )
    })
  }, [tickets, search, statusFilter, categoryFilter, priorityFilter, roleFilter])

  const kpis = useMemo(
    () => ({
      open: tickets.filter((t) => t.status === 'Open').length,
      inProgress: tickets.filter((t) => t.status === 'In Progress').length,
      resolved: tickets.filter((t) => t.status === 'Resolved' || t.status === 'Closed').length,
      feedback: tickets.filter((t) => t.category === 'Feature Feedback').length,
    }),
    [tickets],
  )

  const openDetail = async (ticket: SupportTicket) => {
    setSelected(ticket)
    setDetailLoading(true)
    setReplyText('')
    setNotice(null)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets/${encodeURIComponent(ticket.id)}`)
      if (resp.ok) {
        const data = (await resp.json()) as { ticket: SupportTicket; messages: TicketMessage[] }
        setSelected(data.ticket)
        setMessages(data.messages || [])
      }
    } finally {
      setDetailLoading(false)
    }
  }

  const updateStatus = async (status: TicketStatus) => {
    if (!selected || busy) return
    setBusy(true)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets/${encodeURIComponent(selected.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (resp.ok) {
        const data = (await resp.json()) as { ticket: SupportTicket }
        setSelected(data.ticket)
        setTickets((prev) => prev.map((t) => (t.id === data.ticket.id ? data.ticket : t)))
        setNotice(`Status updated to ${status}. The user has been notified.`)
        window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
      }
    } finally {
      setBusy(false)
    }
  }

  const draftAiReply = async () => {
    if (!selected || drafting) return
    setDrafting(true)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets/${encodeURIComponent(selected.id)}/draft-reply`, {
        method: 'POST',
      })
      if (resp.ok) {
        const data = (await resp.json()) as { draft?: string }
        if (data.draft) setReplyText(data.draft)
      }
    } finally {
      setDrafting(false)
    }
  }

  const postReply = async () => {
    if (!selected || !replyText.trim() || busy) return
    setBusy(true)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets/${encodeURIComponent(selected.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: replyText.trim(), is_ai_reply: false }),
      })
      if (resp.ok) {
        const data = (await resp.json()) as { message: TicketMessage }
        setMessages((prev) => [...prev, data.message])
        setReplyText('')
        setNotice('Reply sent and notification delivered.')
        window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Help Desk & Feedback"
        subtitle={
          user?.role === 'admin'
            ? 'Review, resolve, and reply to platform tickets and user feedback across all roles.'
            : user?.role === 'teacher'
              ? 'Manage Course / PDF Material support queries and track your own tickets.'
              : 'Track your raised tickets, submit feedback, or chat with the Instant AI Help Agent using the bottom-right button.'
        }
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {/* KPI Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><Inbox className="h-5 w-5" /></span>
          <div><p className="text-xs font-medium text-slate-500">Open Tickets</p><p className="text-xl font-bold text-slate-900">{kpis.open}</p></div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[var(--ls-primary)]"><Clock className="h-5 w-5" /></span>
          <div><p className="text-xs font-medium text-slate-500">In Progress</p><p className="text-xl font-bold text-slate-900">{kpis.inProgress}</p></div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-5 w-5" /></span>
          <div><p className="text-xs font-medium text-slate-500">Resolved</p><p className="text-xl font-bold text-slate-900">{kpis.resolved}</p></div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700"><MessageSquare className="h-5 w-5" /></span>
          <div><p className="text-xs font-medium text-slate-500">User Feedback</p><p className="text-xl font-bold text-slate-900">{kpis.feedback}</p></div>
        </div>
      </div>

      {/* Filters */}
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search by TKT-…, subject, or user…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as 'all' | TicketCategory)}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <div className="flex gap-2">
          <select className="input" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value as 'all' | TicketPriority)} aria-label="Filter by priority">
            <option value="all">All priorities</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          {user?.role === 'admin' && (
            <select className="input" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | 'student' | 'teacher' | 'admin')} aria-label="Filter by role">
              <option value="all">All roles</option>
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="admin">Admin</option>
            </select>
          )}
        </div>
      </div>

      {/* Queue Table */}
      {loading ? (
        <div className="flex justify-center py-20 text-slate-400"><Spinner className="h-6 w-6" /></div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Ticket className="h-5 w-5" />}
          title="No support tickets found"
          description="Click the floating Help & Support button in the bottom-right corner to chat with the AI Agent or submit a ticket."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="table-head">Ticket</th>
                  <th className="table-head">User</th>
                  <th className="table-head">Category</th>
                  <th className="table-head">Priority</th>
                  <th className="table-head">Status</th>
                  <th className="table-head">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((t) => (
                  <tr key={t.id} onClick={() => void openDetail(t)} className="cursor-pointer hover:bg-slate-50">
                    <td className="table-cell">
                      <div className="font-mono text-xs font-bold text-[var(--ls-primary)]">{t.ticket_code}</div>
                      <div className="max-w-xs truncate font-medium text-slate-900">{t.subject}</div>
                    </td>
                    <td className="table-cell">
                      <div className="text-sm font-medium text-slate-800">{t.user_name}</div>
                      <div className="text-xs text-slate-500">{t.user_role} · {t.user_email}</div>
                    </td>
                    <td className="table-cell text-xs text-slate-600">{t.category}</td>
                    <td className="table-cell"><span className={PRIORITY_BADGE[t.priority]}>{t.priority}</span></td>
                    <td className="table-cell"><span className={STATUS_BADGE[t.status]}>{t.status}</span></td>
                    <td className="table-cell text-xs text-slate-500">{new Date(t.created_at).toLocaleDateString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ticket Detail & Reply Modal */}
      <Modal
        open={selected !== null}
        wide
        title={selected ? `${selected.ticket_code} — ${selected.subject}` : 'Ticket Details'}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="badge-slate">{selected.category}</span>
                <span className={PRIORITY_BADGE[selected.priority]}>{selected.priority}</span>
                <span className="text-slate-500">By <strong>{selected.user_name}</strong> ({selected.user_role})</span>
              </div>
              {isStaff ? (
                <select
                  className="input h-8 w-36 py-1 text-xs font-semibold"
                  value={selected.status}
                  disabled={busy}
                  onChange={(e) => void updateStatus(e.target.value as TicketStatus)}
                >
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : (
                <span className={STATUS_BADGE[selected.status]}>{selected.status}</span>
              )}
            </div>

            {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">{notice}</p>}

            {selected.attachment_url && (
              <p className="text-xs text-slate-600">
                Attachment: <a href={selected.attachment_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--ls-primary)] underline">{selected.attachment_url}</a>
              </p>
            )}

            <div className="max-h-64 space-y-2.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3">
              {detailLoading ? (
                <div className="flex justify-center py-8 text-slate-400"><Spinner className="h-5 w-5" /></div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`rounded-xl p-3 text-xs sm:text-sm ${m.sender_id === String(user?.id) ? 'ml-8 bg-indigo-50 text-slate-900' : 'mr-8 border border-slate-200 bg-white text-slate-800'}`}>
                    <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-700">{m.sender_name} ({m.sender_role})</span>
                      <span>{new Date(m.created_at).toLocaleString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{m.message}</p>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <textarea
                rows={3}
                className="input text-sm"
                placeholder={isStaff ? 'Write an official reply to the user…' : 'Add a follow-up message…'}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isStaff ? (
                  <button type="button" className="btn-secondary btn-sm" disabled={drafting} onClick={() => void draftAiReply()}>
                    {drafting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-[var(--ls-primary)]" />}
                    Draft AI Reply
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" className="btn-primary btn-sm" disabled={busy || !replyText.trim()} onClick={() => void postReply()}>
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Send Reply
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
