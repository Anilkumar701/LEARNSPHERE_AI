import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  Bot,
  CheckCircle2,
  FileText,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { authFetch } from '../../api/client'
import { Markdown } from '../../components/Markdown'
import { EmptyState, PageHeader, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { CURATED_CATALOG } from '../../data/curatedCatalog'
import { SEEDED_LIBRARY_RESOURCES } from '../../data/seededLibrary'
import { resolveLibraryFileUrl } from '../../lib/libraryResources'
import type { LibraryResourceRecord } from '../../types'

type AnswerMode = 'quick' | 'five_mark' | 'ten_mark'

interface TutorCitation {
  page: number
  score: number
  excerpt: string
}

interface TutorMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  mode_label?: string
  citations?: TutorCitation[]
  pages_sent?: number[]
  total_pages?: number
  model?: string
  cached?: boolean
  tokens_used?: number
  rateLimited?: boolean
  error?: boolean
  created_at: string
}

interface TutorHealth {
  status: string
  provider: string
  configured: boolean
  missing_vars: string[]
  base_url_configured: boolean
  model: string | null
  s3_configured: boolean
}

const HISTORY_KEY = 'learnsphere_freemodel_tutor_history_v1'
const LIBRARY_STORAGE_KEY = 'learnsphere_library_resources_v1'
const COURSE_MATS_KEY = 'learnsphere_course_materials_v1'
const MAX_INLINE_PDF_BYTES = 4.2 * 1024 * 1024

const ANSWER_MODES: { id: AnswerMode; label: string; hint: string }[] = [
  { id: 'quick', label: 'Quick Doubt', hint: 'Concise answer' },
  { id: 'five_mark', label: '5-Mark Answer', hint: 'Structured points' },
  { id: 'ten_mark', label: '10-Mark Exam', hint: 'Full exam answer' },
]

interface SelectablePdf {
  id: string
  title: string
  subtitle: string
  s3_key?: string
  source: 'library' | 'course' | 'upload'
  raw?: LibraryResourceRecord
  file?: File
}

function readStoredPdfs(): SelectablePdf[] {
  const out: SelectablePdf[] = []
  const seenKeys = new Set<string>()
  try {
    const libRaw = window.localStorage.getItem(LIBRARY_STORAGE_KEY)
    const lib = libRaw ? (JSON.parse(libRaw) as LibraryResourceRecord[]) : []
    if (Array.isArray(lib)) {
      for (const item of lib) {
        if (item.filename?.toLowerCase().endsWith('.pdf')) {
          seenKeys.add(item.s3_key)
          out.push({
            id: `lib:${item.id}`,
            title: item.title,
            subtitle: `${item.branch} · Sem ${item.semester} · ${item.category}`,
            s3_key: item.s3_key,
            source: 'library',
            raw: item,
          })
        }
      }
    }
  } catch {
    /* ignore */
  }
  for (const item of SEEDED_LIBRARY_RESOURCES) {
    if (seenKeys.has(item.s3_key)) continue
    seenKeys.add(item.s3_key)
    out.push({
      id: `seed:${item.id}`,
      title: item.title,
      subtitle: `${item.branch} · Sem ${item.semester} · Faculty Verified`,
      s3_key: item.s3_key,
      source: 'library',
      raw: item,
    })
  }
  for (const track of CURATED_CATALOG) {
    if (seenKeys.has(track.s3_key)) continue
    seenKeys.add(track.s3_key)
    out.push({
      id: `seed:${track.id}`,
      title: track.title,
      subtitle: `${track.platform} · ${track.primary_branch} · ${track.page_count}p Notes`,
      s3_key: track.s3_key,
      source: 'course',
    })
  }
  try {
    const matRaw = window.localStorage.getItem(COURSE_MATS_KEY)
    const mats = matRaw ? (JSON.parse(matRaw) as Array<Record<string, unknown>>) : []
    if (Array.isArray(mats)) {
      for (const item of mats) {
        const fname = String(item.filename ?? '')
        if (fname.toLowerCase().endsWith('.pdf')) {
          out.push({
            id: `mat:${String(item.id)}`,
            title: String(item.title ?? fname),
            subtitle: `${String(item.branch ?? 'Course')} · Sem ${String(item.semester ?? 1)} · Course Material`,
            s3_key: String(item.s3_key ?? ''),
            source: 'course',
          })
        }
      }
    }
  } catch {
    /* ignore */
  }
  return out
}

function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(new Error('Could not read the selected PDF file.'))
    reader.readAsDataURL(file)
  })
}

async function readBlobFromIndexedDb(dbName: string, key: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(dbName, 1)
      req.onsuccess = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('files')) {
          db.close()
          resolve(null)
          return
        }
        const tx = db.transaction('files', 'readonly')
        const getReq = tx.objectStore('files').get(key)
        getReq.onsuccess = () => {
          db.close()
          resolve((getReq.result as Blob | undefined) ?? null)
        }
        getReq.onerror = () => {
          db.close()
          resolve(null)
        }
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function loadSavedHistory(userId: string | number): TutorMessage[] {
  try {
    const raw = window.localStorage.getItem(`${HISTORY_KEY}:${userId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as TutorMessage[]) : []
  } catch {
    return []
  }
}

function saveHistory(userId: string | number, messages: TutorMessage[]) {
  try {
    window.localStorage.setItem(`${HISTORY_KEY}:${userId}`, JSON.stringify(messages.slice(-40)))
  } catch {
    /* ignore */
  }
}

export default function StudentTutor() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const initialPrompt = searchParams.get('prompt') ?? ''
  const initialMaterial = searchParams.get('material') ?? ''

  const [health, setHealth] = useState<TutorHealth | null>(null)
  const [availablePdfs, setAvailablePdfs] = useState<SelectablePdf[]>(() => readStoredPdfs())
  const [selectedPdfId, setSelectedPdfId] = useState<string>('')
  const [attachedFile, setAttachedFile] = useState<File | null>(null)
  const [maxPages, setMaxPages] = useState<2 | 3>(3)
  const [answerMode, setAnswerMode] = useState<AnswerMode>('quick')

  const [messages, setMessages] = useState<TutorMessage[]>(() =>
    user ? loadSavedHistory(user.id) : [],
  )
  const [input, setInput] = useState(initialPrompt)
  const [busy, setBusy] = useState(false)
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null)
  const [attachError, setAttachError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const refreshHealth = useCallback(async () => {
    try {
      const resp = await fetch('/api/tutor/health')
      if (resp.ok) {
        setHealth((await resp.json()) as TutorHealth)
      }
    } catch {
      setHealth(null)
    }
  }, [])

  useEffect(() => {
    void refreshHealth()
    const list = readStoredPdfs()
    setAvailablePdfs(list)
    if (initialMaterial) {
      const match = list.find((p) => p.title.toLowerCase() === initialMaterial.toLowerCase())
      if (match) setSelectedPdfId(match.id)
    } else if (list.length > 0 && !selectedPdfId) {
      setSelectedPdfId(list[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMaterial])

  useEffect(() => {
    if (user) saveHistory(user.id, messages)
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, user])

  const selectedPdf = useMemo(() => {
    if (attachedFile) {
      return {
        id: 'upload:inline',
        title: attachedFile.name.replace(/\.pdf$/i, ''),
        subtitle: `${(attachedFile.size / (1024 * 1024)).toFixed(2)} MB · Attached PDF`,
        source: 'upload' as const,
        file: attachedFile,
      }
    }
    return availablePdfs.find((p) => p.id === selectedPdfId) ?? null
  }, [attachedFile, availablePdfs, selectedPdfId])

  const handleAttach = (file: File | null) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setAttachError('Only PDF files are supported for page-grounded citations.')
      return
    }
    if (file.size > MAX_INLINE_PDF_BYTES) {
      setAttachError('Direct PDF attachments must be under 4.2 MB (connect S3 storage for larger books).')
      return
    }
    setAttachError(null)
    setAttachedFile(file)
  }

  const sendQuestion = async (overrideQuestion?: string) => {
    const question = (overrideQuestion ?? input).trim()
    if (!question || busy) return
    if (!selectedPdf) {
      setAttachError('Select a PDF from your library/courses or attach a PDF first.')
      return
    }

    setAttachError(null)
    setLastFailedQuestion(null)
    if (!overrideQuestion) setInput('')

    const userMsg: TutorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: question,
      created_at: new Date().toISOString(),
    }
    const assistantId = `a-${Date.now() + 1}`
    const placeholder: TutorMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    }

    setMessages((prev) => [...prev, userMsg, placeholder])
    setBusy(true)

    try {
      const payload: Record<string, unknown> = {
        question,
        title: selectedPdf.title,
        resource_id: selectedPdf.s3_key || selectedPdf.title,
        max_pages: maxPages,
        mode: answerMode,
        history: messages.slice(-2).map((m) => ({ role: m.role, content: m.content })),
      }

      const isSeededPdf = Boolean(selectedPdf.id.startsWith('seed:') || selectedPdf.raw?.id?.startsWith('seed-'))
      if (selectedPdf.source === 'upload' && selectedPdf.file) {
        payload.pdf_base64 = await fileToBase64(selectedPdf.file)
      } else if (isSeededPdf && selectedPdf.s3_key) {
        // Server already has all 6 structured pages pre-indexed in memory — 0 upload overhead.
        payload.s3_key = selectedPdf.s3_key
      } else if (selectedPdf.s3_key) {
        if (health?.s3_configured) {
          payload.s3_key = selectedPdf.s3_key
        } else {
          let blob: Blob | null = null
          if (selectedPdf.source === 'library' && selectedPdf.raw) {
            const resolved = await resolveLibraryFileUrl(selectedPdf.raw)
            if (resolved?.url) {
              const r = await fetch(resolved.url)
              if (r.ok) blob = await r.blob()
              if (resolved.revoke) URL.revokeObjectURL(resolved.url)
            }
          }
          if (!blob) {
            blob = await readBlobFromIndexedDb('learnsphere_material_blobs_v1', selectedPdf.s3_key)
          }
          if (!blob) {
            blob = await readBlobFromIndexedDb('learnsphere_library_blobs_v1', selectedPdf.s3_key)
          }
          if (blob) {
            if (blob.size > MAX_INLINE_PDF_BYTES) {
              throw new Error('This PDF exceeds the 4.2 MB inline request cap. Connect S3 storage to query larger files.')
            }
            payload.pdf_base64 = await fileToBase64(blob)
          } else {
            payload.s3_key = selectedPdf.s3_key
          }
        }
      }

      const resp = await authFetch('/api/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = (await resp.json().catch(() => ({}))) as {
        answer?: string
        mode_label?: string
        citations?: TutorCitation[]
        pages_sent?: number[]
        total_pages?: number
        model?: string
        cached?: boolean
        tokens_used?: number
        error?: string
        code?: string
      }

      if (!resp.ok) {
        const isRateLimited = resp.status === 429 || data.code === 'rate_limited'
        setLastFailedQuestion(question)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content:
                    data.error ||
                    (isRateLimited
                      ? 'FreeModel is temporarily rate-limited. Please wait a few seconds and try again.'
                      : `Request failed (HTTP ${resp.status}).`),
                  rateLimited: isRateLimited,
                  error: true,
                }
              : m,
          ),
        )
        return
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: data.answer ?? 'No answer returned.',
                mode_label: data.mode_label,
                citations: data.citations ?? [],
                pages_sent: data.pages_sent ?? [],
                total_pages: data.total_pages,
                model: data.model,
                cached: Boolean(data.cached),
                tokens_used: data.tokens_used,
              }
            : m,
        ),
      )
    } catch (err) {
      setLastFailedQuestion(question)
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: err instanceof Error ? err.message : 'Could not reach the AI Tutor API.',
                error: true,
              }
            : m,
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const clearChat = () => {
    setMessages([])
    setLastFailedQuestion(null)
    if (user) saveHistory(user.id, [])
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Tutor"
        subtitle="Grounded answers powered by FreeModel with exact [Page X] citations across Quick Doubt, 5-Mark, and 10-Mark Exam modes."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                health?.configured
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {health?.configured
                ? `FreeModel Connected${health.model ? ` (${health.model})` : ''}`
                : health?.missing_vars?.length
                  ? `Missing: ${health.missing_vars.join(', ')}`
                  : 'FreeModel Connecting…'}
            </span>
            {messages.length > 0 && (
              <button type="button" className="btn-secondary btn-sm" onClick={clearChat}>
                <Trash2 className="h-3.5 w-3.5" /> Clear chat
              </button>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[310px_1fr]">
        <aside className="card h-fit space-y-4 p-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Study Material Source</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Top {maxPages} most relevant pages are sent to FreeModel per question.
            </p>
          </div>

          <div className="space-y-2">
            <label className="label" htmlFor="tutor-pdf-select">
              Select uploaded PDF
            </label>
            <select
              id="tutor-pdf-select"
              className="input"
              value={selectedPdfId}
              disabled={Boolean(attachedFile)}
              onChange={(event) => setSelectedPdfId(event.target.value)}
            >
              <option value="">
                {availablePdfs.length ? 'Choose a PDF…' : 'No saved PDFs yet — attach one below'}
              </option>
              {availablePdfs.map((pdf) => (
                <option key={pdf.id} value={pdf.id}>
                  {pdf.title}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 text-center">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(event) => {
                handleAttach(event.target.files?.[0] ?? null)
                event.target.value = ''
              }}
            />
            {attachedFile ? (
              <div className="flex items-center justify-between gap-2 text-left">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-800">{attachedFile.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {(attachedFile.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <button
                  type="button"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                  onClick={() => setAttachedFile(null)}
                  aria-label="Remove attached PDF"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-secondary btn-sm w-full"
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="h-3.5 w-3.5" />
                Attach PDF directly
              </button>
            )}
          </div>

          <div>
            <label className="label">Answer Mode</label>
            <div className="grid grid-cols-1 gap-1.5">
              {ANSWER_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setAnswerMode(m.id)}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                    answerMode === m.id
                      ? 'bg-[var(--ls-primary)] font-semibold text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{m.label}</span>
                  <span className={answerMode === m.id ? 'text-white/80' : 'text-slate-400'}>{m.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Relevant Chunks per Query</label>
            <div className="grid grid-cols-2 gap-1.5">
              {([2, 3] as const).map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setMaxPages(count)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                    maxPages === count
                      ? 'bg-[var(--ls-primary)] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Top {count}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-slate-400">Low-token mode: max 1,200 chars/chunk + response cache.</p>
          </div>

          {selectedPdf && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
              <div className="flex items-start gap-2">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ls-primary)]" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">{selectedPdf.title}</p>
                  <p className="text-[11px] text-slate-600">{selectedPdf.subtitle}</p>
                </div>
              </div>
            </div>
          )}

          {attachError && (
            <p className="flex items-start gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {attachError}
            </p>
          )}
        </aside>

        <section className="card flex h-[72vh] flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <Bot className="h-4 w-4 shrink-0 text-[var(--ls-primary)]" />
              <h2 className="truncate text-sm font-semibold text-slate-900">
                {selectedPdf ? selectedPdf.title : 'PDF Grounded AI Tutor'}
              </h2>
            </div>
            <span className="text-[11px] font-medium text-slate-400">
              {ANSWER_MODES.find((m) => m.id === answerMode)?.label} · [Page X] citations
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="Ask anything from your study PDF"
                description="Choose Quick Doubt, 5-Mark Answer, or 10-Mark Exam mode. Every key fact is cited with its exact [Page X] number."
              />
            ) : (
              messages.map((message) => {
                const isUser = message.role === 'user'
                return (
                  <div key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${
                        isUser
                          ? 'bg-[var(--ls-primary)] text-white'
                          : message.rateLimited
                            ? 'border border-amber-200 bg-amber-50 text-amber-900'
                            : message.error
                              ? 'border border-red-200 bg-red-50 text-red-700'
                              : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {!isUser && message.mode_label && (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                          <span className="inline-block rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--ls-primary)] ring-1 ring-slate-200">
                            {message.mode_label}
                          </span>
                          {message.cached && (
                            <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                              Cached · 0 AI tokens
                            </span>
                          )}
                        </div>
                      )}

                      {isUser ? (
                        <p className="whitespace-pre-wrap">{message.content}</p>
                      ) : message.content ? (
                        <Markdown source={message.content} />
                      ) : (
                        <span className="inline-flex items-center gap-2 text-slate-500">
                          <Spinner className="h-3.5 w-3.5" /> Querying FreeModel across top {maxPages} pages…
                        </span>
                      )}

                      {!isUser && message.pages_sent && message.pages_sent.length > 0 && (
                        <div className="mt-3 border-t border-slate-200/80 pt-2.5">
                          <div className="mb-2 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Pages analyzed ({message.pages_sent.length}/{message.total_pages ?? '?'}):
                            </span>
                            {message.pages_sent.map((p) => (
                              <span
                                key={p}
                                className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ls-primary)] ring-1 ring-slate-200"
                              >
                                Page {p}
                              </span>
                            ))}
                            {message.model && (
                              <span className="ml-auto text-[11px] text-slate-400">{message.model}</span>
                            )}
                          </div>

                          {message.citations && message.citations.length > 0 && (
                            <details className="group">
                              <summary className="cursor-pointer text-xs font-semibold text-[var(--ls-primary)] hover:underline">
                                View referenced page excerpts
                              </summary>
                              <ul className="mt-2 space-y-1.5">
                                {message.citations.map((cit) => (
                                  <li
                                    key={cit.page}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
                                  >
                                    <span className="font-semibold text-slate-800">[Page {cit.page}]</span>{' '}
                                    {cit.excerpt}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      )}

                      {!isUser && message.error && lastFailedQuestion && (
                        <button
                          type="button"
                          onClick={() => void sendQuestion(lastFailedQuestion)}
                          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Retry question
                        </button>
                      )}
                    </div>
                  </div>
                )
              })
            )}
            <div ref={bottomRef} />
          </div>

          <div className="border-t border-slate-100 p-3">
            <div className="flex items-end gap-2">
              <textarea
                className="input max-h-40 min-h-[44px] resize-none"
                rows={1}
                placeholder="Ask a question about the selected PDF… (Enter to send, Shift+Enter for new line)"
                value={input}
                disabled={busy}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void sendQuestion()
                  }
                }}
              />
              <button
                type="button"
                className="btn-primary"
                disabled={busy || !input.trim()}
                onClick={() => void sendQuestion()}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Ask
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
