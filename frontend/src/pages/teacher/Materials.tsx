import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, RefreshCw, Search, Trash2, Upload, User } from 'lucide-react'
import { courseApi, ragApi } from '../../api/services'
import { EmptyState, ErrorBanner, Modal, OllamaBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { errorMessage, formatDate, isOllamaOffline } from '../../lib/hooks'
import type { CourseSummary, DocumentOut } from '../../types'

const STATUS_BADGE: Record<string, string> = {
  ready: 'badge-green',
  pending: 'badge-amber',
  indexing: 'badge-blue',
  error: 'badge-red',
}

type DocFilter = 'all' | 'ready' | 'processing' | 'error'

interface UploadDraft {
  file: File | null
  title: string
  subject: string
  courseId: string
}

const EMPTY_DRAFT: UploadDraft = { file: null, title: '', subject: '', courseId: '' }

export default function TeacherMaterials() {
  const [docs, setDocs] = useState<DocumentOut[]>([])
  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [draft, setDraft] = useState<UploadDraft>(EMPTY_DRAFT)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<unknown>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<DocFilter>('all')

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const list = await ragApi.listDocuments()
      setDocs(list)
    } catch (err) {
      if (!silent) setError(err)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true
    courseApi
      .list()
      .then((list) => {
        if (active) setCourses(list)
      })
      .catch(() => {
        /* course picker is optional */
      })
    return () => {
      active = false
    }
  }, [])

  const hasActive = docs.some((doc) => doc.status === 'pending' || doc.status === 'indexing')
  useEffect(() => {
    if (!hasActive) return
    const timer = window.setInterval(() => {
      void load(true)
    }, 4000)
    return () => window.clearInterval(timer)
  }, [hasActive, load])

  const handleReindex = async (doc: DocumentOut) => {
    setBusyId(doc.id)
    try {
      await ragApi.reindex(doc.id)
      await load(true)
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (doc: DocumentOut) => {
    if (!window.confirm(`Delete "${doc.title}"? This cannot be undone.`)) return
    setBusyId(doc.id)
    try {
      await ragApi.remove(doc.id)
      await load(true)
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  const openUpload = () => {
    setDraft(EMPTY_DRAFT)
    setUploadError(null)
    setUploadOpen(true)
  }

  const closeUpload = () => {
    setUploadOpen(false)
    setUploading(false)
    setUploadError(null)
  }

  const submitUpload = async () => {
    if (!draft.file) {
      setUploadError(new Error('Choose a PDF file to upload.'))
      return
    }
    const form = new FormData()
    form.append('file', draft.file)
    form.append('title', draft.title || draft.file.name.replace(/\.pdf$/i, ''))
    form.append('subject', draft.subject)
    form.append('course_id', draft.courseId)
    setUploading(true)
    setUploadError(null)
    try {
      await ragApi.upload(form)
      closeUpload()
      await load(true)
    } catch (err) {
      setUploadError(err)
    } finally {
      setUploading(false)
    }
  }

  const readyCount = docs.filter((doc) => doc.status === 'ready').length
  const processingCount = docs.filter((doc) => doc.status === 'pending' || doc.status === 'indexing').length
  const errorCount = docs.filter((doc) => doc.status === 'error').length
  const totalPages = docs.reduce((sum, doc) => sum + doc.page_count, 0)

  const visibleDocs = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return docs.filter((doc) => {
      if (filter === 'ready' && doc.status !== 'ready') return false
      if (filter === 'processing' && doc.status !== 'pending' && doc.status !== 'indexing') return false
      if (filter === 'error' && doc.status !== 'error') return false
      if (!needle) return true
      return (
        doc.title.toLowerCase().includes(needle) ||
        (doc.course_title ?? '').toLowerCase().includes(needle) ||
        (doc.subject ?? '').toLowerCase().includes(needle)
      )
    })
  }, [docs, query, filter])

  return (
    <div>
      <PageHeader
        title="Course Materials"
        subtitle="Upload PDFs to your courses so students can study them and ask the AI tutor grounded questions."
        actions={
          <button type="button" className="btn-primary btn-sm" onClick={openUpload}>
            <Upload className="h-4 w-4" /> Upload PDF
          </button>
        }
      />

      {isOllamaOffline(error) && <OllamaBanner />}
      {error ? <ErrorBanner message={errorMessage(error)} onRetry={() => load()} /> : null}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<Upload className="h-5 w-5" />}
          title="No material uploaded yet"
          description="Upload a course PDF to index it. Your students will then see it in their library and the tutor can cite it."
          action={
            <button type="button" className="btn-primary btn-sm" onClick={openUpload}>
              <Upload className="h-4 w-4" /> Upload PDF
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Documents" value={docs.length} hint="In your library" icon={<Upload className="h-4 w-4" />} />
            <StatCard label="Indexed" value={readyCount} hint="Ready for the tutor" tone="teal" icon={<RefreshCw className="h-4 w-4" />} />
            <StatCard label="Processing" value={processingCount} hint="Pending or indexing" icon={<Loader2 className="h-4 w-4" />} />
            <StatCard label="Total pages" value={totalPages} hint={`${errorCount} failed`} icon={<Search className="h-4 w-4" />} />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                style={{ minWidth: 240 }}
                placeholder="Search by title, course, or subject"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search materials"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'All'],
                ['ready', 'Indexed'],
                ['processing', 'Processing'],
                ['error', 'Failed'],
              ] as [DocFilter, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    filter === key
                      ? 'bg-indigo-900 text-white shadow-sm'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {visibleDocs.length === 0 ? (
            <div className="card px-5 py-10 text-center text-sm text-slate-500">No materials match your filters.</div>
          ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="table-head">Title</th>
                  <th className="table-head">Course</th>
                  <th className="table-head">Kind</th>
                  <th className="table-head">Pages</th>
                  <th className="table-head">Status</th>
                  <th className="table-head">Added</th>
                  <th className="table-head">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleDocs.map((doc) => {
                  const busy = busyId === doc.id
                  return (
                    <Fragment key={doc.id}>
                      <tr className="hover:bg-slate-50">
                        <td className="table-cell font-medium text-slate-900">{doc.title}</td>
                        <td className="table-cell text-slate-500">{doc.course_title ?? '—'}</td>
                        <td className="table-cell">
                          <span className={doc.kind === 'course' ? 'badge-blue' : 'badge-slate'}>
                            {doc.kind === 'course' ? 'course' : 'personal'}
                          </span>
                        </td>
                        <td className="table-cell">{doc.page_count}</td>
                        <td className="table-cell">
                          <span className={STATUS_BADGE[doc.status] ?? 'badge-slate'}>{doc.status}</span>
                        </td>
                        <td className="table-cell text-slate-500">{formatDate(doc.created_at)}</td>
                        <td className="table-cell">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => handleReindex(doc)}
                            >
                              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                              Reindex
                            </button>
                            {doc.can_delete && (
                              <button
                                type="button"
                                className="btn-danger btn-sm"
                                disabled={busy}
                                onClick={() => handleDelete(doc)}
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {doc.status === 'error' && doc.index_error && (
                        <tr className="bg-red-50">
                          <td colSpan={7} className="px-4 py-2 text-sm text-red-700">
                            {doc.index_error}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
          )}
        </div>
      )}

      <Modal
        open={uploadOpen}
        title="Upload course material"
        onClose={closeUpload}
        footer={
          <>
            <button type="button" className="btn-secondary btn-sm" onClick={closeUpload} disabled={uploading}>
              Cancel
            </button>
            <button type="button" className="btn-primary btn-sm" onClick={submitUpload} disabled={uploading}>
              {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Upload
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {isOllamaOffline(uploadError) && <OllamaBanner />}
          {uploadError && !isOllamaOffline(uploadError) ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorMessage(uploadError)}</p>
          ) : null}

          <div>
            <label className="label" htmlFor="mat-file">
              PDF file
            </label>
            <input
              id="mat-file"
              type="file"
              accept="application/pdf"
              className="input file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700"
              onChange={(event) => setDraft((prev) => ({ ...prev, file: event.target.files?.[0] ?? null }))}
            />
          </div>

          <div>
            <label className="label" htmlFor="mat-title">
              Title
            </label>
            <input
              id="mat-title"
              className="input"
              placeholder="Optional — defaults to the file name"
              value={draft.title}
              onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
            />
          </div>

          <div>
            <label className="label" htmlFor="mat-subject">
              Subject
            </label>
            <input
              id="mat-subject"
              className="input"
              placeholder="e.g. Machine Learning"
              value={draft.subject}
              onChange={(event) => setDraft((prev) => ({ ...prev, subject: event.target.value }))}
            />
          </div>

          <div>
            <label className="label" htmlFor="mat-course">
              Course
            </label>
            <select
              id="mat-course"
              className="input"
              value={draft.courseId}
              onChange={(event) => setDraft((prev) => ({ ...prev, courseId: event.target.value }))}
            >
              <option value="">Personal material (only visible to me)</option>
              {courses.map((course) => (
                <option key={course.id} value={String(course.id)}>
                  {course.title}
                </option>
              ))}
            </select>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
              <User className="h-3.5 w-3.5" />
              Attaching to a course shares it with every enrolled student.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  )
}
