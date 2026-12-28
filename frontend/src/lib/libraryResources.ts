import { authFetch } from '../api/client'
import { ragApi } from '../api/services'
import { NOTIFICATIONS_UPDATED_EVENT } from '../components/NotificationBell'
import { SEEDED_LIBRARY_RESOURCES } from '../data/seededLibrary'
import type { Branch, DocumentOut, LibraryCategory, LibraryResourceRecord, Role } from '../types'

const STORAGE_KEY = 'learnsphere_library_resources_v1'
const DB_NAME = 'learnsphere_library_blobs_v1'
const STORE_NAME = 'files'

export const LIBRARY_UPDATED_EVENT = 'learnsphere:library-updated'
export const MAX_LIBRARY_BYTES = 50 * 1024 * 1024 // 50 MB
export const ALLOWED_LIBRARY_EXTS = ['.pdf', '.doc', '.docx', '.ppt', '.pptx']

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop()?.trim() ?? 'resource.pdf'
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, '_')
  return cleaned.includes('..') ? cleaned.replace(/\.\.+/g, '.') : cleaned
}

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'library'
  )
}

/**
 * Builds the canonical S3 key enforcing the RLS/CHECK constraint from Part 1:
 *   - Students:        student-uploads/{branch}/{userId}/{filename}
 *   - Teachers/Admins: materials/{branch}/{categorySlug}/{filename}
 */
export function buildLibraryS3Key(params: {
  role: Role
  branch: Branch
  userId: string
  category: LibraryCategory
  filename: string
}): string {
  const safeFile = sanitizeFilename(params.filename)
  if (params.role === 'student') {
    const safeUser = params.userId.replace(/[^A-Za-z0-9._-]+/g, '_') || 'user'
    return `student-uploads/${params.branch}/${safeUser}/${safeFile}`
  }
  return `materials/${params.branch}/${slugify(params.category)}/${safeFile}`
}

export function validateLibraryFile(file: File): string | null {
  const dot = file.name.toLowerCase().lastIndexOf('.')
  const ext = dot >= 0 ? file.name.toLowerCase().slice(dot) : ''
  if (!ALLOWED_LIBRARY_EXTS.includes(ext)) {
    return `Unsupported file format (${ext || 'unknown'}). Upload PDF, DOC, DOCX, PPT, or PPTX.`
  }
  if (file.size <= 0) return 'Selected file is empty.'
  if (file.size > MAX_LIBRARY_BYTES) return 'File exceeds the 50 MB size limit.'
  return null
}

// ---------------------------------------------------------------------------
// IndexedDB blob storage + localStorage metadata mirror
// ---------------------------------------------------------------------------

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open local library store.'))
  })
}

async function saveBlob(key: string, file: File): Promise<void> {
  try {
    const db = await openBlobDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(file, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    /* ignore restricted storage modes */
  }
}

async function readBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openBlobDb()
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return blob
  } catch {
    return null
  }
}

async function removeBlob(key: string): Promise<void> {
  try {
    const db = await openBlobDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    /* ignore */
  }
}

function readLocal(): LibraryResourceRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as LibraryResourceRecord[]) : []
  } catch {
    return []
  }
}

function writeLocal(records: LibraryResourceRecord[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT))
}

// ---------------------------------------------------------------------------
// Upload / List / Verify / Download / Preview
// ---------------------------------------------------------------------------

function putWithProgress(
  uploadUrl: string,
  file: File,
  contentType: string,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl, true)
    xhr.setRequestHeader('Content-Type', contentType || 'application/octet-stream')
    xhr.setRequestHeader('x-amz-server-side-encryption', 'AES256')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(92, Math.round((event.loaded / event.total) * 92)))
      }
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error(`S3 upload failed (HTTP ${xhr.status}).`))
    }
    xhr.onerror = () => reject(new Error('Network error during S3 upload.'))
    xhr.send(file)
  })
}

async function tryPresignPut(
  s3Key: string,
  file: File,
  onProgress: (pct: number) => void,
): Promise<string | null> {
  try {
    const resp = await authFetch('/api/storage/presign-upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        s3_key: s3Key,
        content_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      }),
    })
    if (!resp.ok) return null
    const data = (await resp.json()) as { upload_url?: string; download_url?: string }
    if (!data.upload_url) return null
    await putWithProgress(data.upload_url, file, file.type, onProgress)
    return data.download_url ?? null
  } catch {
    return null
  }
}

export interface UploadLibraryInput {
  file: File
  title: string
  branch: Branch
  semester: number
  subject: string
  category: LibraryCategory
  academicYear?: string
  uploaderId: string
  uploaderName: string
  uploaderRole: Role
  onProgress?: (pct: number, stage: string) => void
}

export async function uploadLibraryResource(input: UploadLibraryInput): Promise<LibraryResourceRecord> {
  const validationErr = validateLibraryFile(input.file)
  if (validationErr) throw new Error(validationErr)

  const s3Key = buildLibraryS3Key({
    role: input.uploaderRole,
    branch: input.branch,
    userId: input.uploaderId,
    category: input.category,
    filename: input.file.name,
  })

  input.onProgress?.(10, 'Preparing upload…')

  let storageMode: 's3' | 'local' = 'local'
  let downloadUrl = await tryPresignPut(s3Key, input.file, (pct) => {
    input.onProgress?.(pct, 'Uploading to S3…')
  })

  if (downloadUrl !== null) {
    storageMode = 's3'
  } else {
    input.onProgress?.(35, 'Saving file to local storage…')
    await saveBlob(s3Key, input.file)
    input.onProgress?.(60, 'File saved…')
  }

  // Index PDF page-by-page into PostgreSQL `public.pdf_chunks` when inline size allows.
  let documentId: number | null = null
  if (input.file.name.toLowerCase().endsWith('.pdf') && input.file.size <= 4.2 * 1024 * 1024) {
    try {
      input.onProgress?.(70, 'Indexing PDF pages into pdf_chunks…')
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(new Error('read failed'))
        reader.readAsDataURL(input.file)
      })
      await authFetch('/api/documents/index-chunks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_key: s3Key,
          source_type: 'library',
          title: input.title.trim() || input.file.name.replace(/\.pdf$/i, ''),
          branch: input.branch,
          semester: input.semester,
          subject: input.subject.trim() || 'General',
          pdf_base64: b64,
        }),
      })
    } catch {
      /* non-fatal */
    }
  }
  if (input.file.name.toLowerCase().endsWith('.pdf')) {
    try {
      input.onProgress?.(82, 'Indexing PDF for AI Tutor…')
      const form = new FormData()
      form.append('file', input.file)
      form.append('title', input.title.trim() || input.file.name.replace(/\.pdf$/i, ''))
      form.append('subject', input.subject.trim())
      form.append('course_id', '')
      const doc = await ragApi.upload(form)
      documentId = doc.id
    } catch {
      /* non-fatal */
    }
  }

  const isStaff = input.uploaderRole === 'teacher' || input.uploaderRole === 'admin'
  const draft: LibraryResourceRecord = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `lib-${Date.now()}`,
    uploader_id: input.uploaderId,
    uploader_name: input.uploaderName,
    uploader_role: input.uploaderRole,
    title: input.title.trim() || input.file.name.replace(/\.(pdf|docx?|pptx?)$/i, ''),
    branch: input.branch,
    semester: input.semester,
    subject: input.subject.trim() || 'General',
    category: input.category,
    s3_key: s3Key,
    filename: sanitizeFilename(input.file.name),
    size_bytes: input.file.size,
    academic_year: input.academicYear || '2025-26',
    // Students start as unverified ("Student Shared"); faculty/admin uploads start verified.
    is_verified: isStaff,
    document_id: documentId,
    download_url: downloadUrl,
    storage_mode: storageMode,
    created_at: new Date().toISOString(),
  }

  input.onProgress?.(90, 'Saving catalog metadata permanently…')
  let finalRecord = draft
  try {
    const resp = await authFetch('/api/library/resources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: draft.title,
        branch: draft.branch,
        semester: draft.semester,
        subject: draft.subject,
        category: draft.category,
        academic_year: draft.academic_year || '2025-26',
        s3_key: draft.s3_key,
      }),
    })
    if (resp.ok) {
      const json = (await resp.json()) as { resource?: Record<string, unknown> }
      const saved = json?.resource
      if (saved && typeof saved.id === 'string') {
        finalRecord = {
          ...draft,
          id: saved.id,
          academic_year: String(saved.academic_year ?? draft.academic_year ?? '2025-26'),
          created_at: String(saved.created_at ?? draft.created_at),
        }
      }
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
    }
  } catch {
    /* keep local mirror */
  }

  const existing = readLocal().filter((item) => item.s3_key !== finalRecord.s3_key)
  writeLocal([finalRecord, ...existing])
  input.onProgress?.(100, 'Shared to Digital Library')
  return finalRecord
}

/**
 * Merges `library_resources` records with any backend `/api/documents` PDFs
 * not already tracked locally so existing library PDFs also show up cleanly.
 */
export function mergeLibraryWithDocuments(
  docs: DocumentOut[],
  fallbackBranch: Branch,
): LibraryResourceRecord[] {
  const local = readLocal()
  const knownKeys = new Set(local.map((r) => r.s3_key))
  const knownDocIds = new Set(local.map((r) => r.document_id).filter((id): id is number => typeof id === 'number'))

  const seeded = SEEDED_LIBRARY_RESOURCES.filter((item) => !knownKeys.has(item.s3_key))

  const fromDocs: LibraryResourceRecord[] = docs
    .filter((doc) => !knownDocIds.has(doc.id))
    .map((doc) => ({
      id: `doc-${doc.id}`,
      uploader_id: String(doc.owner_id),
      uploader_role: doc.kind === 'course' ? 'teacher' : 'student',
      title: doc.title,
      branch: fallbackBranch,
      semester: 1,
      subject: doc.subject || doc.course_title || 'General',
      category: doc.kind === 'course' ? 'Course Notes' : 'Reference Books',
      s3_key:
        doc.kind === 'course'
          ? `materials/${fallbackBranch}/course/${doc.id}/${sanitizeFilename(doc.original_filename)}`
          : `student-uploads/${fallbackBranch}/${doc.owner_id}/${sanitizeFilename(doc.original_filename)}`,
      filename: doc.original_filename,
      is_verified: doc.kind === 'course',
      document_id: doc.id,
      download_url: null,
      storage_mode: 'rag',
      created_at: doc.created_at,
    }))

  return [...local, ...seeded, ...fromDocs].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
}

export async function fetchRemoteLibraryResources(): Promise<LibraryResourceRecord[]> {
  try {
    const resp = await authFetch('/api/library/resources')
    if (!resp.ok) return []
    const json = (await resp.json()) as { resources?: Array<Record<string, unknown>> }
    const rows = Array.isArray(json.resources) ? json.resources : []
    return rows.map((r) => {
      const s3Key = String(r.s3_key ?? '')
      const fname = s3Key.split('/').pop() || 'material.pdf'
      return {
        id: String(r.id ?? s3Key),
        uploader_id: String(r.uploader_id ?? ''),
        uploader_role: (r.uploader_role as Role) ?? 'student',
        title: String(r.title ?? fname),
        branch: (r.branch as Branch) ?? 'Common',
        semester: Number(r.semester ?? 1),
        subject: String(r.subject ?? 'General'),
        category: (r.category as LibraryCategory) ?? 'Course Notes',
        academic_year: String(r.academic_year ?? '2025-26'),
        s3_key: s3Key,
        filename: fname,
        is_verified: Boolean(r.is_verified),
        document_id: null,
        download_url: null,
        storage_mode: 's3' as const,
        created_at: String(r.created_at ?? new Date().toISOString()),
      }
    })
  } catch {
    return []
  }
}

export async function toggleLibraryVerification(
  resource: LibraryResourceRecord,
  isVerified: boolean,
): Promise<void> {
  if (!resource.id.startsWith('doc-') && !resource.id.startsWith('seed-')) {
    try {
      await authFetch(`/api/library/resources/${encodeURIComponent(resource.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_verified: isVerified }),
      })
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
    } catch {
      /* update local mirror regardless */
    }
  }

  const list = readLocal()
  const exists = list.some((item) => item.id === resource.id)
  if (exists) {
    writeLocal(list.map((item) => (item.id === resource.id ? { ...item, is_verified: isVerified } : item)))
  } else {
    writeLocal([{ ...resource, is_verified: isVerified }, ...list])
  }
}

export async function deleteLibraryResource(resource: LibraryResourceRecord): Promise<void> {
  if (resource.id.startsWith('seed-')) {
    return
  }
  if (!resource.id.startsWith('doc-') && !resource.id.startsWith('seed-')) {
    try {
      await authFetch(`/api/library/resources/${encodeURIComponent(resource.id)}`, {
        method: 'DELETE',
      })
    } catch {
      /* ignore */
    }
  }
  await removeBlob(resource.s3_key)
  writeLocal(readLocal().filter((item) => item.id !== resource.id))
  if (resource.document_id) {
    try {
      await ragApi.remove(resource.document_id)
    } catch {
      /* ignore */
    }
  }
}

/**
 * Returns a viewable URL (presigned S3 URL or revocable Blob URL) for the
 * in-app PDF reader modal.
 */
export async function resolveLibraryFileUrl(
  resource: LibraryResourceRecord,
): Promise<{ url: string; revoke: boolean } | null> {
  if (resource.storage_mode === 's3' && !resource.id.startsWith('seed-')) {
    try {
      const resp = await authFetch('/api/storage/presign-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ s3_key: resource.s3_key }),
      })
      if (resp.ok) {
        const data = (await resp.json()) as { download_url?: string }
        if (data.download_url) return { url: data.download_url, revoke: false }
      }
    } catch {
      /* fall back to cached download_url or local blob */
    }
  }
  if (resource.download_url) {
    return { url: resource.download_url, revoke: false }
  }
  const blob = await readBlob(resource.s3_key)
  if (blob) {
    return { url: URL.createObjectURL(blob), revoke: true }
  }
  if (resource.document_id) {
    // Attempt authenticated fetch if backend exposes a download route.
    try {
      const resp = await authFetch(`/api/documents/${resource.document_id}/download`)
      if (resp.ok) {
        const remoteBlob = await resp.blob()
        return { url: URL.createObjectURL(remoteBlob), revoke: true }
      }
    } catch {
      /* no download route available */
    }
  }
  return null
}

export async function downloadLibraryResource(resource: LibraryResourceRecord): Promise<void> {
  const resolved = await resolveLibraryFileUrl(resource)
  if (!resolved) {
    throw new Error('This file is not stored locally for download yet. Connect S3 presigned URLs or re-upload.')
  }
  if (!resolved.revoke) {
    window.open(resolved.url, '_blank', 'noopener,noreferrer')
    return
  }
  const anchor = document.createElement('a')
  anchor.href = resolved.url
  anchor.download = resource.filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(resolved.url), 1000)
}
