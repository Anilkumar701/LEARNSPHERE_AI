import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  TutorApiError,
  answerQuestionWithFreeModel,
  fetchPdfFromS3,
  generateQuizQuestionsWithFreeModel,
  getFreeModelConfig,
} from './freemodelTutor.mjs'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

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
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1).trim()
        }
        // Strip accidental "Bearer " prefix on FREEMODEL_API_KEY
        if (key === 'FREEMODEL_API_KEY') {
          value = value.replace(/^Bearer\s+/i, '').trim()
        }
        if (value) process.env[key] = value
      }
    } catch {
      /* ignore unreadable local env files */
    }
  }
}

/**
 * Hydrates missing FreeModel vars from AWS Amplify Gen 3 (`var get`) when
 * running locally outside the Amplify runtime. Note: Amplify masks `--secret`
 * values (`******`), so masked values are intentionally ignored.
 */
function hydrateMissingAmplifyVars() {
  if (process.env.AMPLIFY_APP_NAME) return // Already running inside hosted Amplify runtime
  const envName = process.env.AMPLIFY_ENVIRONMENT_NAME || 'preview'
  const keys = ['FREEMODEL_BASE_URL', 'FREEMODEL_MODEL', 'FREEMODEL_API_KEY']
  for (const key of keys) {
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
      /* ignore when running without AWS CLI */
    }
  }
}

loadLocalEnvFiles()
hydrateMissingAmplifyVars()

const HOST = process.env.HOST || '0.0.0.0'
const PORT = Number(process.env.PORT || 8787)
const MAX_BODY_BYTES = 6 * 1024 * 1024 // 6 MB Amplify compute request body cap

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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
        code: err.code,
        upstream_status: err.upstreamStatus,
        retry_after_seconds: err.retryAfterSeconds,
      },
      headers,
    )
  }
  console.error(`[${contextLabel}] unexpected error:`, err)
  return sendJson(res, 500, {
    error: `An unexpected server error occurred in ${contextLabel}. Check server logs for details.`,
    code: 'internal_error',
  })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    })
    res.end()
    return
  }

  if (
    req.method === 'GET' &&
    (url.pathname === '/api/tutor/health' || url.pathname === '/api/health' || url.pathname === '/api/status')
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
    })
  }

  if (req.method === 'POST' && (url.pathname === '/api/tutor' || url.pathname === '/api/tutor/ask')) {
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

  if (req.method === 'POST' && url.pathname === '/api/quizzes/generate') {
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

  return sendJson(res, 404, { error: 'Not found', path: url.pathname })
})

const startupCfg = getFreeModelConfig()
server.listen(PORT, HOST, () => {
  console.log(
    `[LearnSphere AI] Listening on http://${HOST}:${PORT} (provider=freemodel, configured=${startupCfg.configured}, model=${
      startupCfg.model || 'unset'
    }${startupCfg.missing.length ? `, missing=${startupCfg.missing.join(',')}` : ''})`,
  )
})
