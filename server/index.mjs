import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  createCaptchaTicket,
  emptyStudentAnalytics,
  extractBearerToken,
  getCurrentUserFromRequest,
  getDatabaseStatus,
  getPublicAuthConfig,
  loginViaCognito,
  queryAmplifyRest,
} from './amplifyApi.mjs'
import {
  TutorApiError,
  answerQuestionWithFreeModel,
  fetchPdfFromS3,
  generateQuizQuestionsWithFreeModel,
  getFreeModelConfig,
} from './freemodelTutor.mjs'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist')

/**
 * Loads local `.env` / `.env.local` values without overriding anything already
 * set in `process.env` (so hosted AWS Amplify env vars always win).
 */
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
        if (key === 'FREEMODEL_API_KEY') {
          value = value.replace(/^Bearer\s+/i, '').trim()
        }
        if (value) process.env[key] = value
      }
    } catch {
      /* ignore */
    }
  }
}

/**
 * Hydrates missing non-secret FreeModel vars from AWS Amplify Gen 3 when running
 * locally outside the Amplify runtime. Masked secrets (`******`) are skipped.
 */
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
      if (value && !/^\*+$/.test(value)) {
        process.env[key] = value
      }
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
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    ...extraHeaders,
  })
  res.end(body)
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

async function resolvePdfBuffer(body) {
  if (typeof body.s3_key === 'string' && body.s3_key.trim() && process.env.BUCKET_NAME?.trim()) {
    return fetchPdfFromS3(body.s3_key)
  }
  if (typeof body.pdf_base64 === 'string' && body.pdf_base64.trim()) {
    return Buffer.from(body.pdf_base64.replace(/^data:application\/pdf;base64,/, ''), 'base64')
  }
  if (typeof body.s3_key === 'string' && body.s3_key.trim()) {
    return fetchPdfFromS3(body.s3_key)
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
  if (!fs.existsSync(DIST_DIR)) {
    return sendJson(res, 404, { error: 'Frontend build not found at frontend/dist' })
  }
  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  let filePath = path.join(DIST_DIR, safePath)
  if (pathname === '/' || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html')
  }
  try {
    const ext = path.extname(filePath).toLowerCase()
    const content = fs.readFileSync(filePath)
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' })
    res.end(content)
  } catch {
    sendJson(res, 404, { error: 'Not found', path: pathname })
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const pathname = url.pathname

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    })
    res.end()
    return
  }

  // ---- Non-API requests serve the built React SPA (dist/index.html) ----
  if (!pathname.startsWith('/api')) {
    return serveStaticSpa(pathname, res)
  }

  // ---- Health & Status ----
  if (
    req.method === 'GET' &&
    (pathname === '/api/tutor/health' || pathname === '/api/health' || pathname === '/api/status')
  ) {
    const cfg = getFreeModelConfig()
    return sendJson(res, 200, {
      status: 'ok',
      provider: 'freemodel',
      configured: cfg.configured,
      missing_vars: cfg.missing,
      base_url_configured: Boolean(cfg.baseUrl),
      model: cfg.model || null,
      s3_configured: Boolean(process.env.BUCKET_NAME?.trim()),
      database: getDatabaseStatus(),
    })
  }

  if (req.method === 'GET' && pathname === '/api/health/ollama') {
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

  // ---- Auth Endpoints (Amplify Gen 3 + Cognito) ----
  if (req.method === 'GET' && pathname === '/api/auth/config') {
    return sendJson(res, 200, getPublicAuthConfig())
  }

  if (req.method === 'POST' && pathname === '/api/auth/captcha/verify') {
    return sendJson(res, 200, createCaptchaTicket())
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    try {
      const body = await readJsonBody(req)
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      if (!email || !password) {
        return sendJson(res, 400, { detail: 'Email and password are required.', error: 'Email and password are required.' })
      }
      const result = await loginViaCognito(email, password)
      if (!result.ok) {
        return sendJson(res, result.status, { detail: result.error, error: result.error })
      }
      return sendJson(res, 200, result.data)
    } catch (err) {
      return handleError(res, err, 'auth-login')
    }
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const user = await getCurrentUserFromRequest(req)
    if (!user) {
      return sendJson(res, 401, { detail: 'Authentication required.', error: 'Authentication required.' })
    }
    return sendJson(res, 200, user)
  }

  // ---- FreeModel AI Tutor ----
  if (req.method === 'GET' && (pathname === '/api/tutor' || pathname === '/api/tutor/ask')) {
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

  if (req.method === 'POST' && (pathname === '/api/tutor' || pathname === '/api/tutor/ask')) {
    try {
      const body = await readJsonBody(req)
      const question = typeof body.question === 'string' ? body.question : ''
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'PDF Study Material'
      const history = Array.isArray(body.history) ? body.history : []
      const maxPages = Number(body.max_pages) || 6
      const mode = typeof body.mode === 'string' ? body.mode : 'quick'

      const pdfBuffer = await resolvePdfBuffer(body)
      const result = await answerQuestionWithFreeModel({
        question,
        title,
        pdfBuffer,
        history,
        maxPages,
        mode,
      })

      return sendJson(res, 200, result)
    } catch (err) {
      return handleError(res, err, 'freemodel-tutor')
    }
  }

  // ---- FreeModel Quiz Generator ----
  if (req.method === 'GET' && pathname === '/api/quizzes/generate') {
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

  if (req.method === 'POST' && pathname === '/api/quizzes/generate') {
    try {
      const body = await readJsonBody(req)
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'PDF Study Material'
      const questionCount = Number(body.question_count ?? body.count ?? 5)
      const difficulty = typeof body.difficulty === 'string' ? body.difficulty : 'Medium'
      const focus = typeof body.focus === 'string' ? body.focus : ''
      const existingQuestions = Array.isArray(body.existing_questions) ? body.existing_questions : []

      const pdfBuffer = await resolvePdfBuffer(body)
      const result = await generateQuizQuestionsWithFreeModel({
        pdfBuffer,
        title,
        questionCount,
        difficulty,
        focus,
        existingQuestions,
      })

      return sendJson(res, 200, result)
    } catch (err) {
      return handleError(res, err, 'freemodel-quizzes')
    }
  }

  // ---- Admin Endpoints (connected to Amplify PostgreSQL `public.profiles`) ----
  if (req.method === 'GET' && (pathname === '/api/admin/approvals' || pathname === '/api/admin/users')) {
    const token = extractBearerToken(req)
    const user = await getCurrentUserFromRequest(req)
    if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
    if (user.role !== 'admin' || user.status !== 'active') {
      return sendJson(res, 403, { detail: 'Active administrator access required.' })
    }
    const query =
      pathname === '/api/admin/approvals'
        ? 'profiles?status=eq.pending_approval&order=created_at.desc'
        : 'profiles?order=created_at.desc'
    const rows = await queryAmplifyRest(query, { token })
    return sendJson(res, 200, Array.isArray(rows) ? rows : [])
  }

  const approvalMatch = pathname.match(/^\/api\/admin\/approvals\/([^/]+)\/(approve|reject)$/)
  if (req.method === 'POST' && approvalMatch) {
    const token = extractBearerToken(req)
    const user = await getCurrentUserFromRequest(req)
    if (!user) return sendJson(res, 401, { detail: 'Authentication required.' })
    if (user.role !== 'admin' || user.status !== 'active') {
      return sendJson(res, 403, { detail: 'Active administrator access required.' })
    }
    const [, targetId, action] = approvalMatch
    const nextStatus = action === 'approve' ? 'active' : 'rejected'
    const updated = await queryAmplifyRest(`profiles?user_id=eq.${encodeURIComponent(targetId)}`, {
      method: 'PATCH',
      token,
      body: { status: nextStatus },
    })
    const row = Array.isArray(updated) && updated[0] ? updated[0] : { user_id: targetId, status: nextStatus }
    return sendJson(res, 200, {
      user: row,
      message: action === 'approve' ? 'Account approved and activated.' : 'Account rejected.',
    })
  }

  if (req.method === 'GET' && pathname === '/api/admin/health') {
    const cfg = getFreeModelConfig()
    return sendJson(res, 200, {
      users: 0,
      users_by_role: {},
      courses: 0,
      indexed_pdfs: 0,
      vector_count: 0,
      quiz_attempts: 0,
      database: getDatabaseStatus().host_configured ? 'postgresql (amplify)' : 'unconfigured',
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

  // ---- Collection Endpoints backed by Amplify Postgres where migrated ----
  if (req.method === 'GET' && (pathname === '/api/courses' || pathname === '/api/courses/catalog')) {
    return sendJson(res, 200, [])
  }
  if (req.method === 'GET' && pathname === '/api/documents') {
    const token = extractBearerToken(req)
    const rows = await queryAmplifyRest('library_resources?order=created_at.desc', { token })
    return sendJson(res, 200, Array.isArray(rows) ? rows : [])
  }
  if (req.method === 'GET' && (pathname === '/api/quizzes' || pathname === '/api/quizzes/attempts/me')) {
    return sendJson(res, 200, [])
  }
  if (req.method === 'GET' && pathname === '/api/analytics/student') {
    const user = await getCurrentUserFromRequest(req)
    return sendJson(res, 200, emptyStudentAnalytics(user))
  }
  if (req.method === 'GET' && pathname === '/api/analytics/teacher') {
    return sendJson(res, 200, { courses: [] })
  }

  return sendJson(res, 404, { error: 'Not found', path: pathname })
})

const startupCfg = getFreeModelConfig()
const dbCfg = getDatabaseStatus()
server.listen(PORT, HOST, () => {
  console.log(
    `[LearnSphere AI] Listening on http://${HOST}:${PORT} (provider=freemodel, configured=${startupCfg.configured}, model=${
      startupCfg.model || 'unset'
    }, dbBackend=${dbCfg.backend_url_configured})`,
  )
})
