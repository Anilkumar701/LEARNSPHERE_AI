import { useCallback, useEffect, useState } from 'react'
import {
  Bot,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react'
import { authFetch } from '../api/client'
import { Markdown } from './Markdown'
import { NOTIFICATIONS_UPDATED_EVENT } from './NotificationBell'
import { useAuth } from '../context/AuthContext'

export type TicketCategory =
  | 'Technical Issue'
  | 'Account & Role Verification'
  | 'Course / PDF Material'
  | 'AI Tutor / Quiz'
  | 'Feature Feedback'
  | 'Other'

export type TicketPriority = 'Low' | 'Medium' | 'High'
export type TicketStatus = 'Open' | 'In Progress' | 'Resolved' | 'Closed'

export interface SupportTicket {
  id: string
  ticket_code: string
  user_id: string
  user_name: string
  user_email: string
  user_role: 'student' | 'teacher' | 'admin'
  category: TicketCategory
  subject: string
  description: string
  attachment_url?: string | null
  priority: TicketPriority
  status: TicketStatus
  assigned_role: 'admin' | 'teacher'
  created_at: string
  updated_at: string
}

export interface TicketMessage {
  id: string
  ticket_id: string
  sender_id: string
  sender_name: string
  sender_role: string
  message: string
  is_ai_reply: boolean
  created_at: string
}

export const CATEGORIES: TicketCategory[] = [
  'Technical Issue',
  'Account & Role Verification',
  'Course / PDF Material',
  'AI Tutor / Quiz',
  'Feature Feedback',
  'Other',
]

export const PRIORITIES: TicketPriority[] = ['Low', 'Medium', 'High']
export const STATUSES: TicketStatus[] = ['Open', 'In Progress', 'Resolved', 'Closed']

export const STATUS_BADGE: Record<TicketStatus, string> = {
  Open: 'badge-amber',
  'In Progress': 'badge-blue',
  Resolved: 'badge-green',
  Closed: 'badge-slate',
}

export const PRIORITY_BADGE: Record<TicketPriority, string> = {
  Low: 'badge-slate',
  Medium: 'badge-amber',
  High: 'badge-red',
}

const SUGGESTED_QUESTIONS = [
  'How do I get my Teacher account approved?',
  'How do I generate a 10-mark answer?',
  'How to install the app on my phone?',
  'Why is my PDF upload pending?',
]

type Tab = 'ai' | 'new' | 'tickets'

function StatusSteps({ status }: { status: TicketStatus }) {
  const idx = STATUSES.indexOf(status)
  return (
    <div className="flex items-center gap-1">
      {STATUSES.map((step, i) => (
        <div key={step} className="flex flex-1 items-center gap-1">
          <div
            className={`h-1.5 flex-1 rounded-full ${
              i <= idx ? (status === 'Resolved' ? 'bg-emerald-500' : 'bg-[var(--ls-primary)]') : 'bg-slate-200'
            }`}
            title={step}
          />
        </div>
      ))}
    </div>
  )
}

export function HelpDeskWidget() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('ai')

  // Tab 1: Instant AI Agent
  const [aiInput, setAiInput] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiHistory, setAiHistory] = useState<
    Array<{ id: string; role: 'user' | 'assistant'; text: string; cached?: boolean }>
  >([])

  // Tab 2: Raise Ticket
  const [category, setCategory] = useState<TicketCategory>('Technical Issue')
  const [priority, setPriority] = useState<TicketPriority>('Medium')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [attachmentUrl, setAttachmentUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitMsg, setSubmitMsg] = useState<string | null>(null)
  const [submitErr, setSubmitErr] = useState<string | null>(null)

  // Tab 3: My Tickets
  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [ticketQuery, setTicketQuery] = useState('')
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null)
  const [thread, setThread] = useState<TicketMessage[]>([])
  const [replyText, setReplyText] = useState('')
  const [replyBusy, setReplyBusy] = useState(false)

  const loadTickets = useCallback(async () => {
    if (!user) return
    setTicketsLoading(true)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets?scope=mine&q=${encodeURIComponent(ticketQuery)}`)
      if (resp.ok) {
        const data = (await resp.json()) as { tickets?: SupportTicket[] }
        setTickets(Array.isArray(data.tickets) ? data.tickets : [])
      }
    } catch {
      /* ignore */
    } finally {
      setTicketsLoading(false)
    }
  }, [user, ticketQuery])

  useEffect(() => {
    if (open && tab === 'tickets') {
      void loadTickets()
    }
  }, [open, tab, loadTickets])

  const openTicketThread = async (ticket: SupportTicket) => {
    setSelectedTicket(ticket)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets/${encodeURIComponent(ticket.id)}`)
      if (resp.ok) {
        const data = (await resp.json()) as { ticket: SupportTicket; messages: TicketMessage[] }
        setSelectedTicket(data.ticket)
        setThread(data.messages || [])
      }
    } catch {
      /* ignore */
    }
  }

  const sendFollowUp = async () => {
    if (!selectedTicket || !replyText.trim() || replyBusy) return
    setReplyBusy(true)
    try {
      const resp = await authFetch(`/api/helpdesk/tickets/${encodeURIComponent(selectedTicket.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: replyText.trim() }),
      })
      if (resp.ok) {
        const data = (await resp.json()) as { message: TicketMessage }
        setThread((prev) => [...prev, data.message])
        setReplyText('')
        window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
      }
    } finally {
      setReplyBusy(false)
    }
  }

  const askAi = async (override?: string) => {
    const q = (override ?? aiInput).trim()
    if (!q || aiBusy) return
    if (!override) setAiInput('')
    setAiHistory((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: q }])
    setAiBusy(true)
    try {
      const resp = await authFetch('/api/helpdesk/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      })
      const data = (await resp.json().catch(() => ({}))) as { answer?: string; cached?: boolean }
      setAiHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer || 'Please raise a support ticket so our team can help you directly.',
          cached: Boolean(data.cached),
        },
      ])
    } catch {
      setAiHistory((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: 'Could not reach the Help Desk AI right now. Please raise a ticket below.' },
      ])
    } finally {
      setAiBusy(false)
    }
  }

  const escalateToTicket = () => {
    const lastUser = [...aiHistory].reverse().find((m) => m.role === 'user')
    if (lastUser) {
      setSubject(lastUser.text.slice(0, 100))
      setDescription(lastUser.text)
    }
    setSubmitMsg(null)
    setSubmitErr(null)
    setTab('new')
  }

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitErr(null)
    setSubmitMsg(null)
    if (!subject.trim() || !description.trim()) {
      setSubmitErr('Subject and description are required.')
      return
    }
    setSubmitting(true)
    try {
      const resp = await authFetch('/api/helpdesk/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          priority,
          subject: subject.trim(),
          description: description.trim(),
          attachment_url: attachmentUrl.trim() || null,
        }),
      })
      const data = (await resp.json().catch(() => ({}))) as { ticket?: SupportTicket; detail?: string; error?: string }
      if (!resp.ok || !data.ticket) {
        setSubmitErr(data.detail || data.error || 'Could not submit ticket.')
        return
      }
      setSubmitMsg(`Ticket ${data.ticket.ticket_code} created! Admins${category === 'Course / PDF Material' ? ' and Teachers' : ''} have been notified.`)
      setSubject('')
      setDescription('')
      setAttachmentUrl('')
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
      void loadTickets()
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : 'Network error.')
    } finally {
      setSubmitting(false)
    }
  }

  if (!user) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[var(--ls-primary)] px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:scale-[1.02] hover:bg-[#1a2560] lg:bottom-6 lg:right-6"
        aria-label="Help & Support"
      >
        <HelpCircle className="h-4 w-4" />
        <span className="hidden sm:inline">Help &amp; Support</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-end bg-slate-900/40 backdrop-blur-[1px] sm:items-center sm:p-4" onMouseDown={() => setOpen(false)}>
          <div
            className="flex h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:h-[640px] sm:max-w-lg sm:rounded-2xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-[var(--ls-primary)] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                  <Bot className="h-4 w-4 text-cyan-300" />
                </span>
                <div>
                  <p className="text-sm font-bold">Help Desk &amp; Feedback</p>
                  <p className="text-[11px] text-white/75">Instant AI Agent · Tickets · Live Status</p>
                </div>
              </div>
              <button type="button" className="rounded-lg p-1.5 text-white/80 hover:bg-white/15" onClick={() => setOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 p-1">
              {[
                { id: 'ai' as Tab, label: 'AI Agent', icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'new' as Tab, label: 'Raise Ticket', icon: <MessageSquarePlus className="h-3.5 w-3.5" /> },
                { id: 'tickets' as Tab, label: 'My Tickets', icon: <Ticket className="h-3.5 w-3.5" /> },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id)
                    setSelectedTicket(null)
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    tab === t.id ? 'bg-white text-[var(--ls-primary)] shadow-sm' : 'text-slate-600 hover:text-[var(--ls-primary)]'
                  }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div className="flex flex-1 flex-col overflow-hidden p-4">
              {tab === 'ai' && (
                <div className="flex h-full flex-col gap-3">
                  <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                    {aiHistory.length === 0 ? (
                      <div className="space-y-3 pt-2">
                        <p className="text-xs text-slate-500">Ask an instant question about LearnSphere AI (0 tokens for common FAQs):</p>
                        <div className="grid gap-1.5">
                          {SUGGESTED_QUESTIONS.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => void askAi(q)}
                              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-[var(--ls-primary)] hover:bg-indigo-50/50"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      aiHistory.map((m) => (
                        <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs ${
                              m.role === 'user'
                                ? 'bg-[var(--ls-primary)] text-white'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {m.role === 'assistant' && m.cached && (
                              <span className="mb-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                Instant · 0 AI tokens
                              </span>
                            )}
                            {m.role === 'user' ? <p>{m.text}</p> : <Markdown source={m.text} />}
                          </div>
                        </div>
                      ))
                    )}
                    {aiBusy && (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking LearnSphere guide…
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={escalateToTicket}
                    className="rounded-lg border border-dashed border-indigo-300 bg-indigo-50/60 px-3 py-2 text-xs font-semibold text-[var(--ls-primary)] hover:bg-indigo-100/70"
                  >
                    Still need human help? Raise a Support Ticket
                  </button>

                  <div className="flex gap-2">
                    <input
                      className="input text-xs"
                      placeholder="Ask a platform question…"
                      value={aiInput}
                      disabled={aiBusy}
                      onChange={(e) => setAiInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void askAi()
                        }
                      }}
                    />
                    <button type="button" className="btn-primary btn-sm px-3" disabled={aiBusy || !aiInput.trim()} onClick={() => void askAi()}>
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {tab === 'new' && (
                <form onSubmit={submitTicket} className="space-y-3 overflow-y-auto pr-1">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="label text-xs" htmlFor="hd-cat">Category</label>
                      <select id="hd-cat" className="input text-xs" value={category} onChange={(e) => setCategory(e.target.value as TicketCategory)}>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label text-xs" htmlFor="hd-pri">Priority</label>
                      <select id="hd-pri" className="input text-xs" value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)}>
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="label text-xs" htmlFor="hd-subj">Subject</label>
                    <input id="hd-subj" className="input text-xs" placeholder="Brief summary of your issue or feedback" value={subject} onChange={(e) => setSubject(e.target.value)} />
                  </div>
                  <div>
                    <label className="label text-xs" htmlFor="hd-desc">Detailed Description</label>
                    <textarea id="hd-desc" rows={4} className="input text-xs" placeholder="Describe steps, page URL, or suggestion…" value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                  <div>
                    <label className="label text-xs" htmlFor="hd-att">Screenshot / PDF link <span className="font-normal text-slate-400">(optional)</span></label>
                    <input id="hd-att" className="input text-xs" placeholder="https://…" value={attachmentUrl} onChange={(e) => setAttachmentUrl(e.target.value)} />
                  </div>
                  {submitErr && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{submitErr}</p>}
                  {submitMsg && (
                    <p className="flex items-start gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      {submitMsg}
                    </p>
                  )}
                  <button type="submit" className="btn-primary w-full" disabled={submitting}>
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquarePlus className="h-4 w-4" />}
                    Submit Ticket
                  </button>
                </form>
              )}

              {tab === 'tickets' && (
                <div className="flex h-full flex-col gap-3 overflow-hidden">
                  {selectedTicket ? (
                    <>
                      <button type="button" onClick={() => setSelectedTicket(null)} className="w-fit text-xs font-semibold text-[var(--ls-primary)] hover:underline">
                        ← Back to My Tickets
                      </button>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--ls-primary)]">{selectedTicket.ticket_code}</span>
                          <span className={STATUS_BADGE[selectedTicket.status]}>{selectedTicket.status}</span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{selectedTicket.subject}</p>
                        <div className="mt-2"><StatusSteps status={selectedTicket.status} /></div>
                      </div>
                      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                        {thread.map((msg) => (
                          <div key={msg.id} className={`rounded-xl p-2.5 text-xs ${msg.sender_id === String(user.id) ? 'ml-6 bg-indigo-50 text-slate-900' : 'mr-6 border border-slate-200 bg-white text-slate-800'}`}>
                            <p className="mb-0.5 font-semibold text-slate-600">{msg.sender_name} ({msg.sender_role})</p>
                            <p className="whitespace-pre-wrap">{msg.message}</p>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input className="input text-xs" placeholder="Write a follow-up…" value={replyText} onChange={(e) => setReplyText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void sendFollowUp() } }} />
                        <button type="button" className="btn-primary btn-sm px-3" disabled={replyBusy || !replyText.trim()} onClick={() => void sendFollowUp()}>
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input className="input pl-8 text-xs" placeholder="Search by Ticket Code (TKT-…) or subject" value={ticketQuery} onChange={(e) => setTicketQuery(e.target.value)} />
                      </div>
                      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                        {ticketsLoading ? (
                          <div className="flex justify-center py-10 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
                        ) : tickets.length === 0 ? (
                          <p className="py-10 text-center text-xs text-slate-500">No tickets yet. Use the <strong>Raise Ticket</strong> tab to submit a query or feedback.</p>
                        ) : (
                          tickets.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => void openTicketThread(t)}
                              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-[var(--ls-primary)]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] font-bold text-[var(--ls-primary)]">{t.ticket_code}</span>
                                <span className={STATUS_BADGE[t.status]}>{t.status}</span>
                              </div>
                              <p className="mt-1 truncate text-xs font-semibold text-slate-900">{t.subject}</p>
                              <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500">
                                <span>{t.category}</span>
                                <span className="inline-flex items-center gap-0.5"><Clock className="h-3 w-3" /> {new Date(t.created_at).toLocaleDateString()}</span>
                              </div>
                              <div className="mt-2"><StatusSteps status={t.status} /></div>
                            </button>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
