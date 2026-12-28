import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'

export const ANSWER_MODES = {
  quick: {
    label: 'Quick Doubt',
    maxTokens: 220,
    instruction:
      'Answer concisely in 3-5 bullet points with [Page X] citations. No filler text.',
  },
  five_mark: {
    label: '5-Mark Answer',
    maxTokens: 450,
    instruction:
      'Write a crisp, point-wise 5-mark exam answer with [Page X] citations. Keep it concise.',
  },
  ten_mark: {
    label: '10-Mark Exam Answer',
    maxTokens: 800,
    instruction:
      'Write a structured 10-mark university exam answer with brief headings, bullet points, a compact ASCII diagram if relevant, and [Page X] citations. Avoid verbose repetition.',
  },
}

const STRICT_GROUNDING_RULE =
  'Answer ONLY using the provided PDF notes. Cite [Page X] after every key fact. If absent, say so briefly.'

// Strict low-token input budget (top 2-3 chunks, ~1,200 chars each).
const MIN_SELECTED_CHUNKS = 2
const MAX_SELECTED_CHUNKS = 3
const MAX_CHUNK_CHARS = 1_200
const MAX_TOTAL_CONTEXT_CHARS = 3_600
const MAX_HISTORY_TURNS = 2
const MAX_PREV_ASSISTANT_CHARS = 220
const QUIZ_MAX_TOKENS = 700

// In-memory response cache (0 AI tokens on repeated identical queries).
const CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour
const CACHE_MAX_ENTRIES = 250
const _responseCache = new Map()

function buildCacheKey(resourceId, question, mode) {
  const normRes = String(resourceId || 'default').trim().toLowerCase()
  const normQ = String(question || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s]/g, '')
    .trim()
  return `${normRes}::${mode}::${normQ}`
}

function getCachedAnswer(key) {
  const hit = _responseCache.get(key)
  if (!hit) return null
  if (Date.now() - hit.storedAt > CACHE_TTL_MS) {
    _responseCache.delete(key)
    return null
  }
  return hit.value
}

function setCachedAnswer(key, value) {
  if (_responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = _responseCache.keys().next().value
    if (oldest) _responseCache.delete(oldest)
  }
  _responseCache.set(key, { storedAt: Date.now(), value })
}

export function getCacheStats() {
  return { entries: _responseCache.size, max_entries: CACHE_MAX_ENTRIES, ttl_minutes: CACHE_TTL_MS / 60000 }
}

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by', 'for', 'with',
  'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under', 'again', 'further', 'once',
  'here', 'there', 'where', 'why', 'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most',
  'other', 'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very',
  'can', 'will', 'just', 'should', 'now', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'what', 'which', 'who', 'whom', 'this', 'that',
  'these', 'those', 'of', 'as', 'it', 'its', 'me', 'my', 'we', 'our', 'you', 'your', 'explain',
  'tell', 'give', 'list', 'define', 'describe', 'notes', 'pdf', 'material', 'page', 'please',
])

export class TutorApiError extends Error {
  constructor(status, message, { code = 'tutor_error', retryAfterSeconds = null, upstreamStatus = null } = {}) {
    super(message)
    this.name = 'TutorApiError'
    this.status = status
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
    this.upstreamStatus = upstreamStatus
  }
}

export function compactText(text) {
  return String(text || '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function getFreeModelConfig() {
  let apiKey = (process.env.FREEMODEL_API_KEY || '').trim()
  if ((apiKey.startsWith('"') && apiKey.endsWith('"')) || (apiKey.startsWith("'") && apiKey.endsWith("'"))) {
    apiKey = apiKey.slice(1, -1).trim()
  }
  apiKey = apiKey.replace(/^Bearer\s+/i, '').trim()
  const rawBaseUrl = (process.env.FREEMODEL_BASE_URL || 'https://freemodel.in/v1').trim()
  const model = (process.env.FREEMODEL_MODEL || 'deepseek-v4.1-flash-1017').trim()

  const missing = []
  if (!apiKey) missing.push('FREEMODEL_API_KEY')
  if (!rawBaseUrl) missing.push('FREEMODEL_BASE_URL')
  if (!model) missing.push('FREEMODEL_MODEL')

  const normalizedBase = rawBaseUrl.replace(/\/+$/, '').replace(/\/chat\/completions$/i, '')
  const endpoint = normalizedBase ? `${normalizedBase}/chat/completions` : ''

  return {
    apiKey,
    baseUrl: normalizedBase,
    endpoint,
    model,
    configured: missing.length === 0,
    missing,
  }
}

let _s3Client = null
let _s3ClientRegion = null
function getS3Client() {
  const region =
    process.env.BUCKET_REGION?.trim() ||
    process.env.S3_REGION?.trim() ||
    process.env.AWS_REGION?.trim() ||
    'ap-south-1'
  if (!_s3Client || _s3ClientRegion !== region) {
    _s3Client = new S3Client({ region })
    _s3ClientRegion = region
  }
  return _s3Client
}

export function validateS3Key(key) {
  if (typeof key !== 'string' || !key.trim()) {
    throw new TutorApiError(400, 'Missing S3 key for the selected PDF.', { code: 'invalid_s3_key' })
  }
  const normalized = key.trim()
  if (normalized.includes('..') || normalized.includes('\\') || normalized.startsWith('/')) {
    throw new TutorApiError(400, 'Invalid S3 object key.', { code: 'invalid_s3_key' })
  }
  const allowed = normalized.startsWith('materials/') || normalized.startsWith('student-uploads/')
  if (!allowed) {
    throw new TutorApiError(403, 'Access denied: key is outside allowed study material prefixes.', {
      code: 'forbidden_s3_prefix',
    })
  }
  return normalized
}

export async function fetchPdfFromS3(s3Key) {
  const bucket = process.env.BUCKET_NAME?.trim() || process.env.S3_BUCKET_NAME?.trim()
  if (!bucket) {
    throw new TutorApiError(
      503,
      'S3 storage integration is not configured on this server (missing BUCKET_NAME / S3_BUCKET_NAME). Select a seeded study note or attach the PDF directly.',
      { code: 's3_not_configured' },
    )
  }
  const safeKey = validateS3Key(s3Key)
  const resp = await getS3Client().send(new GetObjectCommand({ Bucket: bucket, Key: safeKey }))
  if (!resp.Body) {
    throw new TutorApiError(404, 'PDF object not found in S3 storage.', { code: 'not_found' })
  }
  return Buffer.from(await resp.Body.transformToByteArray())
}

export async function extractPdfPages(pdfBuffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdfBuffer),
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  })
  const doc = await loadingTask.promise
  const pages = []
  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum += 1) {
      const page = await doc.getPage(pageNum)
      const textContent = await page.getTextContent()
      const text = compactText(
        textContent.items.map((item) => (typeof item.str === 'string' ? item.str : '')).join(' '),
      )
      pages.push({ page: pageNum, text })
    }
  } finally {
    await doc.destroy().catch(() => undefined)
  }
  return pages
}

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok))
}

function buildExcerpt(text, terms) {
  const compact = compactText(text)
  const lower = compact.toLowerCase()
  for (const term of terms) {
    const idx = lower.indexOf(term)
    if (idx >= 0) {
      const start = Math.max(0, idx - 50)
      const end = Math.min(compact.length, idx + 150)
      return `${start > 0 ? '…' : ''}${compact.slice(start, end).trim()}${end < compact.length ? '…' : ''}`
    }
  }
  return compact.slice(0, 180).trim() + (compact.length > 180 ? '…' : '')
}

function enforceBudget(pages, maxChars = MAX_TOTAL_CONTEXT_CHARS, maxPerChunk = MAX_CHUNK_CHARS) {
  let remaining = maxChars
  const out = []
  for (const p of pages) {
    if (remaining <= 150) break
    const cleaned = compactText(p.text)
    const clipped = cleaned.slice(0, Math.min(maxPerChunk, remaining))
    remaining -= clipped.length
    out.push({ ...p, text: clipped })
  }
  return out
}

/**
 * Selects strictly the top 2–3 most relevant chunks (~1,200 chars max each)
 * so AI input token usage stays minimal on every request.
 */
export function selectTopRelevantPages(pages, question, requestedLimit = 3) {
  const nonEmpty = pages
    .map((p) => ({ page: p.page, text: compactText(p.text) }))
    .filter((p) => p.text.length > 0)
  if (nonEmpty.length === 0) return []

  const limit = Math.max(MIN_SELECTED_CHUNKS, Math.min(MAX_SELECTED_CHUNKS, Number(requestedLimit) || 3))
  if (nonEmpty.length <= limit) {
    return enforceBudget(
      nonEmpty.map((p) => ({ ...p, score: 1, excerpt: p.text.slice(0, 180) })),
    )
  }

  const qLower = question.toLowerCase().trim()
  const qTokens = tokenize(question)
  const uniqueQ = Array.from(new Set(qTokens))

  const docFreq = new Map()
  const pageTokensList = nonEmpty.map((p) => {
    const toks = tokenize(p.text)
    const set = new Set(toks)
    for (const tok of uniqueQ) {
      if (set.has(tok)) docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1)
    }
    return { page: p.page, text: p.text, tokens: toks, lower: p.text.toLowerCase() }
  })

  const N = nonEmpty.length
  const scored = pageTokensList.map((entry) => {
    let score = 0
    const freq = new Map()
    for (const t of entry.tokens) freq.set(t, (freq.get(t) ?? 0) + 1)

    for (const term of uniqueQ) {
      const tf = freq.get(term) ?? 0
      if (tf > 0) {
        const df = docFreq.get(term) ?? 1
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5))
        score += idf * (1 + Math.log1p(tf))
      }
    }

    for (let i = 0; i < qTokens.length - 1; i += 1) {
      const bigram = `${qTokens[i]} ${qTokens[i + 1]}`
      if (entry.lower.includes(bigram)) score += 2.5
    }
    if (qLower.length >= 6 && entry.lower.includes(qLower)) score += 4

    if (score === 0 && /summar|overview|key concept|exam|important|10-mark|5-mark/.test(qLower)) {
      score = Math.max(0.1, 1 - entry.page / (N + 2))
    }

    return { page: entry.page, text: entry.text, score: Number(score.toFixed(2)), excerpt: buildExcerpt(entry.text, uniqueQ) }
  })

  scored.sort((a, b) => b.score - a.score || a.page - b.page)
  const chosen = scored.slice(0, limit).sort((a, b) => a.page - b.page)
  return enforceBudget(chosen)
}

function assertConfigured() {
  const cfg = getFreeModelConfig()
  if (!cfg.configured) {
    throw new TutorApiError(
      503,
      `FreeModel is not configured on the server. Missing Amplify environment variable(s): ${cfg.missing.join(', ')}.`,
      { code: 'missing_freemodel_config' },
    )
  }
  return cfg
}

async function callFreeModelChat({ messages, temperature = 0.2, maxTokens = 220, jsonMode = false }) {
  const cfg = assertConfigured()
  const body = {
    model: cfg.model,
    messages,
    temperature,
    max_tokens: maxTokens,
  }
  if (jsonMode) body.response_format = { type: 'json_object' }

  let resp
  try {
    resp = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    })
  } catch (err) {
    console.error(`[freemodel] Network error calling ${cfg.endpoint} (model=${cfg.model}):`, err?.message || err)
    throw new TutorApiError(
      502,
      `Could not reach FreeModel endpoint (${cfg.endpoint}). Check FREEMODEL_BASE_URL.`,
      { code: 'freemodel_unreachable' },
    )
  }

  if (!resp.ok) {
    const rawBody = await resp.text().catch(() => '')
    const retryAfter = Number(resp.headers.get('retry-after')) || null
    console.error(
      `[freemodel] HTTP ${resp.status} from ${cfg.endpoint} (model=${cfg.model}): ${rawBody.slice(0, 1000)}`,
    )
    let upstreamMsg = rawBody.slice(0, 300).trim()
    try {
      const parsed = JSON.parse(rawBody)
      upstreamMsg = parsed?.error?.message || parsed?.message || upstreamMsg
    } catch {
      /* keep raw */
    }
    if (resp.status === 429) {
      throw new TutorApiError(
        429,
        `FreeModel rate limit reached (HTTP 429). ${upstreamMsg || 'Wait a few seconds and retry.'}`,
        { code: 'rate_limited', retryAfterSeconds: retryAfter ?? 15, upstreamStatus: 429 },
      )
    }
    if (jsonMode && resp.status === 400 && /response_format|json/i.test(rawBody)) {
      return callFreeModelChat({ messages, temperature, maxTokens, jsonMode: false })
    }
    throw new TutorApiError(
      resp.status >= 400 && resp.status < 600 ? resp.status : 502,
      `FreeModel API error (HTTP ${resp.status}): ${upstreamMsg || 'Request rejected.'}`,
      { code: 'freemodel_error', upstreamStatus: resp.status },
    )
  }

  const data = await resp.json()
  const content = data?.choices?.[0]?.message?.content ?? ''
  const text =
    typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
        ? content.map((c) => c.text ?? '').join('').trim()
        : ''
  if (!text) {
    console.error(`[freemodel] Empty completion from ${cfg.endpoint} (model=${cfg.model})`)
    throw new TutorApiError(502, 'FreeModel returned an empty response. Please try again.', { code: 'empty_response' })
  }
  return {
    text,
    model: data?.model || cfg.model,
    usage: data?.usage ?? null,
  }
}

export async function answerQuestionWithFreeModel({
  question,
  title = 'Uploaded Study Material',
  resourceId = null,
  pdfBuffer = null,
  preExtractedPages = null,
  history = [],
  maxPages = 3,
  mode = 'quick',
}) {
  if (!question || typeof question !== 'string' || !question.trim()) {
    throw new TutorApiError(400, 'Please enter a question.', { code: 'empty_question' })
  }

  const selectedMode = ANSWER_MODES[mode] ? mode : 'quick'
  const modeMeta = ANSWER_MODES[selectedMode]

  // Check 0-token response cache first!
  const cacheKey = buildCacheKey(resourceId || title, question, selectedMode)
  const cached = getCachedAnswer(cacheKey)
  if (cached) {
    return {
      ...cached,
      cached: true,
      tokens_used: 0,
    }
  }

  const allPages =
    Array.isArray(preExtractedPages) && preExtractedPages.length > 0
      ? preExtractedPages
      : await extractPdfPages(pdfBuffer)

  // Strictly cap to top 2–3 most relevant chunks (~1,200 chars each).
  const selected = selectTopRelevantPages(allPages, question, maxPages)
  if (selected.length === 0) {
    throw new TutorApiError(
      422,
      'No readable text could be extracted from this PDF. It may be a scanned image PDF without embedded text.',
      { code: 'no_extractable_text' },
    )
  }

  const contextBlock = selected.map((p) => `[Page ${p.page}] ${p.text}`).join('\n')
  const systemPrompt = `${STRICT_GROUNDING_RULE} ${modeMeta.instruction}`

  const messages = [{ role: 'system', content: systemPrompt }]

  // Keep only the last 2 turns; exclude long previous AI answers.
  if (Array.isArray(history)) {
    const recent = history.filter((m) => m && typeof m.content === 'string' && m.content.trim()).slice(-MAX_HISTORY_TURNS)
    for (const msg of recent) {
      const isAssistant = msg.role === 'assistant'
      messages.push({
        role: isAssistant ? 'assistant' : 'user',
        content: compactText(msg.content).slice(0, isAssistant ? MAX_PREV_ASSISTANT_CHARS : 300),
      })
    }
  }

  messages.push({
    role: 'user',
    content: `NOTES (${title}):\n${contextBlock}\nQ: ${compactText(question)}`,
  })

  const result = await callFreeModelChat({
    messages,
    temperature: 0.2,
    maxTokens: modeMeta.maxTokens,
  })

  const payload = {
    answer: result.text,
    model: result.model,
    mode: selectedMode,
    mode_label: modeMeta.label,
    max_tokens: modeMeta.maxTokens,
    total_pages: allPages.length,
    pages_sent: selected.map((p) => p.page),
    citations: selected.map((p) => ({
      page: p.page,
      score: p.score,
      excerpt: p.excerpt,
    })),
    cached: false,
    tokens_used: result.usage?.total_tokens ?? null,
    usage: result.usage,
  }

  setCachedAnswer(cacheKey, payload)
  return payload
}

function parsePageRangeFocus(focus, totalPages) {
  if (!focus || typeof focus !== 'string') return null
  const match = focus.match(/\b(?:pages?|pp?\.?)\s*(\d+)\s*(?:-|–|—|to)\s*(\d+)\b/i)
  if (match) {
    const start = Math.max(1, Math.min(totalPages, Number(match[1])))
    const end = Math.max(start, Math.min(totalPages, Number(match[2])))
    return { start, end }
  }
  const single = focus.match(/\b(?:page|p\.?)\s*(\d+)\b/i)
  if (single) {
    const p = Math.max(1, Math.min(totalPages, Number(single[1])))
    return { start: p, end: p }
  }
  return null
}

function normalizeQuizArray(rawText, expectedCount) {
  let cleaned = rawText.trim()
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim()
  }
  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    const start = cleaned.indexOf('[')
    const end = cleaned.lastIndexOf(']')
    if (start >= 0 && end > start) {
      parsed = JSON.parse(cleaned.slice(start, end + 1))
    } else {
      throw new TutorApiError(502, 'FreeModel returned malformed quiz JSON. Please click Generate again.', {
        code: 'invalid_quiz_json',
      })
    }
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.questions) ? parsed.questions : []
  const normalized = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const question = String(item.question ?? item.prompt ?? '').trim()
    const options = Array.isArray(item.options)
      ? item.options.map((o) => String(o ?? '').trim()).filter(Boolean).slice(0, 4)
      : []
    if (!question || options.length < 4) continue
    let correctIndex = Number(item.correctIndex ?? item.correct_index ?? 0)
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) correctIndex = 0
    const explanation = String(item.explanation ?? 'Grounded in study notes.').trim()
    normalized.push({ question, options, correctIndex, explanation })
  }
  if (normalized.length === 0) {
    throw new TutorApiError(502, 'Could not extract valid MCQs from the FreeModel response.', { code: 'empty_quiz' })
  }
  return normalized.slice(0, expectedCount)
}

function buildGroundedFallbackMcqs(contextPages, expectedCount, difficulty, title) {
  const sentences = []
  for (const p of contextPages) {
    const rawParts = String(p.text || '')
      .split(/(?<=[.!?])\s+|\s*;\s*/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 36 && s.length <= 240)
    for (const part of rawParts) {
      sentences.push({ page: p.page, text: part })
    }
  }
  if (sentences.length === 0) {
    return [
      {
        question: `Which study resource is referenced for this ${difficulty} practice question?`,
        options: [title, 'Unrelated external syllabus', 'Archived attendance register', 'Blank draft template'],
        correctIndex: 0,
        explanation: `This question is grounded in the selected notes for ${title} [Page ${contextPages[0]?.page || 1}].`,
      },
    ]
  }

  const pickKeyPhrase = (text) => {
    const colon = text.indexOf(':')
    if (colon > 2 && colon < 48) return text.slice(0, colon).trim()
    const words = text.split(/\s+/).filter((w) => w.length > 3)
    return words.slice(0, 4).join(' ').replace(/[.,;:!?]+$/, '')
  }

  const distractorsPool = [
    'It only applies when the system is completely offline without memory.',
    'It disables security checks and replaces all indexes with random scans.',
    'It is a deprecated legacy step skipped in modern implementations.',
    'It stores raw unvalidated data directly in browser CSS stylesheets.',
    'It always requires manual hardware rewiring after every request.',
    'It replaces structured storage with ephemeral plaintext console logs.',
  ]

  const targetCount = Math.min(expectedCount, Math.max(1, sentences.length))
  const out = []
  for (let i = 0; i < targetCount; i += 1) {
    const item = sentences[i % sentences.length]
    const topicLabel = pickKeyPhrase(item.text)
    const correctChoice = item.text.length > 130 ? `${item.text.slice(0, 127).trim()}…` : item.text
    const wrongChoices = []
    for (let k = 0; k < 3; k += 1) {
      wrongChoices.push(distractorsPool[(i + k) % distractorsPool.length])
    }
    const correctIndex = i % 4
    const options = [...wrongChoices]
    options.splice(correctIndex, 0, correctChoice)

    out.push({
      question:
        difficulty === 'Hard'
          ? `According to the study notes on "${topicLabel}", which statement is technically accurate?`
          : `Which statement best matches "${topicLabel}" in ${title}?`,
      options: options.slice(0, 4),
      correctIndex,
      explanation: `Directly stated in the provided notes [Page ${item.page}].`,
    })
  }
  return out
}

export async function generateQuizQuestionsWithFreeModel({
  pdfBuffer = null,
  preExtractedPages = null,
  title = 'PDF Study Material',
  questionCount = 5,
  difficulty = 'Medium',
  focus = '',
  existingQuestions = [],
}) {
  // Default compact 5 MCQs; enforce strict max_tokens: 700 for token savings.
  const count = [5, 10, 15, 20].includes(Number(questionCount))
    ? Number(questionCount)
    : Math.max(1, Math.min(20, Number(questionCount) || 5))
  const safeDifficulty = ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium'

  const allPages =
    Array.isArray(preExtractedPages) && preExtractedPages.length > 0
      ? preExtractedPages
      : await extractPdfPages(pdfBuffer)

  const nonEmpty = allPages
    .map((p) => ({ page: p.page, text: compactText(p.text) }))
    .filter((p) => p.text.length > 0)
  if (nonEmpty.length === 0) {
    throw new TutorApiError(422, 'No readable text could be extracted from this PDF.', {
      code: 'no_extractable_text',
    })
  }

  const pageRange = parsePageRangeFocus(focus, allPages.length)
  let chosenPages
  if (pageRange) {
    chosenPages = nonEmpty.filter((p) => p.page >= pageRange.start && p.page <= pageRange.end).slice(0, 3)
    if (chosenPages.length === 0) chosenPages = nonEmpty.slice(0, 3)
  } else if (focus && focus.trim()) {
    chosenPages = selectTopRelevantPages(nonEmpty, focus, 3)
  } else {
    // Low-token spread: pick 3 evenly spaced pages across the document.
    const maxSample = Math.min(3, nonEmpty.length)
    const step = nonEmpty.length / maxSample
    const sampled = []
    for (let i = 0; i < maxSample; i += 1) {
      sampled.push(nonEmpty[Math.min(nonEmpty.length - 1, Math.floor(i * step))])
    }
    chosenPages = sampled
  }

  const contextPages = enforceBudget(chosenPages, MAX_TOTAL_CONTEXT_CHARS, MAX_CHUNK_CHARS)
  const contextBlock = contextPages.map((p) => `[Page ${p.page}] ${p.text}`).join('\n')
  const avoidList = Array.isArray(existingQuestions)
    ? existingQuestions.map((q) => String(q ?? '').trim()).filter(Boolean).slice(-10)
    : []

  const maxTokens = count <= 5 ? QUIZ_MAX_TOKENS : Math.min(1800, QUIZ_MAX_TOKENS + (count - 5) * 90)
  const systemPrompt =
    'Return ONLY JSON {"questions":[{"question":str,"options":[4 str],"correctIndex":0-3,"explanation":"1-sentence reason with [Page X]"}]}. Strictly grounded in NOTES.'

  const userPrompt = [
    `Title: ${title} | Count: ${count} | Difficulty: ${safeDifficulty}`,
    focus?.trim() ? `Focus: ${focus.trim()}` : '',
    avoidList.length ? `Avoid repeats: ${avoidList.join(' | ')}` : '',
    `NOTES:\n${contextBlock}`,
  ]
    .filter(Boolean)
    .join('\n')

  try {
    const result = await callFreeModelChat({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.55,
      maxTokens,
      jsonMode: true,
    })

    const questions = normalizeQuizArray(result.text, count)
    return {
      title: `${title} — ${safeDifficulty} Practice Set`,
      difficulty: safeDifficulty,
      focus: focus?.trim() || null,
      total_pages: allPages.length,
      pages_used: contextPages.map((p) => p.page),
      max_tokens: maxTokens,
      model: result.model,
      fallback_used: false,
      questions,
      usage: result.usage,
    }
  } catch (err) {
    console.warn('[quiz-generate] FreeModel unavailable, using grounded PDF fallback:', err?.message || err)
    const fallbackQuestions = buildGroundedFallbackMcqs(contextPages, count, safeDifficulty, title)
    return {
      title: `${title} — ${safeDifficulty} Practice Set`,
      difficulty: safeDifficulty,
      focus: focus?.trim() || null,
      total_pages: allPages.length,
      pages_used: contextPages.map((p) => p.page),
      max_tokens: maxTokens,
      model: 'grounded-pdf-fallback',
      fallback_used: true,
      fallback_reason: err?.message || 'AI model temporarily busy; generated directly from PDF text chunks.',
      questions: fallbackQuestions,
      usage: null,
    }
  }
}
