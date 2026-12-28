import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, CheckCheck, RefreshCw } from 'lucide-react'
import { authFetch } from '../api/client'
import { useAuth } from '../context/AuthContext'

export interface NotificationItem {
  id: string
  recipient_id: string | null
  recipient_role: string
  sender_name: string
  sender_role: string
  title: string
  message: string
  link: string | null
  is_read: boolean
  created_at: string
}

export const NOTIFICATIONS_UPDATED_EVENT = 'learnsphere:notifications-updated'

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (diffSec < 60) return 'just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return new Date(iso).toLocaleDateString()
}

export function NotificationBell({
  open,
  onToggle,
  onClose,
}: {
  open: boolean
  onToggle: () => void
  onClose: () => void
}) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const resp = await authFetch('/api/notifications')
      if (!resp.ok) return
      const data = (await resp.json()) as {
        notifications?: NotificationItem[]
        unread_count?: number
      }
      const list = Array.isArray(data.notifications) ? data.notifications : []
      setItems(list)
      setUnread(typeof data.unread_count === 'number' ? data.unread_count : list.filter((n) => !n.is_read).length)
    } catch {
      /* keep previous list on transient network blip */
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 45_000)
    const onUpdated = () => void load()
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated)
    }
  }, [load])

  const markRead = async (item: NotificationItem) => {
    if (!item.is_read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)))
      setUnread((c) => Math.max(0, c - 1))
      await authFetch(`/api/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' }).catch(() => undefined)
    }
    if (item.link) {
      onClose()
      navigate(item.link)
    }
  }

  const markAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })))
    setUnread(0)
    await authFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => undefined)
  }

  return (
    <div className="relative">
      <button type="button" className="ls-iconbtn" onClick={onToggle} aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-[var(--ls-line)] bg-white shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-[var(--ls-line)] px-4 py-3">
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-[var(--ls-ink)]">Notifications</p>
              {unread > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600">{unread} unread</span>}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                onClick={() => void load()}
                title="Refresh notifications"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--ls-primary)] hover:bg-indigo-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all
                </button>
              )}
            </div>
          </div>

          <ul className="max-h-[65vh] overflow-y-auto pb-3">
            {items.length === 0 ? (
              <li className="px-4 py-8 text-center text-xs text-slate-500">
                You’re all caught up! Cross-role updates from Students, Teachers, and Admins appear here.
              </li>
            ) : (
              items.map((note) => (
                <li
                  key={note.id}
                  onClick={() => void markRead(note)}
                  className={`cursor-pointer border-b border-[var(--ls-line)] px-4 py-3 transition last:border-0 hover:bg-slate-50 ${
                    note.is_read ? '' : 'bg-indigo-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--ls-ink)]">
                      {!note.is_read && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[var(--ls-primary)]" />}
                      {note.title}
                    </p>
                    <span className="shrink-0 text-[10px] text-slate-400">{formatRelative(note.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{note.message}</p>
                  <p className="mt-1 text-[10px] font-medium text-slate-400">
                    From {note.sender_name} ({note.sender_role})
                  </p>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
