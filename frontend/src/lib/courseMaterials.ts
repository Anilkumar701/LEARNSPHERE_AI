import { getToken } from '../api/client'
import { ragApi } from '../api/services'
import type { Branch, CourseMaterialRecord } from '../types'

const STORAGE_KEY = 'learnsphere_course_materials_v1'
const DB_NAME = 'learnsphere_material_blobs_v1'
const STORE_NAME = 'files'

export const MATERIALS_UPDATED_EVENT = 'learnsphere:materials-updated'

export const MAX_MATERIAL_BYTES = 50 * 1024 * 1024 // 50 MB
export const ALLOWED_MATERIAL_EXTS = ['.pdf', '.doc', '.docx', '.ppt', '.pptx']

const AMPLIFY_BACKEND_URL = (import.meta.env.VITE_AMPLIFY_BACKEND_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const AMPLIFY_PUBLISHABLE_KEY = (import.meta.env.VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY as string | undefined) ?? ''

function sanitizeSegment(value: string, fallback: string): string {
  const cleaned = value
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return cleaned && !cleaned.includes('..') ? cleaned : fallback
}

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop()?.trim() ?? 'material.pdf'
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, '_')
  return cleaned.includes('..') ? cleaned.replace(/\.\.+/g, '.') : cleaned
}

/**
 * Computes the canonical S3 object key:
 *   materials/{branch}/{courseId}/{topicId}/{filename}
 */
export function buildMaterialS3Key(params: {
  branch: Branch
  courseId: string | number
  topicId: string | number
  filename: string
}): string {
  const courseSeg = sanitizeSegment(String(params.courseId), 'general')
  const topicSeg = sanitizeSegment(String(params.topicId), 'overview')
  const safeFile = sanitizeFilename(params.filename)
  return `materials/${params.branch}/${courseSeg}/${topicSeg}/${safeFile}`
}

export function validateMaterialFile(file: File): string | null {
  const lower = file.name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const ext = dot >= 0 ? lower.slice(dot) : ''
  if (!ALLOWED_MATERIAL_EXTS.includes(ext)) {
    return `Unsupported file type (${ext || 'unknown'}). Upload PDF, DOC, DOCX, PPT, or PPTX files.`
  }
  if (file.size <= 0) return 'Selected file is empty.'
  if (file.size > MAX_MATERIAL_BYTES) return 'File exceeds the 50 MB upload limit.'
  return null
}

export function detectFileType(file: File): string {
  const ext = file.name.split('.').pop()?.toUpperCase()
  if (ext && ['PDF', 'DOC', 'DOCX', 'PPT', 'PPTX'].includes(ext)) return ext
  return file.type || 'FILE'
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// ---------------------------------------------------------------------------
// Local persistence (IndexedDB for file blobs + localStorage for metadata)
// Used when S3 presign / Amplify Data API URLs are not yet connected.
// ---------------------------------------------------------------------------

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open local file store.'))
  })
}

async function saveLocalBlob(key: string, file: File): Promise<void> {
  try {
    const db = await openBlobDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(file, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Could not save file blob.'))
    })
    db.close()
  } catch {
    /* IndexedDB unavailable in restricted browsing modes */
  }
}

async function readLocalBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openBlobDb()
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null)
      req.onerror = () => reject(req.error ?? new Error('Could not read file blob.'))
    })
    db.close()
    return blob
  } catch {
    return null
  }
}

async function deleteLocalBlob(key: string): Promise<void> {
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

function readLocalMetadata(): CourseMaterialRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as CourseMaterialRecord[]) : []
  } catch {
    return []
  }
}

function writeLocalMetadata(records: CourseMaterialRecord[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records))
  } catch {
    /* ignore quota errors */
  }
  window.dispatchEvent(new CustomEvent(MATERIALS_UPDATED_EVENT))
}

function dataApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (AMPLIFY_PUBLISHABLE_KEY) headers.apikey = AMPLIFY_PUBLISHABLE_KEY
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

// ---------------------------------------------------------------------------
// Direct S3 upload with real XHR progress tracking
// ---------------------------------------------------------------------------

function putFileWithProgress(
  uploadUrl: string,
  file: File,
  contentType: string,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl, true)
    xhr.setRequestHeader('Content-Type', contentType || 'application/octet-stream')
    xhr.setRequestHeader('x-amz-server-side-encryption', 'AES256')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 95)))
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

async function tryPresignedS3Upload(
  s3Key: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<string | null> {
  const token = getToken()
  try {
    const resp = await fetch('/api/storage/presign-upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        s3_key: s3Key,
        content_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
      }),
    })
    if (resp.status === 404 || resp.status === 405) return null
    if (!resp.ok) return null
    const data = (await resp.json()) as { upload_url?: string; download_url?: string }
    if (!data.upload_url) return null
    await putFileWithProgress(data.upload_url, file, file.type, onProgress)
    return data.download_url ?? null
  } catch {
    return null
  }
}

async function trySaveToAmplifyDataApi(record: CourseMaterialRecord): Promise<CourseMaterialRecord | null> {
  if (!AMPLIFY_BACKEND_URL || !AMPLIFY_PUBLISHABLE_KEY) return null
  try {
    const resp = await fetch(`${AMPLIFY_BACKEND_URL}/rest/course_materials`, {
      method: 'POST',
      headers: { ...dataApiHeaders(), Prefer: 'return=representation' },
      body: JSON.stringify({
        course_id: record.course_id,
        topic_id: record.topic_id,
        teacher_id: record.teacher_id,
        title: record.title,
        branch: record.branch,
        semester: record.semester,
        subject: record.subject,
        s3_key: record.s3_key,
        file_type: record.file_type,
      }),
    })
    if (!resp.ok) return null
    const rows = (await resp.json()) as Array<Record<string, unknown>>
    const first = Array.isArray(rows) ? rows[0] : undefined
    if (first && typeof first.id === 'string') {
      return { ...record, id: first.id, created_at: String(first.created_at ?? record.created_at) }
    }
    return record
  } catch {
    return null
  }
}

export interface UploadMaterialInput {
  file: File
  courseId: string | number
  topicId: string | number
  teacherId: string
  title: string
  branch: Branch
  semester: number
  scheme?: string
  subject: string
  topicTitle: string
  onProgress?: (percent: number, stage: string) => void
}

/**
 * Uploads a course/topic material to `materials/{branch}/{courseId}/{topicId}/{filename}`:
 *  - Uses presigned S3 PUT when `/api/storage/presign-upload` is available.
 *  - Also indexes PDFs via `/api/documents` so Student "Ask AI Tutor" works immediately.
 *  - Persists metadata to Amplify Data API `public.course_materials` when configured,
 *    mirroring locally so Student Course View reflects uploads instantaneously.
 */
export async function uploadCourseMaterial(input: UploadMaterialInput): Promise<CourseMaterialRecord> {
  const err = validateMaterialFile(input.file)
  if (err) throw new Error(err)

  const courseIdStr = String(input.courseId)
  const topicIdStr = String(input.topicId || 'overview')
  const s3Key = buildMaterialS3Key({
    branch: input.branch,
    courseId: courseIdStr,
    topicId: topicIdStr,
    filename: input.file.name,
  })

  input.onProgress?.(10, 'Preparing upload…')

  let storageMode: 's3' | 'local' = 'local'
  let downloadUrl: string | null = await tryPresignedS3Upload(s3Key, input.file, (pct) => {
    input.onProgress?.(pct, 'Uploading to S3…')
  })

  if (downloadUrl !== null) {
    storageMode = 's3'
  } else {
    // Store blob locally so one-click Download works immediately even before S3 integration is attached.
    input.onProgress?.(35, 'Saving file to local storage…')
    await saveLocalBlob(s3Key, input.file)
    input.onProgress?.(60, 'File stored…')
  }

  // Index PDF page-by-page into PostgreSQL `public.pdf_chunks` when inline size allows.
  let documentId: number | null = null
  const isPdf = input.file.name.toLowerCase().endsWith('.pdf')
  if (isPdf && input.file.size <= 4.2 * 1024 * 1024) {
    try {
      input.onProgress?.(72, 'Indexing PDF pages into pdf_chunks…')
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result ?? ''))
        reader.onerror = () => reject(new Error('read failed'))
        reader.readAsDataURL(input.file)
      })
      const token = getToken()
      await fetch('/api/documents/index-chunks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          source_key: s3Key,
          source_type: 'course',
          title: input.title.trim() || input.file.name.replace(/\.pdf$/i, ''),
          branch: input.branch,
          semester: input.semester,
          subject: input.subject.trim(),
          pdf_base64: b64,
        }),
      })
    } catch {
      /* non-fatal */
    }
  }
  const numericCourseId = Number(courseIdStr)
  if (isPdf && Number.isFinite(numericCourseId) && numericCourseId > 0) {
    try {
      input.onProgress?.(82, 'Attaching PDF to course…')
      const form = new FormData()
      form.append('file', input.file)
      form.append('title', input.title.trim() || input.file.name.replace(/\.pdf$/i, ''))
      form.append('subject', input.subject.trim())
      form.append('course_id', String(numericCourseId))
      const doc = await ragApi.upload(form)
      documentId = doc.id
    } catch {
      /* Non-fatal: material record is still saved and downloadable */
    }
  }

  input.onProgress?.(90, 'Saving material metadata…')
  const draft: CourseMaterialRecord = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `mat-${Date.now()}`,
    course_id: courseIdStr,
    topic_id: topicIdStr,
    teacher_id: input.teacherId,
    title: input.title.trim() || input.file.name,
    branch: input.branch,
    semester: input.semester,
    scheme: input.scheme?.trim() || null,
    subject: input.subject.trim(),
    topic_title: input.topicTitle.trim(),
    s3_key: s3Key,
    file_type: detectFileType(input.file),
    filename: sanitizeFilename(input.file.name),
    size_bytes: input.file.size,
    document_id: documentId,
    download_url: downloadUrl,
    storage_mode: storageMode,
    created_at: new Date().toISOString(),
  }

  const remote = await trySaveToAmplifyDataApi(draft)
  const finalRecord = remote ?? draft

  const existing = readLocalMetadata().filter((item) => item.s3_key !== finalRecord.s3_key)
  writeLocalMetadata([finalRecord, ...existing])

  input.onProgress?.(100, 'Upload complete')
  return finalRecord
}

export function listCourseMaterials(courseId: string | number): CourseMaterialRecord[] {
  const id = String(courseId)
  return readLocalMetadata()
    .filter((item) => item.course_id === id)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
}

export function listTopicMaterials(courseId: string | number, topicId: string | number): CourseMaterialRecord[] {
  const cid = String(courseId)
  const tid = String(topicId)
  return readLocalMetadata()
    .filter((item) => item.course_id === cid && item.topic_id === tid)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
}

export async function downloadCourseMaterial(material: CourseMaterialRecord): Promise<void> {
  if (material.download_url) {
    window.open(material.download_url, '_blank', 'noopener,noreferrer')
    return
  }
  const blob = await readLocalBlob(material.s3_key)
  if (!blob) {
    throw new Error('This file is not stored locally in this browser yet. Re-upload or connect S3 presigned URLs.')
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = material.filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function deleteCourseMaterial(material: CourseMaterialRecord): Promise<void> {
  if (AMPLIFY_BACKEND_URL && AMPLIFY_PUBLISHABLE_KEY) {
    try {
      await fetch(`${AMPLIFY_BACKEND_URL}/rest/course_materials?id=eq.${encodeURIComponent(material.id)}`, {
        method: 'DELETE',
        headers: dataApiHeaders(),
      })
    } catch {
      /* ignore remote failure when running offline */
    }
  }
  await deleteLocalBlob(material.s3_key)
  const next = readLocalMetadata().filter((item) => item.id !== material.id)
  writeLocalMetadata(next)
}
