import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  confirmForgotPasswordViaCognito,
  confirmSignupViaCognito,
  createAdminUser,
  createCaptchaTicket,
  createNotification,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  deleteLibraryResourceFromDb,
  deleteProfileById,
  emptyStudentAnalytics,
  extractBearerToken,
  fetchPdfChunksFromDb,
  forgotPasswordViaCognito,
  getAdminDbClient,
  getAdminStats,
  getCurrentUserFromRequest,
  getDatabaseStatus,
  getPublicAuthConfig,
  getS3Config,
  listAllProfiles,
  listLibraryResourcesFromDb,
  listNotificationsForUser,
  listPendingProfiles,
  loginViaCognito,
  markAllNotificationsRead,
  markNotificationRead,
  patchProfileById,
  queryAmplifyRest,
  resendCodeViaCognito,
  saveLibraryResourceToDb,
  savePdfChunksToDb,
  signupViaCognito,
  updateLibraryResourceVerifyInDb,
} from './amplifyApi.mjs'
import {
  TutorApiError,
  answerQuestionWithFreeModel,
  extractPdfPages,
  fetchPdfFromS3,
  generateQuizQuestionsWithFreeModel,
  getCacheStats,
  getFreeModelConfig,
  validateS3Key,
} from './freemodelTutor.mjs'
import { CURATED_TRACKS, findCuratedByKeyOrSlug, getCatalogManifest } from './catalogSeedData.mjs'
import {
  autoSeedCatalogOnBoot,
  getDiscoveryCatalog,
  getDiscoveryMaterial,
  getDiscoveryTrackById,
  searchDiscoveryVideo,
} from './discoveryCatalog.mjs'
import {
  buildStudentAnalytics,
  buildTeacherAnalytics,
  getCourseDetailEnriched,
  listCoursesEnriched,
  recordStudyHeartbeat,
} from './curriculumAnalytics.mjs'
import {
  addSupportTicketMessage,
  answerHelpdeskQuestion,
  createSupportTicket,
  draftAdminTicketReply,
  getSupportTicketDetail,
  listSupportTickets,
  updateSupportTicket,
} from './helpdesk.mjs'
import { SEEDED_MATERIALS, findSeededByKeyOrSlug } from './seedData.mjs'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist')

function loadLocalEnvFiles() {
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.join(ROOT_DIR, filename)
    if (!fs.existsSync(filePath)) continue
    try {
      const content = fs.readFileSync(filePath, 'utf8')
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line || line.startsWith('#')) continue
        const eq = line.indexOf('=')
        if (eq <= 0) continue
        const key = line.slice(0, eq).trim()
        if (!key || process.env[key]?.trim()) continue
        let value = line.slice(eq + 1).trim()
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1).trim()
        }
        if (key === 'FREEMODEL_API_KEY') value = value.replace(/^Bearer\s+/i, '').trim()
        if (value) process.env[key] = value
      }
    } catch {
      /* ignore */
    }
  }
}

function hydrateMissingAmplifyVars() {
  if (process.env.AMPLIFY_APP_NAME) return
  const envName = process.env.AMPLIFY_ENVIRONMENT_NAME || 'preview'
  for (const key of ['FREEMODEL_BASE_URL', 'FREEMODEL_MODEL', 'FREEMODEL_API_KEY']) {
    if (process.env[key]?.trim()) continue
    try {
      const value = execFileSync(
        'aws',
        ['--no-cli-pager', 'amplifygen3', 'var', 'get', key, '-e', envName],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 },
      ).trim()
      if (value && !/^\*+$/.test(value)) process.env[key] = value
    } catch {
      /* ignore */
    }
  }
}

loadLocalEnvFiles()
hydrateMissingAmplifyVars()

const HOST = process.env.HOST || '0.0.0.0'
const PORT = Number(process.env.PORT || 8787)
const MAX_BODY_BYTES = 6 * 1024 * 1024

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    ...extraHeaders,
  })
  res.end(JSON.stringify(payload))
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new TutorApiError(413, 'Request exceeds the 6 MB limit. Attach a smaller PDF or use S3 storage.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (!raw.trim()) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch {
        reject(new TutorApiError(400, 'Invalid JSON body.'))
      }
    })
    req.on('error', reject)
  })
}

async function resolvePdfOrChunks(body, token) {
  const rawKey = typeof body.s3_key === 'string' && body.s3_key.trim() ? body.s3_key.trim() : ''
  const rawTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : ''

  // Check pre-seeded core notes and 18 curated course tracks first (0 S3/DB latency).
  const seeded = findSeededByKeyOrSlug(rawKey) || findSeededByKeyOrSlug(rawTitle)
  if (seeded) {
    return {
      pages: seeded.pages.map((p) => ({ page: p.page, text: `${p.heading}: ${p.text}` })),
      pdfBuffer: null,
      resourceId: seeded.s3_key,
    }
  }
  const curated = findCuratedByKeyOrSlug(rawKey) || findCuratedByKeyOrSlug(rawTitle)
  if (curated) {
    return {
      pages: curated.pages.map((p) => ({ page: p.page, text: `${p.heading}: ${p.text}` })),
      pdfBuffer: null,
      resourceId: `materials/${curated.primary_branch}/${curated.slug}/notes/${curated.filename}`,
    }
  }

  if (rawKey) {
    const chunks = await fetchPdfChunksFromDb(rawKey)
    if (chunks.length > 0) {
      return { pages: chunks, pdfBuffer: null, resourceId: rawKey }
    }
    if (getS3Config().configured) {
      return { pages: null, pdfBuffer: await fetchPdfFromS3(rawKey), resourceId: rawKey }
    }
  }
  if (typeof body.pdf_base64 === 'string' && body.pdf_base64.trim()) {
    const buf = Buffer.from(body.pdf_base64.replace(/^data:application\/pdf;base64,/, ''), 'base64')
    return { pages: null, pdfBuffer: buf, resourceId: rawKey || rawTitle || 'inline-pdf' }
  }
  if (rawKey) {
    return { pages: null, pdfBuffer: await fetchPdfFromS3(rawKey), resourceId: rawKey }
  }
  throw new TutorApiError(400, 'Select a PDF from Course Materials / Digital Library or attach a PDF file.')
}

function handleError(res, err, contextLabel) {
  if (err instanceof TutorApiError) {
    const headers = err.retryAfterSeconds ? { 'Retry-After': String(err.retryAfterSeconds) } : {}
    return sendJson(
      res,
      err.status,
      {
        error: err.message,
        detail: err.message,
        code: err.code,
        upstream_status: err.upstreamStatus,
        retry_after_seconds: err.retryAfterSeconds,
      },
      headers,
    )
  }
  console.error(`[${contextLabel}] unexpected error:`, err)
  return sendJson(res, 500, {
    error: `An unexpected server error occurred in ${contextLabel}.`,
    detail: `An unexpected server error occurred in ${contextLabel}.`,
    code: 'internal_error',
  })
}

function serveStaticSpa(pathname, res) {
  if (!fs.existsSync(DIST_DIR)) return sendJson(res, 404, { error: 'Frontend build not found' })
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let filePath = path.join(DIST_DIR, safePath)
  if (pathname === '/' || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html')
  }
  try {
    const ext = path.extname(filePath).toLowerCase()
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' })
    res.end(fs.readFileSync(filePath))
  } catch {
    sendJson(res, 404, { error: 'Not found', path: pathname })
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    const pathname = url.pathname
    const method = req.method || 'GET'
    const token = extractBearerToken(req)

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
      })
      res.end()
      return
    }

    if (!pathname.startsWith('/api')) {
      if (pathname === '/favicon.ico') {
        const favSvg = path.join(DIST_DIR, 'favicon.svg')
        if (fs.existsSync(favSvg)) {
          res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' })
          res.end(fs.readFileSync(favSvg))
          return
        }
        res.writeHead(204)
        res.end()
        return
      }
      return serveStaticSpa(pathname, res)
    }

    // -----------------------------------------------------------------------
    // 1. Health & Status
    // -----------------------------------------------------------------------
    if (
      method === 'GET' &&
      (pathname === '/api/health' || pathname === '/api/status' || pathname === '/api/tutor/health')
    ) {
      const cfg = getFreeModelConfig()
      const s3Cfg = getS3Config()
      return sendJson(res, 200, {
        status: 'ok',
        provider: 'freemodel',
        configured: cfg.configured,
        missing_vars: cfg.missing,
        base_url_configured: Boolean(cfg.baseUrl),
        model: cfg.model || null,
        s3_configured: s3Cfg.configured,
        s3_bucket: s3Cfg.bucket || null,
        s3_region: s3Cfg.region,
        s3_missing_vars: s3Cfg.missing,
        database: getDatabaseStatus(),
        seeded_materials: SEEDED_MATERIALS.length,
        curated_tracks: CURATED_TRACKS.length,
        cache: getCacheStats(),
      })
    }

    if (method === 'GET' && pathname === '/api/catalog/tracks') {
      const tracks = getCatalogManifest()
      return sendJson(res, 200, { count: tracks.length, tracks })
    }

    if (method === 'GET' && pathname === '/api/seed/materials') {
      return sendJson(res, 200, {
        count: SEEDED_MATERIALS.length,
        materials: SEEDED_MATERIALS.map(({ pages, ...meta }) => ({
          ...meta,
          page_count: pages.length,
        })),
      })
    }

    if (method === 'GET' && pathname === '/api/health/ollama') {
      const cfg = getFreeModelConfig()
      return sendJson(res, 200, {
        provider: 'freemodel',
        reachable: cfg.configured,
        model: cfg.model || 'unset',
        model_available: cfg.configured,
        loaded_models: [],
        installed_models: cfg.model ? [cfg.model] : [],
      })
    }

    // -----------------------------------------------------------------------
    // 2. Auth Endpoints
    // -----------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/auth/config') {
      return sendJson(res, 200, getPublicAuthConfig())
    }
    if (method === 'POST' && pathname === '/api/auth/captcha/verify') {
      return sendJson(res, 200, createCaptchaTicket())
    }
    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req)
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      if (!email || !password) {
        return sendJson(res, 400, { detail: 'Email and password are required.', error: 'Email and password are required.' })
      }
      const result = await loginViaCognito(email, password)
      if (!result.ok) return sendJson(res, result.status, { detail: result.error, error: result.error })
      return sendJson(res, 200, result.data)
    }
    if (method === 'POST' && pathname === '/api/auth/signup') {
      const body = await readJsonBody(req)
      const email = String(body.email || '').trim().toLowerCase()
      const full_name = String(body.full_name || '').trim()
      const password = String(body.password || '')
      const role = ['student', 'teacher', 'admin'].includes(body.role) ? body.role : 'student'
      const institution_id = body.institution_id ? String(body.institution_id).trim() : null
      if (!email || !full_name || password.length < 8) {
        return sendJson(res, 400, { detail: 'Valid name, email, and 8+ character password are required.' })
      }
      if (role !== 'student' && !institution_id) {
        return sendJson(res, 400, { detail: 'Employee / Faculty ID is required for Teacher and Admin accounts.' })
      }
      const result = await signupViaCognito({
        email,
        password,
        full_name,
        role,
        institution_id,
        captcha_ticket: body.captcha_ticket || '',
      })
      if (!result.ok) return sendJson(res, result.status, { detail: result.error, error: result.error })
      if (role === 'teacher' || role === 'admin') {
        void createNotification({
          recipientRole: 'admin',
          senderName: full_name,
          senderRole: role,
          title: `New ${role} approval request`,
          message: `${full_name} (${email}) requested ${role} access (ID: ${institution_id || 'pending'}).`,
          link: '/admin/approvals',
        })
      }
      return sendJson(res, 201, result.data)
    }
    if (method === 'POST' && pathname === '/api/auth/confirm-signup') {
      const body = await readJsonBody(req)
      const result = await confirmSignupViaCognito(
        String(body.email || '').trim().toLowerCase(),
        String(body.code || '').trim(),
      )
      if (!result.ok) return sendJson(res, result.status, { detail: result.error, error: result.error })
      return sendJson(res, 200, result.data)
    }
    if (method === 'POST' && pathname === '/api/auth/resend-code') {
      const body = await readJsonBody(req)
      const result = await resendCodeViaCognito(String(body.email || '').trim().toLowerCase())
      if (!result.ok) return sendJson(res, result.status, { detail: result.error, error: result.error })
      return sendJson(res, 200, result.data)
    }
    if (method === 'POST' && pathname === '/api/auth/forgot-password') {
      const body = await readJsonBody(req)
      const result = await forgotPasswordViaCognito(String(body.email || '').trim().toLowerCase())
      if (!result.ok) return sendJson(res, result.status, { detail: result.error, error: result.error })
      return sendJson(res, 200, result.data)
    }
    if (method === 'POST' && pathname === '/api/auth/confirm-forgot-password') {
      const body = await readJsonBody(req)
      const result = await confirmForgotPasswordViaCognito(
        String(body.email || '').trim().toLowerCase(),
        String(body.code || '').trim(),
        String(body.new_password || ''),
      )
      if (!result.ok) return sendJson(res, result.status, { detail: result.error, error: result.error })
      return sendJson(res, 200, result.data)
    }
    if (method === 'GET' && pathname === '/api/auth/me') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.', error: 'Authentication required.' })
      return sendJson(res, 200, user)
    }

    // -----------------------------------------------------------------------
    // 3. Admin Endpoints (`/admin/users`, `/admin/approvals`, `/admin/health`)
    // -----------------------------------------------------------------------
    if (pathname === '/api/admin/users' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required. Sign in again to refresh your Cognito session.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const listRes = await listAllProfiles()
      if (!listRes.ok) return sendJson(res, listRes.status, { detail: listRes.error, error: listRes.error })
      return sendJson(res, 200, listRes.data)
    }
    if (pathname === '/api/admin/users' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const body = await readJsonBody(req)
      const created = await createAdminUser(body)
      if (!created.ok) return sendJson(res, created.status, { detail: created.error, error: created.error })
      return sendJson(res, 201, created.data)
    }
    const adminUserMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/)
    if (adminUserMatch && method === 'PATCH') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const body = await readJsonBody(req)
      const patch = {}
      if (typeof body.full_name === 'string' && body.full_name.trim()) patch.full_name = body.full_name.trim()
      if (['student', 'teacher', 'admin'].includes(body.role)) patch.role = body.role
      if (typeof body.is_active === 'boolean') patch.status = body.is_active ? 'active' : 'rejected'
      if (['active', 'pending_approval', 'rejected'].includes(body.status)) patch.status = body.status
      const targetId = decodeURIComponent(adminUserMatch[1])
      const updated = await patchProfileById(targetId, patch)
      if (!updated.ok) return sendJson(res, updated.status, { detail: updated.error, error: updated.error })
      if (patch.role || patch.status) {
        void createNotification({
          recipientId: targetId,
          recipientRole: patch.role || updated.data?.role || 'student',
          senderName: user.full_name,
          senderRole: 'admin',
          title: 'Account updated by Admin',
          message: `Your account now has role "${updated.data?.role}" and status "${updated.data?.status}".`,
          link: updated.data?.role === 'admin' ? '/admin' : updated.data?.role === 'teacher' ? '/teacher' : '/student',
        })
      }
      return sendJson(res, 200, updated.data)
    }
    if (adminUserMatch && method === 'DELETE') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const targetId = decodeURIComponent(adminUserMatch[1])
      const deleted = await deleteProfileById(targetId)
      if (!deleted.ok) return sendJson(res, deleted.status, { detail: deleted.error, error: deleted.error })
      res.writeHead(204)
      res.end()
      return
    }

    if (pathname === '/api/admin/approvals' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const pendingRes = await listPendingProfiles()
      if (!pendingRes.ok) return sendJson(res, pendingRes.status, { detail: pendingRes.error, error: pendingRes.error })
      return sendJson(res, 200, pendingRes.data)
    }
    const approvalMatch = pathname.match(/^\/api\/admin\/approvals\/([^/]+)\/(approve|reject)$/)
    if (approvalMatch && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const [, rawId, action] = approvalMatch
      const targetId = decodeURIComponent(rawId)
      const nextStatus = action === 'approve' ? 'active' : 'rejected'
      const updated = await patchProfileById(targetId, { status: nextStatus })
      if (!updated.ok) return sendJson(res, updated.status, { detail: updated.error, error: updated.error })
      void createNotification({
        recipientId: targetId,
        recipientRole: updated.data?.role || 'teacher',
        senderName: user.full_name,
        senderRole: 'admin',
        title: action === 'approve' ? 'Role request approved!' : 'Role request rejected',
        message:
          action === 'approve'
            ? `Your ${updated.data?.role} account is now active. You have full access to your dashboard.`
            : 'Your role verification request was rejected by an administrator.',
        link: updated.data?.role === 'admin' ? '/admin' : '/teacher',
      })
      return sendJson(res, 200, {
        user: updated.data,
        message: action === 'approve' ? 'Account approved and activated.' : 'Account rejected.',
      })
    }
    if (pathname === '/api/admin/health' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'admin' || user.status !== 'active') return sendJson(res, 403, { detail: 'Active admin required.' })
      const cfg = getFreeModelConfig()
      const s3Cfg = getS3Config()
      const stats = await getAdminStats()
      return sendJson(res, 200, {
        ...stats,
        database: getDatabaseStatus().host_configured ? 'postgresql (amplify)' : 'unconfigured',
        storage: s3Cfg.configured ? `s3 (${s3Cfg.bucket})` : 'unconfigured',
        ollama: {
          provider: 'freemodel',
          reachable: cfg.configured,
          model: cfg.model || 'unset',
          model_available: cfg.configured,
          loaded_models: [],
          installed_models: cfg.model ? [cfg.model] : [],
        },
      })
    }

    // -----------------------------------------------------------------------
    // 3b. Cross-Role Notifications (`/api/notifications`)
    // -----------------------------------------------------------------------
    if (pathname === '/api/notifications' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const resData = await listNotificationsForUser(user)
      return sendJson(res, 200, resData)
    }
    if (pathname === '/api/notifications/read-all' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      await markAllNotificationsRead(user)
      return sendJson(res, 200, { ok: true })
    }
    const notifReadMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/)
    if (notifReadMatch && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      await markNotificationRead(decodeURIComponent(notifReadMatch[1]), user)
      return sendJson(res, 200, { ok: true })
    }
    if (pathname === '/api/notifications' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const created = await createNotification({
        recipientId: body.recipient_id || null,
        recipientRole: body.recipient_role || 'all',
        senderName: user.full_name,
        senderRole: user.role,
        title: String(body.title || 'Update'),
        message: String(body.message || ''),
        link: body.link || null,
      })
      return sendJson(res, 201, { ok: true, notification: created })
    }

    // -----------------------------------------------------------------------
    // 3c. Permanent Digital Library & Archive (`/api/library/resources`)
    // -----------------------------------------------------------------------
    if (pathname === '/api/library/resources' && method === 'GET') {
      const resData = await listLibraryResourcesFromDb({
        academicYear: url.searchParams.get('academic_year') || '',
        branch: url.searchParams.get('branch') || '',
        category: url.searchParams.get('category') || '',
      })
      return sendJson(res, 200, { resources: resData.data })
    }
    if (pathname === '/api/library/resources' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const saved = await saveLibraryResourceToDb(user, body)
      if (!saved.ok) return sendJson(res, saved.status, { detail: saved.error, error: saved.error })
      // Automatic cross-role notification triggers
      if (user.role === 'student') {
        void createNotification({
          recipientRole: 'teacher',
          senderName: user.full_name,
          senderRole: 'student',
          title: 'New student study note uploaded',
          message: `${user.full_name} uploaded "${body.title}" (${body.branch} · ${body.academic_year || '2025-26'}) for verification.`,
          link: '/teacher/library',
        })
        void createNotification({
          recipientRole: 'admin',
          senderName: user.full_name,
          senderRole: 'student',
          title: 'Library upload awaiting review',
          message: `${user.full_name} shared "${body.title}" in Digital Library.`,
          link: '/admin/library',
        })
      } else {
        void createNotification({
          recipientRole: 'student',
          senderName: user.full_name,
          senderRole: user.role,
          title: 'New Faculty Verified PDF added',
          message: `${user.full_name} added "${body.title}" (${body.branch} · Sem ${body.semester || 1}).`,
          link: '/student/library',
        })
      }
      return sendJson(res, 201, { resource: saved.data })
    }
    const libResMatch = pathname.match(/^\/api\/library\/resources\/([^/]+)$/)
    if (libResMatch && method === 'PATCH') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'teacher' && user.role !== 'admin') {
        return sendJson(res, 403, { detail: 'Only teachers or admins can verify library resources.' })
      }
      const body = await readJsonBody(req)
      const updated = await updateLibraryResourceVerifyInDb(decodeURIComponent(libResMatch[1]), body.is_verified)
      if (!updated.ok) return sendJson(res, updated.status, { detail: updated.error })
      if (updated.data?.uploader_id && body.is_verified) {
        void createNotification({
          recipientId: updated.data.uploader_id,
          recipientRole: updated.data.uploader_role || 'student',
          senderName: user.full_name,
          senderRole: user.role,
          title: 'Your study note was Faculty Verified!',
          message: `"${updated.data.title}" is now badged as Faculty Verified in the Digital Library.`,
          link: '/student/library',
        })
      }
      return sendJson(res, 200, { resource: updated.data })
    }
    if (libResMatch && method === 'DELETE') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      await deleteLibraryResourceFromDb(decodeURIComponent(libResMatch[1]))
      res.writeHead(204)
      res.end()
      return
    }

    // -----------------------------------------------------------------------
    // 3d. Help Desk Agent, Feedback & Query Status (`/api/helpdesk/*`)
    // -----------------------------------------------------------------------
    if (pathname === '/api/helpdesk/ask' && method === 'POST') {
      const body = await readJsonBody(req)
      const result = await answerHelpdeskQuestion({ question: body.question })
      return sendJson(res, 200, result)
    }
    if (pathname === '/api/helpdesk/tickets' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const resData = await listSupportTickets(user, {
        scope: url.searchParams.get('scope') || 'mine',
        status: url.searchParams.get('status') || '',
        category: url.searchParams.get('category') || '',
        priority: url.searchParams.get('priority') || '',
        role: url.searchParams.get('role') || '',
        q: url.searchParams.get('q') || '',
      })
      return sendJson(res, 200, resData)
    }
    if (pathname === '/api/helpdesk/tickets' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const created = await createSupportTicket(user, body)
      if (!created.ok) return sendJson(res, created.status, { detail: created.error, error: created.error })
      return sendJson(res, 201, { ticket: created.data })
    }
    const hdDraftMatch = pathname.match(/^\/api\/helpdesk\/tickets\/([^/]+)\/draft-reply$/)
    if (hdDraftMatch && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if ((user.role !== 'admin' && user.role !== 'teacher') || user.status !== 'active') {
        return sendJson(res, 403, { detail: 'Only active admins or teachers can draft official replies.' })
      }
      const detail = await getSupportTicketDetail(user, decodeURIComponent(hdDraftMatch[1]))
      if (!detail.ok) return sendJson(res, detail.status, { detail: detail.error })
      const drafted = await draftAdminTicketReply({ ticket: detail.ticket, messages: detail.messages })
      return sendJson(res, 200, drafted)
    }
    const hdMsgMatch = pathname.match(/^\/api\/helpdesk\/tickets\/([^/]+)\/messages$/)
    if (hdMsgMatch && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const added = await addSupportTicketMessage(user, decodeURIComponent(hdMsgMatch[1]), body)
      if (!added.ok) return sendJson(res, added.status, { detail: added.error, error: added.error })
      return sendJson(res, 201, { message: added.message })
    }
    const hdTicketMatch = pathname.match(/^\/api\/helpdesk\/tickets\/([^/]+)$/)
    if (hdTicketMatch && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const detail = await getSupportTicketDetail(user, decodeURIComponent(hdTicketMatch[1]))
      if (!detail.ok) return sendJson(res, detail.status, { detail: detail.error })
      return sendJson(res, 200, detail)
    }
    if (hdTicketMatch && method === 'PATCH') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const updated = await updateSupportTicket(user, decodeURIComponent(hdTicketMatch[1]), body)
      if (!updated.ok) return sendJson(res, updated.status, { detail: updated.error })
      return sendJson(res, 200, { ticket: updated.ticket })
    }

    // -----------------------------------------------------------------------
    // 4. Storage Presign & PDF Chunk Indexing
    // -----------------------------------------------------------------------
    if (pathname === '/api/storage/presign-upload' && method === 'POST') {
      const s3Cfg = getS3Config()
      if (!s3Cfg.configured) {
        return sendJson(res, 503, {
          error: `S3 storage is not configured on this server. Missing: ${s3Cfg.missing.join(', ')}. Connect an S3 integration via aws amplifygen3 integration connect s3.`,
          missing_vars: s3Cfg.missing,
          code: 's3_not_configured',
        })
      }
      const body = await readJsonBody(req)
      const safeKey = validateS3Key(body.s3_key)
      try {
        const signed = await createPresignedUploadUrl(safeKey, body.content_type || 'application/octet-stream')
        return sendJson(res, 200, signed)
      } catch (err) {
        console.error('[storage] presign-upload failed:', err?.message || err)
        return sendJson(res, 500, {
          error: `Could not generate S3 upload URL: ${err?.message || 'Unknown S3 error'}`,
          code: 's3_presign_failed',
        })
      }
    }

    if (pathname === '/api/storage/presign-download' && method === 'POST') {
      const s3Cfg = getS3Config()
      if (!s3Cfg.configured) {
        return sendJson(res, 503, {
          error: `S3 storage is not configured on this server. Missing: ${s3Cfg.missing.join(', ')}.`,
          missing_vars: s3Cfg.missing,
          code: 's3_not_configured',
        })
      }
      const body = await readJsonBody(req)
      const safeKey = validateS3Key(body.s3_key)
      try {
        const signed = await createPresignedDownloadUrl(safeKey)
        return sendJson(res, 200, signed)
      } catch (err) {
        console.error('[storage] presign-download failed:', err?.message || err)
        return sendJson(res, 500, {
          error: `Could not generate S3 download URL: ${err?.message || 'Unknown S3 error'}`,
          code: 's3_presign_failed',
        })
      }
    }

    if (pathname === '/api/documents/index-chunks' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      const body = await readJsonBody(req)
      if (!body.pdf_base64 || !body.source_key) {
        return sendJson(res, 400, { detail: 'source_key and pdf_base64 are required.' })
      }
      const buf = Buffer.from(String(body.pdf_base64).replace(/^data:application\/pdf;base64,/, ''), 'base64')
      const pages = await extractPdfPages(buf)
      const indexed = await savePdfChunksToDb({
        sourceKey: String(body.source_key),
        sourceType: String(body.source_type || 'library'),
        title: String(body.title || 'Study Material'),
        branch: String(body.branch || 'Common'),
        semester: Number(body.semester) || 1,
        subject: String(body.subject || 'General'),
        pages,
        ownerId: user?.user_id || null,
      })
      if (
        user &&
        (user.role === 'teacher' || user.role === 'admin') &&
        String(body.source_type || '') === 'course'
      ) {
        void createNotification({
          recipientRole: 'student',
          senderName: user.full_name,
          senderRole: user.role,
          title: 'New course PDF notes uploaded',
          message: `${user.full_name} uploaded "${body.title || 'Study Material'}" (${body.branch || 'Common'} · Sem ${body.semester || 1}).`,
          link: '/student/courses',
        })
      }
      return sendJson(res, 200, { ok: true, pages_extracted: pages.length, chunks_indexed: indexed })
    }

    // -----------------------------------------------------------------------
    // 5. FreeModel AI Tutor (`/api/tutor`, `/api/tutor/ask`, `/api/chat/*`)
    // -----------------------------------------------------------------------
    if (method === 'GET' && (pathname === '/api/tutor' || pathname === '/api/tutor/ask')) {
      const cfg = getFreeModelConfig()
      return sendJson(res, 200, {
        status: 'ok',
        endpoint: pathname,
        method: 'POST',
        provider: 'freemodel',
        configured: cfg.configured,
        model: cfg.model || null,
      })
    }
    if (method === 'POST' && (pathname === '/api/tutor' || pathname === '/api/tutor/ask')) {
      const body = await readJsonBody(req)
      const question = typeof body.question === 'string' ? body.question : ''
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'PDF Study Material'
      const history = Array.isArray(body.history) ? body.history : []
      const maxPages = Number(body.max_pages) || 3
      const mode = typeof body.mode === 'string' ? body.mode : 'quick'

      const { pages, pdfBuffer, resourceId } = await resolvePdfOrChunks(body, token)
      const effectiveResourceId =
        (typeof body.resource_id === 'string' && body.resource_id.trim()) || resourceId || title
      if (pages && pages.length > 0 && !pdfBuffer) {
        const synthRes = await answerQuestionWithFreeModel({
          question,
          title,
          resourceId: effectiveResourceId,
          pdfBuffer: null,
          preExtractedPages: pages,
          history,
          maxPages,
          mode,
        })
        return sendJson(res, 200, synthRes)
      }
      const result = await answerQuestionWithFreeModel({
        question,
        title,
        resourceId: effectiveResourceId,
        pdfBuffer,
        history,
        maxPages,
        mode,
      })
      return sendJson(res, 200, result)
    }

    // -----------------------------------------------------------------------
    // 6. Unlimited Quizzes (`/api/quizzes/generate` + CRUD)
    // -----------------------------------------------------------------------
    if (method === 'GET' && pathname === '/api/quizzes/generate') {
      const cfg = getFreeModelConfig()
      return sendJson(res, 200, {
        status: 'ok',
        endpoint: '/api/quizzes/generate',
        method: 'POST',
        provider: 'freemodel',
        configured: cfg.configured,
        model: cfg.model || null,
      })
    }
    if (method === 'POST' && pathname === '/api/quizzes/generate') {
      const body = await readJsonBody(req)
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'PDF Study Material'
      const questionCount = Number(body.question_count ?? body.count ?? 5)
      const difficulty = typeof body.difficulty === 'string' ? body.difficulty : 'Medium'
      const focus = typeof body.focus === 'string' ? body.focus : ''
      const existingQuestions = Array.isArray(body.existing_questions) ? body.existing_questions : []

      const { pages, pdfBuffer } = await resolvePdfOrChunks(body, token)
      const result = await generateQuizQuestionsWithFreeModel({
        pdfBuffer,
        preExtractedPages: pages,
        title,
        questionCount,
        difficulty,
        focus,
        existingQuestions,
      })
      return sendJson(res, 200, result)
    }

    // -----------------------------------------------------------------------
    // 7. Courses / Documents / Quizzes / Chat / Gamification / Analytics / Discovery
    // -----------------------------------------------------------------------
    if (pathname === '/api/courses' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      const list = await listCoursesEnriched(user, { publishedOnly: false })
      return sendJson(res, 200, list)
    }
    if (pathname === '/api/courses' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      if (user.role !== 'teacher' && user.role !== 'admin') {
        return sendJson(res, 403, { detail: 'Only teachers or admins can create courses.' })
      }
      const body = await readJsonBody(req)
      const payload = {
        title: String(body.title || '').trim(),
        description: String(body.description || ''),
        subject: String(body.subject || ''),
        branch: body.branch || user.branch || 'Common',
        semester: Number(body.semester) || 1,
        published: Boolean(body.published),
        teacher_id: user.user_id,
        teacher_name: user.full_name,
      }
      const db = getAdminDbClient()
      let row = { id: Date.now(), ...payload, modules: [], module_count: 0, lesson_count: 0 }
      if (db) {
        const { data, error } = await db.from('courses').insert(payload).select()
        if (!error && Array.isArray(data) && data[0]) {
          row = { ...data[0], modules: [], module_count: 0, lesson_count: 0 }
        }
      }
      void createNotification({
        recipientRole: 'student',
        senderName: user.full_name,
        senderRole: user.role,
        title: 'New course published',
        message: `${user.full_name} created "${payload.title}" (${payload.branch}).`,
        link: '/student/courses',
      })
      return sendJson(res, 201, { ...row, modules: row.modules || [] })
    }
    if (pathname === '/api/courses/catalog' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      const list = await listCoursesEnriched(user, { publishedOnly: true })
      return sendJson(res, 200, list)
    }
    if (pathname === '/api/courses/free' && method === 'GET') {
      const feed = getDiscoveryCatalog({
        q: url.searchParams.get('q') || '',
        category: url.searchParams.get('category') || '',
        provider: url.searchParams.get('provider') || '',
      })
      return sendJson(res, 200, feed)
    }
    if (pathname.match(/^\/api\/courses\/[^/]+$/) && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      const cid = decodeURIComponent(pathname.split('/')[3])
      const detail = await getCourseDetailEnriched(cid, user)
      if (!detail) return sendJson(res, 404, { detail: 'Course not found.' })
      return sendJson(res, 200, detail)
    }
    if (pathname.match(/^\/api\/courses\/[^/]+$/) && (method === 'PATCH' || method === 'DELETE')) {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const cid = decodeURIComponent(pathname.split('/')[3])
      const db = getAdminDbClient()
      if (method === 'DELETE') {
        if (db) await db.from('courses').delete().eq('id', cid)
        res.writeHead(204)
        res.end()
        return
      }
      const body = await readJsonBody(req)
      if (db) {
        await db.from('courses').update(body).eq('id', cid)
      }
      const updated = await getCourseDetailEnriched(cid, user)
      return sendJson(res, 200, updated || { id: cid, ...body })
    }
    if (pathname.match(/^\/api\/courses\/[^/]+\/enroll$/) && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const cid = decodeURIComponent(pathname.split('/')[3])
      const db = getAdminDbClient()
      if (db) {
        await db
          .from('course_enrollments')
          .upsert({ user_id: user.user_id, course_id: cid }, { onConflict: 'user_id,course_id' })
      }
      const detail = await getCourseDetailEnriched(cid, user)
      return sendJson(res, 200, detail || { ok: true, course_id: cid, enrolled: true })
    }
    if (pathname.match(/^\/api\/courses\/[^/]+\/modules$/) && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const cid = decodeURIComponent(pathname.split('/')[3])
      const body = await readJsonBody(req)
      const db = getAdminDbClient()
      let row = { id: Date.now(), course_id: cid, title: String(body.title || ''), description: String(body.description || ''), lessons: [] }
      if (db) {
        const { data } = await db
          .from('course_modules')
          .insert({
            course_id: cid,
            title: String(body.title || '').trim(),
            description: String(body.description || ''),
            position: Math.max(1, Number(body.position) || 1),
          })
          .select()
        if (Array.isArray(data) && data[0]) row = { ...data[0], lessons: [] }
      }
      return sendJson(res, 201, row)
    }
    if (pathname.match(/^\/api\/modules\/[^/]+$/) && (method === 'PATCH' || method === 'DELETE')) {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const mid = decodeURIComponent(pathname.split('/')[3])
      const db = getAdminDbClient()
      if (method === 'DELETE') {
        if (db) await db.from('course_modules').delete().eq('id', mid)
        res.writeHead(204)
        res.end()
        return
      }
      const body = await readJsonBody(req)
      let row = { id: mid, ...body }
      if (db) {
        const { data } = await db.from('course_modules').update(body).eq('id', mid).select()
        if (Array.isArray(data) && data[0]) row = data[0]
      }
      return sendJson(res, 200, row)
    }
    if (pathname.match(/^\/api\/modules\/[^/]+\/lessons$/) && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const mid = decodeURIComponent(pathname.split('/')[3])
      const body = await readJsonBody(req)
      const db = getAdminDbClient()
      let row = { id: Date.now(), module_id: mid, ...body }
      if (db) {
        const { data } = await db
          .from('course_lessons')
          .insert({
            module_id: mid,
            title: String(body.title || '').trim(),
            content_md: String(body.content_md || ''),
            estimated_minutes: Math.max(1, Number(body.estimated_minutes) || 15),
            position: Math.max(1, Number(body.position) || 1),
          })
          .select()
        if (Array.isArray(data) && data[0]) row = data[0]
      }
      return sendJson(res, 201, row)
    }
    if (pathname.match(/^\/api\/lessons\/[^/]+$/) && (method === 'PATCH' || method === 'DELETE')) {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const lid = decodeURIComponent(pathname.split('/')[3])
      const db = getAdminDbClient()
      if (method === 'DELETE') {
        if (db) await db.from('course_lessons').delete().eq('id', lid)
        res.writeHead(204)
        res.end()
        return
      }
      const body = await readJsonBody(req)
      let row = { id: lid, ...body }
      if (db) {
        const { data } = await db.from('course_lessons').update(body).eq('id', lid).select()
        if (Array.isArray(data) && data[0]) row = data[0]
      }
      return sendJson(res, 200, row)
    }
    if (pathname.match(/^\/api\/lessons\/[^/]+\/progress$/) && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const lid = decodeURIComponent(pathname.split('/')[3])
      const body = await readJsonBody(req)
      const completed = Boolean(body.completed)
      const db = getAdminDbClient()
      if (db) {
        await db
          .from('lesson_progress')
          .upsert({ user_id: user.user_id, lesson_id: lid, completed }, { onConflict: 'user_id,lesson_id' })
        if (completed) {
          await db.from('student_xp_logs').insert({
            student_id: user.user_id,
            action_type: 'lesson_completed',
            xp_earned: 20,
          }).catch(() => undefined)
        }
      }
      return sendJson(res, 200, { id: lid, completed })
    }
    if (pathname === '/api/study/heartbeat' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 200, { ok: false })
      const body = await readJsonBody(req)
      const out = await recordStudyHeartbeat(user, body.seconds)
      return sendJson(res, 200, out)
    }

    if (pathname === '/api/documents' && method === 'GET') {
      const db = getAdminDbClient()
      if (!db) return sendJson(res, 200, [])
      const [{ data: libRows }, { data: matRows }] = await Promise.all([
        db.from('library_resources').select('*').order('created_at', { ascending: false }).limit(100),
        db.from('course_materials').select('*').order('created_at', { ascending: false }).limit(100),
      ])
      const docs = []
      for (const r of Array.isArray(matRows) ? matRows : []) {
        docs.push({
          id: r.id,
          owner_id: r.teacher_id,
          course_id: r.course_id,
          course_title: r.subject || 'Course',
          title: r.title,
          subject: r.subject || 'General',
          original_filename: String(r.s3_key || '').split('/').pop() || 'material.pdf',
          kind: 'course',
          page_count: 1,
          indexed: true,
          status: 'ready',
          created_at: r.created_at,
        })
      }
      for (const r of Array.isArray(libRows) ? libRows : []) {
        docs.push({
          id: r.id,
          owner_id: r.uploader_id,
          course_id: null,
          course_title: null,
          title: r.title,
          subject: r.subject || 'General',
          original_filename: String(r.s3_key || '').split('/').pop() || 'resource.pdf',
          kind: r.uploader_role === 'student' ? 'personal' : 'course',
          page_count: 1,
          indexed: true,
          status: 'ready',
          created_at: r.created_at,
        })
      }
      return sendJson(res, 200, docs)
    }
    if (pathname === '/api/documents' && method === 'POST') {
      return sendJson(res, 201, { ok: true, status: 'ready' })
    }
    if (pathname.match(/^\/api\/documents\/[^/]+\/index$/) && method === 'POST') {
      return sendJson(res, 200, { ok: true, status: 'ready' })
    }
    if (pathname.match(/^\/api\/documents\/[^/]+\/download$/) && method === 'GET') {
      return sendJson(res, 404, { detail: 'Use S3 presigned URL or local blob download for this file.' })
    }
    if (pathname.match(/^\/api\/documents\/[^/]+$/) && method === 'DELETE') {
      res.writeHead(204)
      res.end()
      return
    }

    if (pathname === '/api/quizzes' && method === 'GET') {
      const db = getAdminDbClient()
      if (!db) return sendJson(res, 200, [])
      const [{ data: quizzes }, { data: questions }] = await Promise.all([
        db.from('quizzes').select('*').order('created_at', { ascending: false }).limit(100),
        db.from('quiz_questions').select('id,quiz_id'),
      ])
      const qCount = new Map()
      for (const q of Array.isArray(questions) ? questions : []) {
        const key = String(q.quiz_id)
        qCount.set(key, (qCount.get(key) || 0) + 1)
      }
      const rows = (Array.isArray(quizzes) ? quizzes : []).map((qz) => ({
        ...qz,
        question_count: Number(qCount.get(String(qz.id)) || 0),
      }))
      return sendJson(res, 200, rows)
    }
    if (pathname === '/api/quizzes' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const db = getAdminDbClient()
      let row = { id: Date.now(), ...body, question_count: 0, questions: [] }
      if (db) {
        const { data, error } = await db
          .from('quizzes')
          .insert({
            title: String(body.title || 'Untitled Quiz').trim(),
            description: String(body.description || ''),
            course_id: body.course_id || null,
            module_id: body.module_id || null,
            published: Boolean(body.published),
            owner_id: user.user_id,
          })
          .select()
        if (!error && Array.isArray(data) && data[0]) {
          row = { ...data[0], question_count: 0, questions: [] }
        }
      }
      if ((user.role === 'teacher' || user.role === 'admin') && body.published !== false) {
        void createNotification({
          recipientRole: 'student',
          senderName: user.full_name,
          senderRole: user.role,
          title: 'New quiz published',
          message: `${user.full_name} published "${body.title || 'New Quiz'}".`,
          link: '/student/quizzes',
        })
      }
      return sendJson(res, 201, row)
    }
    if (pathname === '/api/quizzes/attempts/me' && method === 'GET') {
      const dbRes = await queryAmplifyRest('quiz_attempts?order=created_at.desc', { token })
      return sendJson(res, 200, dbRes.ok && Array.isArray(dbRes.data) ? dbRes.data : [])
    }
    if (pathname.match(/^\/api\/quizzes\/[^/]+$/) && (method === 'GET' || method === 'PATCH' || method === 'DELETE')) {
      const qid = decodeURIComponent(pathname.split('/')[3])
      if (method === 'DELETE') {
        await queryAmplifyRest(`quizzes?id=eq.${encodeURIComponent(qid)}`, { method: 'DELETE', token })
        res.writeHead(204)
        res.end()
        return
      }
      if (method === 'PATCH') {
        const body = await readJsonBody(req)
        const dbRes = await queryAmplifyRest(`quizzes?id=eq.${encodeURIComponent(qid)}`, { method: 'PATCH', token, body })
        return sendJson(res, 200, dbRes.ok && Array.isArray(dbRes.data) && dbRes.data[0] ? dbRes.data[0] : body)
      }
      const dbRes = await queryAmplifyRest(`quizzes?id=eq.${encodeURIComponent(qid)}&limit=1`, { token })
      return sendJson(res, 200, dbRes.ok && Array.isArray(dbRes.data) && dbRes.data[0] ? dbRes.data[0] : { id: qid, questions: [] })
    }
    if (pathname.match(/^\/api\/quizzes\/[^/]+\/questions$/) && method === 'POST') {
      const qid = decodeURIComponent(pathname.split('/')[3])
      const body = await readJsonBody(req)
      const dbRes = await queryAmplifyRest('quiz_questions', { method: 'POST', token, body: { quiz_id: qid, ...body } })
      return sendJson(res, 201, dbRes.ok && Array.isArray(dbRes.data) && dbRes.data[0] ? dbRes.data[0] : body)
    }
    if (pathname.match(/^\/api\/questions\/[^/]+$/) && (method === 'PATCH' || method === 'DELETE')) {
      const qid = decodeURIComponent(pathname.split('/')[3])
      if (method === 'DELETE') {
        await queryAmplifyRest(`quiz_questions?id=eq.${encodeURIComponent(qid)}`, { method: 'DELETE', token })
        res.writeHead(204)
        res.end()
        return
      }
      const body = await readJsonBody(req)
      const dbRes = await queryAmplifyRest(`quiz_questions?id=eq.${encodeURIComponent(qid)}`, { method: 'PATCH', token, body })
      return sendJson(res, 200, dbRes.ok && Array.isArray(dbRes.data) && dbRes.data[0] ? dbRes.data[0] : body)
    }
    if (pathname.match(/^\/api\/quizzes\/[^/]+\/submit$/) && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      const qid = decodeURIComponent(pathname.split('/')[3])
      const body = await readJsonBody(req)
      if (user && user.role === 'student') {
        void createNotification({
          recipientRole: 'teacher',
          senderName: user.full_name,
          senderRole: 'student',
          title: 'Quiz attempt submitted',
          message: `${user.full_name} submitted "${body.quiz_title || 'Quiz'}".`,
          link: '/teacher/analytics',
        })
      }
      return sendJson(res, 200, {
        id: Date.now(),
        quiz_id: qid,
        quiz_title: body.quiz_title || 'Quiz',
        score_percent: 0,
        correct_count: 0,
        total: Array.isArray(body.answers) ? body.answers.length : 0,
        created_at: new Date().toISOString(),
        answers: [],
      })
    }

    if (pathname === '/api/leaderboard' && method === 'GET') {
      const db = getAdminDbClient()
      if (!db) return sendJson(res, 200, { entries: [] })
      const { data, error } = await db
        .from('profiles')
        .select('user_id,full_name,branch,xp,streak_days,role,status')
        .eq('role', 'student')
        .eq('status', 'active')
        .order('xp', { ascending: false })
        .order('streak_days', { ascending: false })
        .limit(200)
      if (error || !Array.isArray(data)) return sendJson(res, 200, { entries: [] })
      return sendJson(res, 200, { entries: data })
    }

    if (pathname === '/api/gamification/xp' && method === 'POST') {
      const user = await getCurrentUserFromRequest(req)
      if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
      const body = await readJsonBody(req)
      const xpEarned = Math.max(0, Math.min(500, Number(body.xp_earned) || 0))
      const actionType = String(body.action_type || 'study_activity').slice(0, 80)
      const db = getAdminDbClient()
      let newTotalXp = Number(user.xp || 0) + xpEarned
      if (db && xpEarned > 0) {
        try {
          await db.from('student_xp_logs').insert({
            student_id: user.user_id,
            action_type: actionType,
            xp_earned: xpEarned,
          })
          const { data: prof } = await db
            .from('profiles')
            .select('xp')
            .eq('user_id', user.user_id)
            .limit(1)
          const currentXp = Number(Array.isArray(prof) && prof[0]?.xp ? prof[0].xp : user.xp || 0)
          newTotalXp = currentXp + xpEarned
          await db.from('profiles').update({ xp: newTotalXp }).eq('user_id', user.user_id)
        } catch (err) {
          console.warn('[gamification/xp] persistence warning:', err?.message || err)
        }
      }
      return sendJson(res, 200, {
        ok: true,
        action_type: actionType,
        xp_earned: xpEarned,
        total_xp: newTotalXp,
      })
    }

    if (pathname === '/api/analytics/student' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      const data = await buildStudentAnalytics(user)
      return sendJson(res, 200, data)
    }
    if (pathname === '/api/analytics/teacher' && method === 'GET') {
      const user = await getCurrentUserFromRequest(req)
      const data = await buildTeacherAnalytics(user)
      return sendJson(res, 200, data)
    }

    if (pathname.startsWith('/api/chat/sessions')) {
      if (method === 'GET') return sendJson(res, 200, [])
      if (method === 'DELETE') {
        res.writeHead(204)
        res.end()
        return
      }
      return sendJson(res, 200, { id: Date.now(), title: 'Chat', created_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    }

    if (pathname.startsWith('/api/discovery/')) {
      if (pathname === '/api/discovery/catalog' && method === 'GET') {
        const feed = getDiscoveryCatalog({
          q: url.searchParams.get('q') || '',
          category: url.searchParams.get('category') || '',
          provider: url.searchParams.get('provider') || '',
        })
        return sendJson(res, 200, feed)
      }
      const trackMatch = pathname.match(/^\/api\/discovery\/catalog\/([^/]+)$/)
      if (trackMatch && method === 'GET') {
        const track = getDiscoveryTrackById(decodeURIComponent(trackMatch[1]))
        if (!track) return sendJson(res, 404, { error: 'Course track not found.' })
        return sendJson(res, 200, track)
      }
      if (pathname === '/api/discovery/video' && method === 'GET') {
        const video = searchDiscoveryVideo(url.searchParams.get('q') || '')
        return sendJson(res, 200, video)
      }
      if (pathname === '/api/discovery/material' && method === 'GET') {
        const material = getDiscoveryMaterial({
          url: url.searchParams.get('url') || '',
          title: url.searchParams.get('title') || '',
        })
        return sendJson(res, 200, material)
      }
      return sendJson(res, 200, getDiscoveryCatalog())
    }

    return sendJson(res, 404, { error: 'Not found', path: pathname })
  } catch (err) {
    return handleError(res, err, 'api-server')
  }
})

const startupCfg = getFreeModelConfig()
const dbCfg = getDatabaseStatus()
server.listen(PORT, HOST, () => {
  console.log(
    `[LearnSphere AI] Listening on http://${HOST}:${PORT} (provider=freemodel, configured=${startupCfg.configured}, model=${
      startupCfg.model || 'unset'
    }, dbBackend=${dbCfg.backend_url_configured})`,
  )
  // Idempotently ensure all curated pdf_chunks rows exist in Postgres without blocking startup.
  void autoSeedCatalogOnBoot(getAdminDbClient)
})
