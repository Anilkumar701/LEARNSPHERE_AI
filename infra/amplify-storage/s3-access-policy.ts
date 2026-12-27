/**
 * Server-side S3 access policy & presigned URL helpers for AWS Amplify Gen 3.
 *
 * Amplify Gen 3 has no built-in storage CLI commands; connect an existing bucket:
 *   aws amplifygen3 integration connect s3 --name platform_storage --id <bucket> --env preview
 *
 * That integration injects BUCKET_NAME and BUCKET_REGION into server-side runtime
 * only. Never expose these variables or AWS credentials to browser code (VITE_*).
 *
 * Enforced path layouts:
 *   - Course materials:  materials/{branch}/{courseId}/{topicId}/{filename}
 *       Upload/Delete: active teachers & admins
 *       Read:          active authenticated users
 *   - Student uploads:   student-uploads/{branch}/{userId}/{filename}
 *       Upload/Delete: active students (own userId prefix only) or active admins
 *       Read:          active authenticated users
 *
 * Required server dependencies:
 *   npm add @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
 */

export const ALLOWED_BRANCHES = [
  'CSE',
  'ISE',
  'ECE',
  'EEE',
  'AIML',
  'Mechanical',
  'Civil',
  'Common',
] as const

export type Branch = (typeof ALLOWED_BRANCHES)[number]
export type Role = 'student' | 'teacher' | 'admin'
export type ProfileStatus = 'pending_approval' | 'active' | 'rejected'

export interface VerifiedCaller {
  userId: string
  role: Role
  status: ProfileStatus
  branch: Branch
}

const SEGMENT_RE = /^[A-Za-z0-9._-]+$/
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.ppt',
  '.pptx',
  '.doc',
  '.docx',
  '.txt',
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
])

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024 // 50 MB via presigned PUT
export const PRESIGN_EXPIRES_SECONDS = 300 // 5 minutes

export function assertActive(caller: VerifiedCaller): void {
  if (caller.status !== 'active') {
    throw new Error('Forbidden: account is not active (pending_approval or rejected).')
  }
}

function sanitizeSegment(value: string, label: string): string {
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes('..') || !SEGMENT_RE.test(trimmed)) {
    throw new Error(`Invalid ${label}: contains forbidden path characters.`)
  }
  return trimmed
}

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop()?.trim() ?? ''
  if (!base || base.includes('..')) {
    throw new Error('Invalid filename.')
  }
  const safe = base.replace(/[^A-Za-z0-9._-]/g, '_')
  const dot = safe.lastIndexOf('.')
  const ext = dot >= 0 ? safe.slice(dot).toLowerCase() : ''
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension: ${ext || '(none)'}`)
  }
  return safe
}

function assertBranch(branch: string): Branch {
  if (!(ALLOWED_BRANCHES as readonly string[]).includes(branch)) {
    throw new Error(`Invalid branch: ${branch}`)
  }
  return branch as Branch
}

/**
 * Builds `materials/{branch}/{courseId}/{topicId}/{filename}`.
 */
export function buildMaterialKey(
  branch: string,
  courseId: string,
  topicId: string,
  filename: string,
): string {
  const b = assertBranch(branch)
  const c = sanitizeSegment(courseId, 'courseId')
  const t = sanitizeSegment(topicId, 'topicId')
  const f = sanitizeFilename(filename)
  return `materials/${b}/${c}/${t}/${f}`
}

/**
 * Builds `student-uploads/{branch}/{userId}/{filename}`.
 */
export function buildStudentUploadKey(
  branch: string,
  userId: string,
  filename: string,
): string {
  const b = assertBranch(branch)
  const u = sanitizeSegment(userId, 'userId')
  const f = sanitizeFilename(filename)
  return `student-uploads/${b}/${u}/${f}`
}

export function canReadKey(caller: VerifiedCaller, key: string): boolean {
  if (caller.status !== 'active') return false
  if (key.includes('..') || key.includes('\\')) return false
  return key.startsWith('materials/') || key.startsWith('student-uploads/')
}

export function canUploadMaterial(caller: VerifiedCaller): boolean {
  return caller.status === 'active' && (caller.role === 'teacher' || caller.role === 'admin')
}

export function canUploadStudentFile(caller: VerifiedCaller, targetUserId: string): boolean {
  if (caller.status !== 'active') return false
  if (caller.role === 'admin') return true
  return caller.role === 'student' && caller.userId === targetUserId
}

export function canDeleteKey(caller: VerifiedCaller, key: string): boolean {
  if (caller.status !== 'active') return false
  if (caller.role === 'admin') return true
  if (key.includes('..') || key.includes('\\')) return false

  if (key.startsWith('materials/')) {
    return caller.role === 'teacher'
  }
  if (key.startsWith('student-uploads/')) {
    // Expect: student-uploads/{branch}/{userId}/{filename}
    const parts = key.split('/')
    return parts.length >= 4 && caller.role === 'student' && parts[2] === caller.userId
  }
  return false
}

export function authorizeMaterialUpload(
  caller: VerifiedCaller,
  params: { branch: string; courseId: string; topicId: string; filename: string; sizeBytes: number },
): string {
  assertActive(caller)
  if (!canUploadMaterial(caller)) {
    throw new Error('Forbidden: only active teachers or admins may upload course materials.')
  }
  if (params.sizeBytes <= 0 || params.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error(`File size must be between 1 byte and ${MAX_UPLOAD_BYTES} bytes.`)
  }
  return buildMaterialKey(params.branch, params.courseId, params.topicId, params.filename)
}

export function authorizeStudentUpload(
  caller: VerifiedCaller,
  params: { branch: string; targetUserId: string; filename: string; sizeBytes: number },
): string {
  assertActive(caller)
  if (!canUploadStudentFile(caller, params.targetUserId)) {
    throw new Error('Forbidden: students may only upload under their own userId prefix.')
  }
  if (params.sizeBytes <= 0 || params.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error(`File size must be between 1 byte and ${MAX_UPLOAD_BYTES} bytes.`)
  }
  return buildStudentUploadKey(params.branch, params.targetUserId, params.filename)
}
