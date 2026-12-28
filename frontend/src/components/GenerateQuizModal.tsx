import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  AlertCircle,
  BookOpen,
  FileText,
  Loader2,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react'
import { Modal } from './ui'
import { authFetch } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { CURATED_CATALOG } from '../data/curatedCatalog'
import { SEEDED_LIBRARY_RESOURCES } from '../data/seededLibrary'
import { formatBytes } from '../lib/courseMaterials'
import {
  getExistingQuestionPromptsForPdf,
  saveGeneratedQuiz,
  type GeneratedQuizRecord,
  type QuizDifficulty,
} from '../lib/generatedQuizzes'
import { resolveLibraryFileUrl } from '../lib/libraryResources'
import type { Branch, CourseMaterialRecord, LibraryResourceRecord } from '../types'

const LIBRARY_STORAGE_KEY = 'learnsphere_library_resources_v1'
const COURSE_MATS_KEY = 'learnsphere_course_materials_v1'
const MAX_INLINE_PDF_BYTES = 4.2 * 1024 * 1024 // stays safely under Amplify's 6 MB JSON body cap

type SourceTab = 'library' | 'upload'

export interface QuizPdfSourceOption {
  id: string
  title: string
  subject: string
  branch: Branch
  semester: number
  source_type: 'course' | 'library'
  s3_key: string
  course_id?: string | null
  size_bytes?: number
  rawLibrary?: LibraryResourceRecord
}

function readAllPdfSources(): QuizPdfSourceOption[] {
  const out: QuizPdfSourceOption[] = []
  const seenKeys = new Set<string>()

  try {
    const rawMats = window.localStorage.getItem(COURSE_MATS_KEY)
    const mats = rawMats ? (JSON.parse(rawMats) as CourseMaterialRecord[]) : []
    if (Array.isArray(mats)) {
      for (const m of mats) {
        if (m.filename?.toLowerCase().endsWith('.pdf')) {
          seenKeys.add(m.s3_key)
          out.push({
            id: `course:${m.id}`,
            title: m.title,
            subject: m.subject || 'Course Material',
            branch: m.branch,
            semester: m.semester,
            source_type: 'course',
            s3_key: m.s3_key,
            course_id: m.course_id,
            size_bytes: m.size_bytes,
          })
        }
      }
    }
  } catch {
    /* ignore */
  }

  try {
    const rawLib = window.localStorage.getItem(LIBRARY_STORAGE_KEY)
    const lib = rawLib ? (JSON.parse(rawLib) as LibraryResourceRecord[]) : []
    if (Array.isArray(lib)) {
      for (const item of lib) {
        if (item.filename?.toLowerCase().endsWith('.pdf')) {
          seenKeys.add(item.s3_key)
          out.push({
            id: `library:${item.id}`,
            title: item.title,
            subject: item.subject || item.category,
            branch: item.branch,
            semester: item.semester,
            source_type: 'library',
            s3_key: item.s3_key,
            size_bytes: item.size_bytes,
            rawLibrary: item,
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
      id: `library:${item.id}`,
      title: item.title,
      subject: item.subject,
      branch: item.branch,
      semester: item.semester,
      source_type: 'library',
      s3_key: item.s3_key,
      size_bytes: item.size_bytes,
      rawLibrary: item,
    })
  }

  for (const track of CURATED_CATALOG) {
    if (seenKeys.has(track.s3_key)) continue
    seenKeys.add(track.s3_key)
    out.push({
      id: `course:${track.id}`,
      title: track.title,
      subject: `${track.platform} · ${track.subject}`,
      branch: track.primary_branch,
      semester: track.semester,
      source_type: 'course',
      s3_key: track.s3_key,
      size_bytes: track.size_bytes,
    })
  }

  return out
}

function fileToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const str = String(reader.result ?? '')
      const idx = str.indexOf(',')
      resolve(idx >= 0 ? str.slice(idx + 1) : str)
    }
    reader.onerror = () => reject(new Error('Could not read the selected PDF.'))
    reader.readAsDataURL(blob)
  })
}

async function readBlobFromDb(dbName: string, key: string): Promise<Blob | null> {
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

const QUESTION_COUNTS = [5, 10, 15, 20] as const
const DIFFICULTIES: { value: QuizDifficulty; hint: string }[] = [
  { value: 'Easy', hint: 'Foundations' },
  { value: 'Medium', hint: 'Balanced' },
  { value: 'Hard', hint: 'University Exam' },
]

export function GenerateQuizModal({
  open,
  onClose,
  onGenerated,
  initialSourceKey,
  initialTitle,
}: {
  open: boolean
  onClose: () => void
  onGenerated: (quiz: GeneratedQuizRecord) => void
  initialSourceKey?: string | null
  initialTitle?: string | null
}) {
  const { user } = useAuth()
  const userBranch: Branch = user?.branch ?? 'CSE'

  const [tab, setTab] = useState<SourceTab>('library')
  const [sources, setSources] = useState<QuizPdfSourceOption[]>([])
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)

  const [questionCount, setQuestionCount] = useState<5 | 10 | 15 | 20>(5)
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('Medium')
  const [focus, setFocus] = useState('')

  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    const list = readAllPdfSources()
    setSources(list)
    setError(null)
    setTab('library')

    if (initialSourceKey) {
      const match = list.find((s) => s.s3_key === initialSourceKey || s.id === initialSourceKey)
      if (match) {
        setSelectedId(match.id)
      }
    } else if (initialTitle) {
      const match = list.find((s) => s.title.toLowerCase() === initialTitle.toLowerCase())
      if (match) setSelectedId(match.id)
    } else if (list.length > 0) {
      const branchMatch = list.find((s) => s.branch === userBranch)
      setSelectedId((branchMatch ?? list[0]).id)
    } else {
      setTab('upload')
    }
  }, [open, initialSourceKey, initialTitle, userBranch])

  const filteredSources = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = q
      ? sources.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.subject.toLowerCase().includes(q) ||
            s.branch.toLowerCase().includes(q),
        )
      : sources
    // Prioritize logged-in student's branch first.
    return [...list].sort((a, b) => {
      const aMatch = a.branch === userBranch ? 0 : 1
      const bMatch = b.branch === userBranch ? 0 : 1
      return aMatch - bMatch || a.title.localeCompare(b.title)
    })
  }, [sources, search, userBranch])

  const selectedSource = useMemo(
    () => sources.find((s) => s.id === selectedId) ?? null,
    [sources, selectedId],
  )

  const handleFilePick = (file: File | null) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a PDF file.')
      return
    }
    if (file.size > MAX_INLINE_PDF_BYTES) {
      setError('Direct uploads must be under 4.2 MB (connect S3 storage for larger books).')
      return
    }
    setError(null)
    setUploadedFile(file)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (!generating) handleFilePick(event.dataTransfer.files?.[0] ?? null)
  }

  const handleGenerate = async () => {
    setError(null)
    if (tab === 'library' && !selectedSource) {
      setError('Select a PDF from Study Materials / Library, or switch to Upload New PDF.')
      return
    }
    if (tab === 'upload' && !uploadedFile) {
      setError('Choose a PDF file to generate questions from.')
      return
    }

    setGenerating(true)
    try {
      const title =
        tab === 'upload'
          ? uploadedFile!.name.replace(/\.pdf$/i, '')
          : selectedSource!.title
      const sourceKey =
        tab === 'upload'
          ? `upload:${uploadedFile!.name}:${uploadedFile!.size}`
          : selectedSource!.s3_key

      const existingQuestions = getExistingQuestionPromptsForPdf(sourceKey)

      const payload: Record<string, unknown> = {
        title,
        question_count: questionCount,
        difficulty,
        focus: focus.trim(),
        existing_questions: existingQuestions,
      }

      if (tab === 'upload' && uploadedFile) {
        payload.pdf_base64 = await fileToBase64(uploadedFile)
      } else if (selectedSource) {
        const isSeeded =
          Boolean(selectedSource.rawLibrary?.id?.startsWith('seed-')) ||
          selectedSource.id.startsWith('course:w3-') ||
          selectedSource.id.startsWith('course:gfg-') ||
          selectedSource.id.startsWith('course:rm-')
        if (isSeeded) {
          payload.s3_key = selectedSource.s3_key
        } else {
          // Resolve local IndexedDB blob first if available; otherwise pass S3 key.
          let blob: Blob | null = null
          if (selectedSource.rawLibrary) {
            const resolved = await resolveLibraryFileUrl(selectedSource.rawLibrary)
            if (resolved?.url) {
              const r = await fetch(resolved.url)
              if (r.ok) blob = await r.blob()
              if (resolved.revoke) URL.revokeObjectURL(resolved.url)
            }
          }
          if (!blob) blob = await readBlobFromDb('learnsphere_material_blobs_v1', selectedSource.s3_key)
          if (!blob) blob = await readBlobFromDb('learnsphere_library_blobs_v1', selectedSource.s3_key)

          if (blob) {
            if (blob.size > MAX_INLINE_PDF_BYTES) {
              throw new Error('This PDF exceeds the 4.2 MB inline request cap. Connect S3 storage to generate from larger files.')
            }
            payload.pdf_base64 = await fileToBase64(blob)
          } else {
            payload.s3_key = selectedSource.s3_key
          }
        }
      }

      const resp = await authFetch('/api/quizzes/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = (await resp.json().catch(() => ({}))) as {
        title?: string
        difficulty?: QuizDifficulty
        total_pages?: number
        pages_used?: number[]
        model?: string
        questions?: Array<{
          question: string
          options: string[]
          correctIndex: number
          explanation: string
        }>
        error?: string
      }

      if (!resp.ok || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error(data.error || `Could not generate quiz (HTTP ${resp.status}).`)
      }

      const quizId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const record: GeneratedQuizRecord = {
        id: quizId,
        title: data.title || `${title} — ${difficulty} Practice`,
        source_key: sourceKey,
        source_title: title,
        source_type: tab === 'upload' ? 'upload' : selectedSource!.source_type,
        course_id: tab === 'library' ? selectedSource?.course_id ?? null : null,
        branch: tab === 'library' ? selectedSource?.branch ?? userBranch : userBranch,
        subject: tab === 'library' ? selectedSource?.subject ?? 'General' : 'Personal Upload',
        difficulty,
        focus: focus.trim() || null,
        total_pages: data.total_pages ?? 0,
        pages_used: data.pages_used ?? [],
        model: data.model,
        questions: data.questions.map((q, idx) => ({
          id: `${quizId}-q${idx + 1}`,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        })),
        created_at: new Date().toISOString(),
      }

      saveGeneratedQuiz(record)
      onClose()
      onGenerated(record)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quiz generation failed. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <Modal
      open={open}
      wide
      title="Generate from PDF"
      onClose={() => !generating && onClose()}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={generating}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void handleGenerate()} disabled={generating}>
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? 'Generating MCQs…' : `Generate ${questionCount} Questions`}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Source Tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setTab('library')
              setError(null)
            }}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'library' ? 'bg-white text-[var(--ls-primary)] shadow-sm' : 'text-slate-500 hover:text-[var(--ls-primary)]'
            }`}
          >
            Select from Study Materials / Library
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('upload')
              setError(null)
            }}
            className={`rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === 'upload' ? 'bg-white text-[var(--ls-primary)] shadow-sm' : 'text-slate-500 hover:text-[var(--ls-primary)]'
            }`}
          >
            Upload New PDF
          </button>
        </div>

        {tab === 'library' ? (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                className="input pl-9"
                placeholder="Search PDFs by title, subject, or branch…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {filteredSources.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                <BookOpen className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                <p className="text-sm font-medium text-slate-700">No PDFs found in your Course Materials or Digital Library yet.</p>
                <p className="mt-1 text-xs text-slate-500">
                  Switch to <strong>Upload New PDF</strong> to generate a practice set immediately.
                </p>
              </div>
            ) : (
              <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2">
                {filteredSources.map((src) => {
                  const active = src.id === selectedId
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setSelectedId(src.id)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
                        active
                          ? 'border-[var(--ls-primary)] bg-indigo-50/80 ring-1 ring-[var(--ls-primary)]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--ls-primary)]' : 'text-slate-400'}`} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{src.title}</p>
                          <p className="truncate text-xs text-slate-500">
                            {src.subject} · {src.branch} Sem {src.semester}
                            {src.size_bytes ? ` · ${formatBytes(src.size_bytes)}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className={src.source_type === 'course' ? 'badge-blue shrink-0' : 'badge-slate shrink-0'}>
                        {src.source_type === 'course' ? 'Course Material' : 'Digital Library'}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              if (!generating) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !generating && fileRef.current?.click()}
            role="button"
            tabIndex={0}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition ${
              dragging
                ? 'border-[var(--ls-primary)] bg-indigo-50/70'
                : uploadedFile
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-300 bg-slate-50 hover:border-[var(--ls-primary)]'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                handleFilePick(e.target.files?.[0] ?? null)
                e.target.value = ''
              }}
            />
            {uploadedFile ? (
              <div className="flex items-center gap-3">
                <FileText className="h-6 w-6 text-emerald-600" />
                <div className="text-left">
                  <p className="text-sm font-semibold text-slate-900">{uploadedFile.name}</p>
                  <p className="text-xs text-slate-500">{formatBytes(uploadedFile.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setUploadedFile(null)
                  }}
                  className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <UploadCloud className="mb-2 h-7 w-7 text-[var(--ls-primary)]" />
                <p className="text-sm font-medium text-slate-700">
                  Drag &amp; drop a PDF here, or <span className="font-semibold text-[var(--ls-primary)]">browse</span>
                </p>
                <p className="mt-1 text-xs text-slate-400">Personal PDF up to 4.2 MB</p>
              </>
            )}
          </div>
        )}

        {/* Quiz Customization Controls */}
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-2">
          <div>
            <label className="label">Number of Questions</label>
            <div className="grid grid-cols-4 gap-1.5">
              {QUESTION_COUNTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    questionCount === cnt
                      ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label">Difficulty Level</label>
            <div className="grid grid-cols-3 gap-1.5">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setDifficulty(d.value)}
                  className={`rounded-lg px-1.5 py-1.5 text-center transition ${
                    difficulty === d.value
                      ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                  }`}
                  title={d.hint}
                >
                  <span className="block text-xs font-bold">{d.value}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="label" htmlFor="quiz-focus">
              Topic / Page Focus <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="quiz-focus"
              className="input bg-white"
              placeholder='e.g. "Module 2" or "Pages 1-10"'
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
