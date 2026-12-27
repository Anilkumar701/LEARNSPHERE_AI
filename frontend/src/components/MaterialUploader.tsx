import { useRef, useState, type DragEvent } from 'react'
import { AlertCircle, CheckCircle2, FileText, Loader2, UploadCloud, X } from 'lucide-react'
import {
  buildMaterialS3Key,
  detectFileType,
  formatBytes,
  validateMaterialFile,
} from '../lib/courseMaterials'
import { ACADEMIC_BRANCHES, ACCEPTED_MATERIAL_EXTENSIONS, type Branch } from '../types'

export interface MaterialUploadDraft {
  file: File | null
  title: string
  branch: Branch
  semester: number
  scheme: string
  subject: string
  topicTitle: string
}

const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8]

export function createMaterialDraft(overrides: Partial<MaterialUploadDraft> = {}): MaterialUploadDraft {
  return {
    file: null,
    title: '',
    branch: 'CSE',
    semester: 1,
    scheme: '2022 Scheme',
    subject: '',
    topicTitle: '',
    ...overrides,
  }
}

export function MaterialUploader({
  draft,
  onChange,
  courseId,
  topicId,
  progress,
  progressStage,
  uploading = false,
  error,
  onUploadNow,
  showUploadButton = false,
  compact = false,
}: {
  draft: MaterialUploadDraft
  onChange: (next: MaterialUploadDraft) => void
  courseId: string | number
  topicId: string | number
  progress?: number | null
  progressStage?: string
  uploading?: boolean
  error?: string | null
  onUploadNow?: () => void
  showUploadButton?: boolean
  compact?: boolean
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const handleFile = (file: File | null) => {
    if (!file) return
    const validationError = validateMaterialFile(file)
    if (validationError) {
      setLocalError(validationError)
      return
    }
    setLocalError(null)
    onChange({
      ...draft,
      file,
      title: draft.title || file.name.replace(/\.(pdf|docx?|pptx?)$/i, ''),
    })
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (uploading) return
    const dropped = event.dataTransfer.files?.[0] ?? null
    handleFile(dropped)
  }

  const s3Preview = draft.file
    ? buildMaterialS3Key({
        branch: draft.branch,
        courseId: courseId || 'new-course',
        topicId: topicId || sanitizeTopicFallback(draft.topicTitle),
        filename: draft.file.name,
      })
    : `materials/${draft.branch}/${courseId || '<courseId>'}/${topicId || sanitizeTopicFallback(draft.topicTitle)}/<filename>`

  const displayedError = error ?? localError

  return (
    <div className={`space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 ${compact ? 'p-3.5' : 'p-4'}`}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">Upload Notes / Slides</p>
          <p className="text-xs text-slate-500">PDF, DOC, DOCX, PPT, or PPTX (up to 50 MB)</p>
        </div>
        {draft.file && !uploading && (
          <button
            type="button"
            className="btn-ghost btn-sm text-slate-500"
            onClick={() => {
              setLocalError(null)
              onChange({ ...draft, file: null })
            }}
          >
            <X className="h-3.5 w-3.5" /> Remove
          </button>
        )}
      </div>

      {/* Drag & drop zone */}
      <div
        onDragOver={(event) => {
          event.preventDefault()
          if (!uploading) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if ((event.key === 'Enter' || event.key === ' ') && !uploading) {
            event.preventDefault()
            inputRef.current?.click()
          }
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
          dragging
            ? 'border-[var(--ls-primary)] bg-indigo-50/70'
            : draft.file
              ? 'border-emerald-300 bg-emerald-50/40'
              : 'border-slate-300 bg-white hover:border-[var(--ls-primary)] hover:bg-slate-50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={ACCEPTED_MATERIAL_EXTENSIONS}
          onChange={(event) => {
            handleFile(event.target.files?.[0] ?? null)
            event.target.value = ''
          }}
        />

        {draft.file ? (
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <FileText className="h-5 w-5" />
            </span>
            <div className="text-left">
              <p className="text-sm font-semibold text-slate-900">{draft.file.name}</p>
              <p className="text-xs text-slate-500">
                {detectFileType(draft.file)} · {formatBytes(draft.file.size)} · Click or drop to replace
              </p>
            </div>
          </div>
        ) : (
          <>
            <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-[var(--ls-primary)]">
              <UploadCloud className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-slate-700">
              Drag &amp; drop a file here, or <span className="font-semibold text-[var(--ls-primary)]">browse</span>
            </p>
            <p className="mt-1 text-xs text-slate-400">Supports .pdf, .doc, .docx, .ppt, .pptx</p>
          </>
        )}
      </div>

      {/* Tagging fields */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Academic Branch</label>
          <select
            className="input bg-white"
            value={draft.branch}
            disabled={uploading}
            onChange={(event) => onChange({ ...draft, branch: event.target.value as Branch })}
          >
            {ACADEMIC_BRANCHES.map((branch) => (
              <option key={branch} value={branch}>
                {branch}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Semester</label>
            <select
              className="input bg-white"
              value={draft.semester}
              disabled={uploading}
              onChange={(event) => onChange({ ...draft, semester: Number(event.target.value) })}
            >
              {SEMESTERS.map((sem) => (
                <option key={sem} value={sem}>
                  Sem {sem}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Scheme</label>
            <input
              className="input bg-white"
              placeholder="2022 Scheme"
              value={draft.scheme}
              disabled={uploading}
              onChange={(event) => onChange({ ...draft, scheme: event.target.value })}
            />
          </div>
        </div>

        <div>
          <label className="label">Subject</label>
          <input
            className="input bg-white"
            placeholder="e.g. Data Structures"
            value={draft.subject}
            disabled={uploading}
            onChange={(event) => onChange({ ...draft, subject: event.target.value })}
          />
        </div>

        <div>
          <label className="label">Topic Title</label>
          <input
            className="input bg-white"
            placeholder="e.g. Binary Trees & Traversals"
            value={draft.topicTitle}
            disabled={uploading}
            onChange={(event) => onChange({ ...draft, topicTitle: event.target.value })}
          />
        </div>
      </div>

      {draft.file && (
        <div>
          <label className="label">Material Display Title</label>
          <input
            className="input bg-white"
            placeholder="Title shown to students"
            value={draft.title}
            disabled={uploading}
            onChange={(event) => onChange({ ...draft, title: event.target.value })}
          />
        </div>
      )}

      {/* Live S3 path preview */}
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">S3 Storage Path</p>
        <p className="mt-0.5 truncate font-mono text-xs text-slate-700" title={s3Preview}>
          {s3Preview}
        </p>
      </div>

      {/* Upload progress bar */}
      {typeof progress === 'number' && progress > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
              {progress < 100 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ls-primary)]" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              )}
              {progressStage || (progress < 100 ? 'Uploading…' : 'Uploaded')}
            </span>
            <span className="font-semibold text-slate-700">{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progress >= 100 ? 'bg-emerald-500' : 'bg-[var(--ls-primary)]'
              }`}
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
        </div>
      )}

      {displayedError && (
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {displayedError}
        </p>
      )}

      {showUploadButton && onUploadNow && (
        <div className="flex justify-end">
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={!draft.file || uploading}
            onClick={onUploadNow}
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
            Upload Material
          </button>
        </div>
      )}
    </div>
  )
}

function sanitizeTopicFallback(topicTitle: string): string {
  const slug = topicTitle
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || 'overview'
}
