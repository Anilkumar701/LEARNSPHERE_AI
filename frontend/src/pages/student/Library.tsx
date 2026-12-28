import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  Bot,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react'
import { ragApi } from '../../api/services'
import { PartnerCoursesSection } from '../../components/PartnerCoursesSection'
import { EmptyState, ErrorBanner, Modal, PageHeader, Spinner } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { CURATED_CATALOG } from '../../data/curatedCatalog'
import { formatBytes } from '../../lib/courseMaterials'
import { awardXp } from '../../lib/gamification'
import { errorMessage, formatDate } from '../../lib/hooks'
import {
  LIBRARY_UPDATED_EVENT,
  buildLibraryS3Key,
  deleteLibraryResource,
  downloadLibraryResource,
  fetchRemoteLibraryResources,
  mergeLibraryWithDocuments,
  resolveLibraryFileUrl,
  toggleLibraryVerification,
  uploadLibraryResource,
  validateLibraryFile,
} from '../../lib/libraryResources'
import {
  ACADEMIC_BRANCHES,
  ACCEPTED_MATERIAL_EXTENSIONS,
  LIBRARY_CATEGORIES,
  type Branch,
  type DocumentOut,
  type LibraryCategory,
  type LibraryResourceRecord,
} from '../../types'

type FilterTab = 'my-branch' | 'all-branches' | LibraryCategory | 'partner-courses'

const CATEGORY_STYLE: Record<LibraryCategory, { gradient: string; badge: string; icon: string }> = {
  'Course Notes': {
    gradient: 'from-[#243178] to-[#3f51b5]',
    badge: 'badge-blue',
    icon: 'text-white',
  },
  'Reference Books': {
    gradient: 'from-[#0e7490] to-[#15b3c6]',
    badge: 'badge-green',
    icon: 'text-white',
  },
  'Exam Prep': {
    gradient: 'from-[#4f46e5] to-[#7c3aed]',
    badge: 'badge-amber',
    icon: 'text-white',
  },
}

const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8]
const ACADEMIC_YEARS = ['2026-27', '2025-26', '2024-25', '2023-24']

export default function StudentLibrary() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const userBranch: Branch = user?.branch ?? 'CSE'
  const isStaff = user?.role === 'teacher' || user?.role === 'admin'

  const [docs, setDocs] = useState<DocumentOut[]>([])
  const [resources, setResources] = useState<LibraryResourceRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [tab, setTab] = useState<FilterTab>('my-branch')
  const [search, setSearch] = useState('')
  const [semesterFilter, setSemesterFilter] = useState<'all' | number>('all')
  const [yearFilter, setYearFilter] = useState<string>('all')

  const [busyId, setBusyId] = useState<string | null>(null)

  // In-app PDF Reader Modal
  const [previewItem, setPreviewItem] = useState<LibraryResourceRecord | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewRevoke, setPreviewRevoke] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)

  // Upload & Share Material Modal
  const [uploadOpen, setUploadOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [branch, setBranch] = useState<Branch>(userBranch)
  const [semester, setSemester] = useState(1)
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState<LibraryCategory>('Course Notes')
  const [academicYear, setAcademicYear] = useState('2025-26')
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressStage, setProgressStage] = useState('')
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const remoteRef = useRef<LibraryResourceRecord[]>([])

  const rebuildList = useCallback(
    (docList: DocumentOut[], remoteList: LibraryResourceRecord[] = remoteRef.current) => {
      const merged = mergeLibraryWithDocuments(docList, userBranch)
      const knownKeys = new Set(remoteList.map((r) => r.s3_key))
      const combined = [...remoteList, ...merged.filter((item) => !knownKeys.has(item.s3_key))].sort((a, b) =>
        a.created_at < b.created_at ? 1 : -1,
      )
      setResources(combined)
    },
    [userBranch],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [list, remote] = await Promise.all([
        ragApi.listDocuments().catch(() => [] as DocumentOut[]),
        fetchRemoteLibraryResources().catch(() => [] as LibraryResourceRecord[]),
      ])
      remoteRef.current = remote
      setDocs(list)
      rebuildList(list, remote)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [rebuildList])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const sync = () => rebuildList(docs)
    window.addEventListener(LIBRARY_UPDATED_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(LIBRARY_UPDATED_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [docs, rebuildList])

  // Clean up revocable object URL when closing the PDF reader
  const closePreview = useCallback(() => {
    if (previewUrl && previewRevoke) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
    setPreviewRevoke(false)
    setPreviewItem(null)
    setPreviewError(null)
  }, [previewUrl, previewRevoke])

  const openPreview = async (item: LibraryResourceRecord) => {
    setPreviewItem(item)
    setPreviewLoading(true)
    setPreviewError(null)
    try {
      const resolved = await resolveLibraryFileUrl(item)
      if (!resolved) {
        setPreviewError(
          'In-app preview is unavailable for this item until it is uploaded in this browser or connected to S3 presigned URLs.',
        )
        return
      }
      setPreviewUrl(resolved.url)
      setPreviewRevoke(resolved.revoke)
      if (user) {
        const res = awardXp({
          userId: user.id,
          actionType: 'pdf_read',
          label: `Read PDF: ${item.title}`,
          dedupKey: `pdf_read:${item.id}`,
        })
        if (res.awarded) setNotice(`+${res.xpEarned} XP earned for reading "${item.title}"!`)
      }
    } catch (err) {
      setPreviewError(errorMessage(err))
    } finally {
      setPreviewLoading(false)
    }
  }

  const askTutor = (item: LibraryResourceRecord) => {
    const params = new URLSearchParams()
    if (item.document_id) params.set('docId', String(item.document_id))
    params.set('material', item.title)
    params.set(
      'prompt',
      `Explain the core concepts, formulas, and likely exam questions from "${item.title}" (${item.subject} · ${item.branch} Sem ${item.semester}).`,
    )
    navigate(`/student/tutor?${params.toString()}`)
  }

  const generateQuizFor = (item: LibraryResourceRecord) => {
    const params = new URLSearchParams()
    params.set('generate', '1')
    params.set('sourceKey', item.s3_key)
    params.set('title', item.title)
    navigate(`/student/quizzes?${params.toString()}`)
  }

  const handleDownload = async (item: LibraryResourceRecord) => {
    setBusyId(item.id)
    setError(null)
    try {
      await downloadLibraryResource(item)
      if (user) {
        const res = awardXp({
          userId: user.id,
          actionType: 'pdf_download',
          label: `Downloaded: ${item.title}`,
          dedupKey: `pdf_download:${item.id}`,
        })
        if (res.awarded) setNotice(`+${res.xpEarned} XP earned for downloading "${item.title}"!`)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const handleVerifyToggle = async (item: LibraryResourceRecord) => {
    setBusyId(item.id)
    setError(null)
    setNotice(null)
    try {
      const next = !item.is_verified
      await toggleLibraryVerification(item, next)
      setNotice(
        next
          ? `"${item.title}" is now marked as Faculty Verified.`
          : `"${item.title}" was switched back to Student Shared.`,
      )
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (item: LibraryResourceRecord) => {
    if (!window.confirm(`Remove "${item.title}" from the Digital Library?`)) return
    setBusyId(item.id)
    setError(null)
    try {
      await deleteLibraryResource(item)
      setDocs((prev) => prev.filter((d) => d.id !== item.document_id))
      setNotice(`Removed "${item.title}".`)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return resources.filter((item) => {
      if (tab === 'my-branch' && item.branch !== userBranch) return false
      if ((tab === 'Course Notes' || tab === 'Reference Books' || tab === 'Exam Prep') && item.category !== tab) {
        return false
      }
      if (semesterFilter !== 'all' && item.semester !== semesterFilter) return false
      if (yearFilter !== 'all' && (item.academic_year || '2025-26') !== yearFilter) return false
      if (!needle) return true
      return (
        item.title.toLowerCase().includes(needle) ||
        item.subject.toLowerCase().includes(needle) ||
        item.branch.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle) ||
        (item.uploader_name ?? '').toLowerCase().includes(needle) ||
        item.filename.toLowerCase().includes(needle)
      )
    })
  }, [resources, tab, userBranch, semesterFilter, yearFilter, search])

  const openUploadModal = () => {
    setFile(null)
    setTitle('')
    setBranch(userBranch)
    setSemester(1)
    setSubject('')
    setCategory('Course Notes')
    setProgress(0)
    setProgressStage('')
    setUploadError(null)
    setUploadOpen(true)
  }

  const selectFile = (candidate: File | null) => {
    if (!candidate) return
    const err = validateLibraryFile(candidate)
    if (err) {
      setUploadError(err)
      return
    }
    setUploadError(null)
    setFile(candidate)
    if (!title.trim()) {
      setTitle(candidate.name.replace(/\.(pdf|docx?|pptx?)$/i, ''))
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    if (!uploading) selectFile(event.dataTransfer.files?.[0] ?? null)
  }

  const submitUpload = async () => {
    if (!file) {
      setUploadError('Select a PDF, note, or reference file to share.')
      return
    }
    if (!title.trim()) {
      setUploadError('Enter a resource title.')
      return
    }
    if (!subject.trim()) {
      setUploadError('Enter a subject name.')
      return
    }
    setUploading(true)
    setUploadError(null)
    setProgress(5)
    try {
      const created = await uploadLibraryResource({
        file,
        title: title.trim(),
        branch,
        semester,
        subject: subject.trim(),
        category,
        academicYear,
        uploaderId: String(user?.id ?? 'user'),
        uploaderName: user?.full_name ?? 'Student',
        uploaderRole: user?.role ?? 'student',
        onProgress: (pct, stage) => {
          setProgress(pct)
          setProgressStage(stage)
        },
      })
      setUploadOpen(false)
      let xpNote = ''
      if (user) {
        const res = awardXp({
          userId: user.id,
          actionType: 'library_share',
          label: `Shared resource: ${created.title}`,
          dedupKey: `library_share:${created.id}`,
        })
        if (res.awarded) xpNote = ` (+${res.xpEarned} XP earned!)`
      }
      setNotice(
        created.is_verified
          ? `"${created.title}" uploaded and marked Faculty Verified.${xpNote}`
          : `"${created.title}" shared to the Digital Library as Student Shared (awaiting faculty verification).${xpNote}`,
      )
      await load()
    } catch (err) {
      setUploadError(errorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  const s3Preview = buildLibraryS3Key({
    role: user?.role ?? 'student',
    branch,
    userId: String(user?.id ?? 'user'),
    category,
    filename: file?.name ?? '<filename>',
  })

  const tabItems: { id: FilterTab; label: string; count: number }[] = [
    {
      id: 'my-branch',
      label: `My Branch (${userBranch})`,
      count: resources.filter((r) => r.branch === userBranch).length,
    },
    { id: 'all-branches', label: 'All Branches', count: resources.length },
    ...LIBRARY_CATEGORIES.map((cat) => ({
      id: cat as FilterTab,
      label: cat,
      count: resources.filter((r) => r.category === cat).length,
    })),
    {
      id: 'partner-courses',
      label: 'Free Courses & Roadmaps',
      count: CURATED_CATALOG.length,
    },
  ]

  const verifiedCount = resources.filter((r) => r.is_verified).length
  const studentSharedCount = resources.length - verifiedCount

  return (
    <div className="space-y-6">
      <PageHeader
        title="Digital Library & Bookstore"
        subtitle={`Branch-first repository of verified notes, reference books, and exam prep resources. Showing ${userBranch} by default.`}
        actions={
          <button type="button" className="btn-primary" onClick={openUploadModal}>
            <UploadCloud className="h-4 w-4" />
            Upload &amp; Share Material
          </button>
        }
      />

      {/* Summary strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-[var(--ls-primary)]">
            <BookOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">Total Resources</p>
            <p className="text-xl font-bold text-slate-900">{resources.length}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">Faculty Verified</p>
            <p className="text-xl font-bold text-slate-900">{verifiedCount}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3 px-4 py-3.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Users className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-slate-500">Student Shared</p>
            <p className="text-xl font-bold text-slate-900">{studentSharedCount}</p>
          </div>
        </div>
      </div>

      {/* Filter tabs + live search */}
      <div className="card space-y-4 p-4">
        <div className="flex flex-wrap gap-2">
          {tabItems.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? 'bg-[var(--ls-primary)] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-[var(--ls-primary)]'
                }`}
              >
                {item.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              className="input pl-9"
              placeholder="Search by title, subject, branch, category, or contributor…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search library resources"
            />
          </div>
          <div className="sm:w-44">
            <select
              className="input"
              value={yearFilter}
              onChange={(event) => setYearFilter(event.target.value)}
              aria-label="Filter by academic year archive"
            >
              <option value="all">All Years / Archive</option>
              {ACADEMIC_YEARS.map((yr) => (
                <option key={yr} value={yr}>
                  Batch {yr}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:w-40">
            <select
              className="input"
              value={semesterFilter === 'all' ? 'all' : String(semesterFilter)}
              onChange={(event) =>
                setSemesterFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))
              }
              aria-label="Filter by semester"
            >
              <option value="all">All semesters</option>
              {SEMESTERS.map((sem) => (
                <option key={sem} value={sem}>
                  Semester {sem}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </p>
      )}

      {/* Bookstore Grid or Free Partner Courses */}
      {tab === 'partner-courses' ? (
        <PartnerCoursesSection compact />
      ) : loading ? (
        <div className="flex items-center justify-center py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title={
            search.trim()
              ? 'No matching resources found'
              : tab === 'my-branch'
                ? `No resources in ${userBranch} yet`
                : 'No resources in this category yet'
          }
          description="Upload and share course notes, reference books, or exam prep PDFs to build your branch repository."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {tab === 'my-branch' && resources.length > 0 && (
                <button type="button" className="btn-secondary btn-sm" onClick={() => setTab('all-branches')}>
                  Browse All Branches
                </button>
              )}
              <button type="button" className="btn-primary btn-sm" onClick={openUploadModal}>
                <UploadCloud className="h-4 w-4" />
                Upload &amp; Share Material
              </button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const style = CATEGORY_STYLE[item.category]
            const isOwner = user && String(user.id) === item.uploader_id
            const isSeeded = item.id.startsWith('seed-')
            const canDelete = !isSeeded && (isOwner || user?.role === 'admin')
            const isBusy = busyId === item.id
            const isPdf = item.filename.toLowerCase().endsWith('.pdf')

            return (
              <article key={item.id} className="card card-hover flex flex-col overflow-hidden">
                {/* Bookstore cover header */}
                <div className={`relative bg-gradient-to-br ${style.gradient} px-5 py-4 text-white`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm">
                      {item.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        item.is_verified
                          ? 'bg-emerald-400/95 text-emerald-950'
                          : 'bg-amber-300/95 text-amber-950'
                      }`}
                    >
                      {item.is_verified ? (
                        <>
                          <ShieldCheck className="h-3 w-3" /> Faculty Verified
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-3 w-3" /> Student Shared
                        </>
                      )}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
                      {item.category === 'Reference Books' ? (
                        <BookOpen className="h-5 w-5" />
                      ) : item.category === 'Exam Prep' ? (
                        <GraduationCap className="h-5 w-5" />
                      ) : (
                        <FileText className="h-5 w-5" />
                      )}
                    </span>
                    <h3 className="line-clamp-2 text-base font-bold leading-snug text-white">{item.title}</h3>
                  </div>
                </div>

                {/* Metadata body */}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="badge-blue">{item.branch}</span>
                    <span className="badge-slate">Sem {item.semester}</span>
                    <span className="badge-slate">{item.subject}</span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {item.academic_year || '2025-26'}
                    </span>
                  </div>

                  <p className="mt-2.5 truncate font-mono text-[11px] text-slate-400" title={item.s3_key}>
                    {item.s3_key}
                  </p>

                  <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                    <span>
                      {item.uploader_name ? `By ${item.uploader_name}` : item.uploader_role === 'student' ? 'Student upload' : 'Faculty upload'}
                    </span>
                    <span>
                      {item.size_bytes ? `${formatBytes(item.size_bytes)} · ` : ''}
                      {formatDate(item.created_at)}
                    </span>
                  </div>

                  {/* Primary Actions */}
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        className="btn-secondary btn-sm w-full"
                        onClick={() => void openPreview(item)}
                        disabled={!isPdf && !item.download_url}
                        title={isPdf ? 'Open in-app PDF reader' : 'Download to view non-PDF files'}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Read PDF
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm w-full"
                        disabled={isBusy}
                        onClick={() => void handleDownload(item)}
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        Download
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="btn-primary btn-sm w-full" onClick={() => askTutor(item)}>
                        <Bot className="h-3.5 w-3.5" />
                        Ask AI Tutor
                      </button>
                      <button
                        type="button"
                        className="btn-teal btn-sm w-full"
                        onClick={() => generateQuizFor(item)}
                        disabled={!isPdf}
                        title={isPdf ? 'Generate practice quiz from this PDF' : 'Available for PDF files'}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Generate Quiz
                      </button>
                    </div>

                    {(isStaff || canDelete) && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        {isStaff && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleVerifyToggle(item)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                              item.is_verified
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {item.is_verified ? 'Verified' : 'Verify'}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDelete(item)}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* In-App PDF Reader Modal */}
      <Modal
        open={previewItem !== null}
        wide
        title={previewItem ? `Reading: ${previewItem.title}` : 'PDF Reader'}
        onClose={closePreview}
        footer={
          previewItem ? (
            <>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => void handleDownload(previewItem)}
              >
                <Download className="h-3.5 w-3.5" /> Download
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => {
                  const target = previewItem
                  closePreview()
                  askTutor(target)
                }}
              >
                <Bot className="h-3.5 w-3.5" /> Ask AI Tutor about this PDF
              </button>
            </>
          ) : undefined
        }
      >
        {previewLoading ? (
          <div className="flex h-[60vh] items-center justify-center text-slate-400">
            <Spinner className="h-6 w-6" />
          </div>
        ) : previewError ? (
          <div className="flex h-[40vh] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 text-center">
            <AlertCircle className="h-6 w-6 text-amber-500" />
            <p className="max-w-md text-sm text-slate-600">{previewError}</p>
          </div>
        ) : previewUrl ? (
          <iframe
            src={previewUrl}
            title={previewItem?.title ?? 'PDF preview'}
            className="h-[68vh] w-full rounded-xl border border-slate-200 bg-white"
          />
        ) : null}
      </Modal>

      {/* Upload & Share Material Modal */}
      <Modal
        open={uploadOpen}
        wide
        title="Upload & Share Material"
        onClose={() => !uploading && setUploadOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setUploadOpen(false)} disabled={uploading}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={() => void submitUpload()} disabled={uploading}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
              Share to Library
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div
            onDragOver={(event) => {
              event.preventDefault()
              if (!uploading) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => !uploading && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
              dragging
                ? 'border-[var(--ls-primary)] bg-indigo-50/70'
                : file
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-300 bg-slate-50 hover:border-[var(--ls-primary)]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_MATERIAL_EXTENSIONS}
              className="hidden"
              onChange={(event) => {
                selectFile(event.target.files?.[0] ?? null)
                event.target.value = ''
              }}
            />
            {file ? (
              <div className="flex items-center gap-3">
                <FileText className="h-6 w-6 text-emerald-600" />
                <div className="text-left">
                  <p className="text-sm font-semibold text-slate-900">{file.name}</p>
                  <p className="text-xs text-slate-500">{formatBytes(file.size)} · Click to replace</p>
                </div>
              </div>
            ) : (
              <>
                <UploadCloud className="mb-2 h-7 w-7 text-[var(--ls-primary)]" />
                <p className="text-sm font-medium text-slate-700">
                  Drag &amp; drop notes or a reference PDF, or <span className="font-semibold text-[var(--ls-primary)]">browse</span>
                </p>
                <p className="mt-1 text-xs text-slate-400">PDF, DOC, DOCX, PPT, PPTX (max 50 MB)</p>
              </>
            )}
          </div>

          <div>
            <label className="label" htmlFor="lib-title">
              Resource Title
            </label>
            <input
              id="lib-title"
              className="input"
              placeholder="e.g. Operating Systems Complete Notes"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="lib-branch">
                Academic Branch
              </label>
              <select
                id="lib-branch"
                className="input"
                value={branch}
                onChange={(event) => setBranch(event.target.value as Branch)}
              >
                {ACADEMIC_BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="lib-semester">
                Semester
              </label>
              <select
                id="lib-semester"
                className="input"
                value={semester}
                onChange={(event) => setSemester(Number(event.target.value))}
              >
                {SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="lib-subject">
                Subject
              </label>
              <input
                id="lib-subject"
                className="input"
                placeholder="e.g. Operating Systems"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="lib-category">
                Category
              </label>
              <select
                id="lib-category"
                className="input"
                value={category}
                onChange={(event) => setCategory(event.target.value as LibraryCategory)}
              >
                {LIBRARY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="lib-year">
                Academic Year / Batch (Permanent Archive)
              </label>
              <select
                id="lib-year"
                className="input"
                value={academicYear}
                onChange={(event) => setAcademicYear(event.target.value)}
              >
                {ACADEMIC_YEARS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">S3 Storage Path</p>
            <p className="mt-0.5 truncate font-mono text-xs text-slate-700" title={s3Preview}>
              {s3Preview}
            </p>
          </div>

          {user?.role === 'student' && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Student uploads appear immediately with a <strong>Student Shared</strong> badge until a Teacher or Admin marks them <strong>Faculty Verified</strong>.
            </p>
          )}

          {uploading && progress > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ls-primary)]" />
                  {progressStage || 'Uploading…'}
                </span>
                <span className="font-semibold">{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[var(--ls-primary)] transition-all duration-300"
                  style={{ width: `${Math.min(100, progress)}%` }}
                />
              </div>
            </div>
          )}

          {uploadError && (
            <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {uploadError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  )
}
