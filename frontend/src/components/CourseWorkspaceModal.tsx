import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  PlayCircle,
  Send,
  Sparkles,
  Zap,
} from 'lucide-react'
import { authFetch } from '../api/client'
import { Markdown } from './Markdown'
import { Modal } from './ui'
import { useAuth } from '../context/AuthContext'
import type { CuratedCourseTrack } from '../data/curatedCatalog'
import { XP_UPDATED_EVENT, awardXp, readGamificationState } from '../lib/gamification'

type WorkspaceTab = 'videos' | 'notes' | 'tutor'
type AnswerMode = 'quick' | 'five_mark' | 'ten_mark'

interface InlineTutorMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  mode_label?: string
  pages_sent?: number[]
  total_pages?: number
  cached?: boolean
  error?: boolean
}

const MODES: { id: AnswerMode; label: string; cap: string }[] = [
  { id: 'quick', label: 'Quick Doubt', cap: '220 tok' },
  { id: 'five_mark', label: '5-Mark Answer', cap: '450 tok' },
  { id: 'ten_mark', label: '10-Mark Exam', cap: '800 tok' },
]

export function CourseWorkspaceModal({
  track,
  onClose,
}: {
  track: CuratedCourseTrack | null
  onClose: () => void
}) {
  const { user } = useAuth()
  const navigate = useNavigate()

  const [tab, setTab] = useState<WorkspaceTab>('videos')
  const [activeVideoIdx, setActiveVideoIdx] = useState(0)
  const [watchedKeys, setWatchedKeys] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)

  // Embedded low-token Course AI Tutor
  const [mode, setMode] = useState<AnswerMode>('quick')
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState<InlineTutorMessage[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!track) return
    setTab('videos')
    setActiveVideoIdx(0)
    setNotice(null)
    setMessages([])
    setQuestion('')
  }, [track?.id])

  const syncWatched = () => {
    if (!user) return
    const state = readGamificationState(user.id)
    const set = new Set<string>()
    for (const log of state.logs) {
      if (log.dedup_key?.startsWith('video:')) set.add(log.dedup_key)
    }
    setWatchedKeys(set)
  }

  useEffect(() => {
    syncWatched()
    window.addEventListener(XP_UPDATED_EVENT, syncWatched)
    return () => window.removeEventListener(XP_UPDATED_EVENT, syncWatched)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, track?.id])

  if (!track) return null

  const activeVideo = track.videos[activeVideoIdx] ?? track.videos[0]
  const videoDedupKey = activeVideo ? `video:${track.id}:${activeVideo.id}` : ''
  const isActiveWatched = watchedKeys.has(videoDedupKey)

  const markVideoWatched = () => {
    if (!user || !activeVideo) return
    const res = awardXp({
      userId: user.id,
      actionType: 'topic_completed',
      xpOverride: 20,
      label: `Watched lecture: ${activeVideo.title} (${track.platform})`,
      dedupKey: videoDedupKey,
    })
    if (res.awarded) {
      setNotice(`+20 XP earned for watching "${activeVideo.title}"!`)
      syncWatched()
    } else {
      setNotice('This video lesson is already marked watched.')
    }
  }

  const askCourseTutor = async () => {
    const q = question.trim()
    if (!q || busy) return
    setQuestion('')
    const userMsg: InlineTutorMessage = { id: `u-${Date.now()}`, role: 'user', content: q }
    const botId = `a-${Date.now() + 1}`
    setMessages((prev) => [...prev, userMsg, { id: botId, role: 'assistant', content: '' }])
    setBusy(true)

    try {
      const resp = await authFetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          title: track.title,
          s3_key: track.s3_key,
          resource_id: track.s3_key,
          max_pages: 3,
          mode,
          history: messages.slice(-2).map((m) => ({ role: m.role, content: m.content })),
        }),
      })
      const data = (await resp.json().catch(() => ({}))) as {
        answer?: string
        mode_label?: string
        pages_sent?: number[]
        total_pages?: number
        cached?: boolean
        error?: string
      }
      if (!resp.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botId
              ? { ...m, content: data.error || `Request failed (HTTP ${resp.status}).`, error: true }
              : m,
          ),
        )
        return
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botId
            ? {
                ...m,
                content: data.answer || 'No answer returned.',
                mode_label: data.mode_label,
                pages_sent: data.pages_sent,
                total_pages: data.total_pages,
                cached: Boolean(data.cached),
              }
            : m,
        ),
      )
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === botId
            ? { ...m, content: err instanceof Error ? err.message : 'Could not reach AI Tutor.', error: true }
            : m,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const openQuizGenerator = () => {
    const params = new URLSearchParams()
    params.set('generate', '1')
    params.set('sourceKey', track.s3_key)
    params.set('title', track.title)
    onClose()
    navigate(`/student/quizzes?${params.toString()}`)
  }

  return (
    <Modal
      open={Boolean(track)}
      wide
      title={track.title}
      onClose={onClose}
      footer={
        <>
          <a
            href={track.external_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary btn-sm"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open on {track.platform}
          </a>
          <button type="button" className="btn-teal btn-sm" onClick={openQuizGenerator}>
            <Sparkles className="h-3.5 w-3.5" />
            Generate 5-Question Quiz
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Track meta strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="badge-blue">{track.platform}</span>
          <span className="badge-slate">{track.level}</span>
          <span className="badge-slate">{track.duration_hint}</span>
          {track.branches.map((b) => (
            <span key={b} className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
              {b}
            </span>
          ))}
        </div>

        {/* 3 Integrated Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('videos')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'videos' ? 'bg-white text-[var(--ls-primary)] shadow-sm' : 'text-slate-600 hover:text-[var(--ls-primary)]'
            }`}
          >
            <PlayCircle className="h-4 w-4 shrink-0" />
            <span className="truncate">YouTube Lectures ({track.videos.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'notes' ? 'bg-white text-[var(--ls-primary)] shadow-sm' : 'text-slate-600 hover:text-[var(--ls-primary)]'
            }`}
          >
            <FileText className="h-4 w-4 shrink-0" />
            <span className="truncate">Study Notes ({track.page_count}p)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('tutor')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'tutor' ? 'bg-white text-[var(--ls-primary)] shadow-sm' : 'text-slate-600 hover:text-[var(--ls-primary)]'
            }`}
          >
            <Bot className="h-4 w-4 shrink-0" />
            <span className="truncate">AI Tutor &amp; Quiz</span>
          </button>
        </div>

        {notice && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {notice}
          </p>
        )}

        {/* Tab 1: YouTube Video Lectures */}
        {tab === 'videos' && activeVideo && (
          <div className="space-y-4">
            <div className="aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
              <iframe
                key={activeVideo.id}
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.id}?rel=0`}
                title={activeVideo.title}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900">{activeVideo.title}</p>
                <p className="text-xs text-slate-500">
                  {activeVideo.channel} · {activeVideo.duration}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeVideo.timestamps.map((ts) => (
                    <span
                      key={ts}
                      className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] text-slate-600 ring-1 ring-slate-200"
                    >
                      <Clock className="h-3 w-3 text-slate-400" />
                      {ts}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className={isActiveWatched ? 'btn-secondary btn-sm shrink-0' : 'btn-primary btn-sm shrink-0'}
                disabled={isActiveWatched}
                onClick={markVideoWatched}
              >
                {isActiveWatched ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    Watched
                  </>
                ) : (
                  <>
                    <Zap className="h-3.5 w-3.5" />
                    Mark Lesson Watched (+20 XP)
                  </>
                )}
              </button>
            </div>

            {track.videos.length > 1 && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {track.videos.map((v, idx) => {
                  const selected = idx === activeVideoIdx
                  const watched = watchedKeys.has(`video:${track.id}:${v.id}`)
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setActiveVideoIdx(idx)}
                      className={`flex flex-col rounded-xl border p-3 text-left transition ${
                        selected
                          ? 'border-[var(--ls-primary)] bg-indigo-50/70 ring-1 ring-[var(--ls-primary)]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">Lecture {idx + 1}</span>
                        {watched ? (
                          <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-600">
                            <CheckCircle2 className="h-3 w-3" /> Done
                          </span>
                        ) : (
                          <span>{v.duration}</span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs font-semibold text-slate-900">{v.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">{v.channel}</p>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Study Materials & Notes */}
        {tab === 'notes' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-bold text-slate-900">{track.filename}</p>
                <p className="text-[11px] text-slate-500">
                  {track.page_count} structured pages · Pre-indexed in pdf_chunks · Faculty Verified
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={track.pdf_url}
                  download={track.filename}
                  className="btn-primary btn-sm"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </a>
                <a
                  href={track.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary btn-sm"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open External Platform
                </a>
              </div>
            </div>

            <iframe
              src={track.pdf_url}
              title={track.title}
              className="h-[58vh] w-full rounded-xl border border-slate-200 bg-white"
            />
          </div>
        )}

        {/* Tab 3: Low-Token Course AI Tutor & Quiz */}
        {tab === 'tutor' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      mode === m.id
                        ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {m.label} <span className={mode === m.id ? 'text-white/80' : 'text-slate-400'}>({m.cap})</span>
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-medium text-slate-500">Top 3 chunks · Response cached</span>
            </div>

            <div className="h-[38vh] space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                  <Bot className="h-7 w-7 text-[var(--ls-primary)]" />
                  <p className="text-sm font-semibold text-slate-800">Ask from {track.title} notes</p>
                  <p className="max-w-md text-xs text-slate-500">
                    Answers stay grounded to the {track.page_count}-page indexed notes with [Page X] citations and strict low-token limits.
                  </p>
                  <button type="button" className="btn-teal btn-sm mt-1" onClick={openQuizGenerator}>
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate 5-Question Quiz
                  </button>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm ${
                        m.role === 'user'
                          ? 'bg-[var(--ls-primary)] text-white'
                          : m.error
                            ? 'border border-red-200 bg-red-50 text-red-700'
                            : 'bg-white text-slate-800 ring-1 ring-slate-200'
                      }`}
                    >
                      {m.role === 'assistant' && m.mode_label && (
                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--ls-primary)]">
                            {m.mode_label}
                          </span>
                          {m.cached && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Cached · 0 AI tokens
                            </span>
                          )}
                        </div>
                      )}
                      {m.role === 'user' ? (
                        <p>{m.content}</p>
                      ) : m.content ? (
                        <div className="space-y-1">
                          {m.error && <AlertCircle className="inline h-3.5 w-3.5 mr-1" />}
                          <Markdown source={m.content} />
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Querying indexed chunks…
                        </span>
                      )}
                      {m.pages_sent && m.pages_sent.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-1.5 text-[10px] text-slate-500">
                          <span>Pages:</span>
                          {m.pages_sent.map((p) => (
                            <span key={p} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700">
                              P{p}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-end gap-2">
              <input
                type="text"
                className="input"
                placeholder={`Ask a ${mode === 'quick' ? 'quick doubt' : mode === 'five_mark' ? '5-mark question' : '10-mark exam question'}…`}
                value={question}
                disabled={busy}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void askCourseTutor()
                  }
                }}
              />
              <button
                type="button"
                className="btn-primary shrink-0"
                disabled={busy || !question.trim()}
                onClick={() => void askCourseTutor()}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Ask
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
