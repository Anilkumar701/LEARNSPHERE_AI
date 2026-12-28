import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3'

export const ANSWER_MODES = {
  quick: {
    label: 'Quick Doubt',
    maxTokens: 700,
    instruction:
      'Give a concise, direct answer in 3-6 crisp sentences or short bullets. Cite exact page numbers like [Page X] after every key fact.',
  },
  five_mark: {
    label: '5-Mark Answer',
    maxTokens: 1200,
    instruction:
      'Format as a clear university **5-Mark Answer**: (1) brief Definition/Introduction, (2) 4-5 concise numbered key points with bold headings, (3) one short example/takeaway. Cite exact page numbers like [Page X] after every key fact.',
  },
  ten_mark: {
    label: '10-Mark Exam Answer',
    maxTokens: 2200,
    instruction:
      'Format as a comprehensive university **10-Mark Exam Answer** in Markdown: (1) **Introduction & Definition**, (2) **Detailed Core Concepts** with structured subheadings and bullet points, (3) **Key Mechanisms / Steps / Principles / Comparisons** (use a Markdown table or ASCII diagram where helpful), (4) **Practical Applications / Significance**, (5) **Conclusion**. Cite exact page numbers like [Page X] after every key fact.',
  },
}

const STRICT_GROUNDING_RULE =
  'Answer ONLY using the provided PDF study material. Cite exact page numbers like [Page X] after every key fact. If the answer is not in the notes, say so clearly.'

// Keep total prompt text bounded and token-efficient.
const MAX_SELECTED_PAGES = 8
const MIN_SELECTED_PAGES = 5
const MAX_CONTEXT_CHARS = 18_000
const MAX_PAGE_CHARS = 3_200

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

export function getFreeModelConfig() {
  let apiKey = (process.env.FREEMODEL_API_KEY || '').trim()
  if ((apiKey.startsWith('"') && apiKey.endsWith('"')) || (apiKey.startsWith("'") && apiKey.endsWith("'"))) {
    apiKey = apiKey.slice(1, -1).trim()
  }
  apiKey = apiKey.replace(/^Bearer\s+/i, '').trim()
  const rawBaseUrl = (process.env.FREEMODEL_BASE_URL || '').trim()
  const model = (process.env.FREEMODEL_MODEL || '').trim()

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
function getS3Client() {
  if (!_s3Client) {
    _s3Client = new S3Client({ region: process.env.BUCKET_REGION || process.env.AWS_REGION || 'ap-south-1' })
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
  const bucket = process.env.BUCKET_NAME?.trim()
  if (!bucket) {
    throw new TutorApiError(
      503,
      'S3 storage integration is not configured on this server (missing BUCKET_NAME). Attach the PDF directly to ask questions.',
      { code: 's3_not_configured' },
    )
  }
  const safeKey = validateS3Key(s3Key)
  const resp = await getS3Client().send(new GetObjectCommand({ Bucket: bucket, Key: safeKey }))
  if (!resp.Body) {
    throw new TutorApiError(404, 'PDF object not found in S3 storage.', { code: 'not_found' })
  }
  const bytes = await resp.Body.transformToByteArray()
  return Buffer.from(bytes)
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
      const text = textContent.items
        .map((item) => (typeof item.str === 'string' ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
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
  const lower = text.toLowerCase()
  for (const term of terms) {
    const idx = lower.indexOf(term)
    if (idx >= 0) {
      const start = Math.max(0, idx - 60)
      const end = Math.min(text.length, idx + 160)
      return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
    }
  }
  return text.slice(0, 220).trim() + (text.length > 220 ? '…' : '')
}

function enforceBudget(pages, maxChars = MAX_CONTEXT_CHARS, maxPerPage = MAX_PAGE_CHARS) {
  let remaining = maxChars
  const out = []
  for (const p of pages) {
    if (remaining <= 200) break
    const clipped = p.text.slice(0, Math.min(maxPerPage, remaining))
    remaining -= clipped.length
    out.push({ ...p, text: clipped })
  }
  return out
}

export function selectTopRelevantPages(pages, question, requestedLimit = 6) {
  const nonEmpty = pages.filter((p) => p.text && p.text.length > 0)
  if (nonEmpty.length === 0) return []

  const limit = Math.max(MIN_SELECTED_PAGES, Math.min(MAX_SELECTED_PAGES, Number(requestedLimit) || 6))
  if (nonEmpty.length <= limit) {
    return enforceBudget(
      nonEmpty.map((p) => ({
        ...p,
        score: 1,
        excerpt: p.text.slice(0, 220),
      })),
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

async function callFreeModelChat({ messages, temperature = 0.25, maxTokens = 1400, jsonMode = false }) {
  const cfg = assertConfigured()
  const body = {
    model: cfg.model,
    messages,
    temperature,
    max_tokens: maxTokens,
  }
  if (jsonMode) {
    body.response_format = { type: 'json_object' }
  }

  let resp
  try {
    resp = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
  } catch (err) {
    console.error(`[freemodel] Network error calling ${cfg.endpoint} (model=${cfg.model}):`, err?.message || err)
    throw new TutorApiError(
      502,
      `Could not reach FreeModel endpoint (${cfg.endpoint}). Check FREEMODEL_BASE_URL and network access.`,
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
      /* keep raw text */
    }

    if (resp.status === 429) {
      throw new TutorApiError(
        429,
        `FreeModel rate limit reached (HTTP 429). ${upstreamMsg || 'Please wait a few seconds and try again.'}`,
        { code: 'rate_limited', retryAfterSeconds: retryAfter ?? 15, upstreamStatus: 429 },
      )
    }

    // Retry once without response_format if the provider rejects json_object mode.
    if (jsonMode && resp.status === 400 && /response_format|json/i.test(rawBody)) {
      return callFreeModelChat({ messages, temperature, maxTokens, jsonMode: false })
    }

    throw new TutorApiError(
      resp.status >= 400 && resp.status < 600 ? resp.status : 502,
      `FreeModel API error (HTTP ${resp.status}): ${upstreamMsg || 'Request rejected by upstream provider.'}`,
      { code: 'freemodel_error', upstreamStatus: resp.status },
    )
  }

  const data = await resp.json()
  const content = data?.choices?.[0]?.message?.content ?? ''
  const text = typeof content === 'string' ? content.trim() : Array.isArray(content) ? content.map((c) => c.text ?? '').join('').trim() : ''
  if (!text) {
    console.error(`[freemodel] Empty completion from ${cfg.endpoint} (model=${cfg.model}):`, JSON.stringify(data).slice(0, 500))
    throw new TutorApiError(502, 'FreeModel returned an empty response. Please try again.', {
      code: 'empty_response',
    })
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
  pdfBuffer = null,
  preExtractedPages = null,
  history = [],
  maxPages = 6,
  mode = 'quick',
}) {
  if (!question || typeof question !== 'string' || !question.trim()) {
    throw new TutorApiError(400, 'Please enter a question.', { code: 'empty_question' })
  }

  const selectedMode = ANSWER_MODES[mode] ? mode : 'quick'
  const modeMeta = ANSWER_MODES[selectedMode]

  const allPages =
    Array.isArray(preExtractedPages) && preExtractedPages.length > 0
      ? preExtractedPages
      : await extractPdfPages(pdfBuffer)
  const selected = selectTopRelevantPages(allPages, question, maxPages)
  if (selected.length === 0) {
    throw new TutorApiError(
      422,
      'No readable text could be extracted from this PDF. It may be a scanned image PDF without embedded text.',
      { code: 'no_extractable_text' },
    )
  }

  const contextBlock = selected.map((p) => `--- [Page ${p.page}] ---\n${p.text}`).join('\n\n')
  const systemPrompt = `${STRICT_GROUNDING_RULE}\n\n${modeMeta.instruction}`

  const messages = [{ role: 'system', content: systemPrompt }]
  if (Array.isArray(history)) {
    for (const msg of history.slice(-6)) {
      if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue
      messages.push({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: msg.content.trim().slice(0, 1500),
      })
    }
  }

  messages.push({
    role: 'user',
    content: [
      `PDF Title: ${title}`,
      `Answer Mode: ${modeMeta.label}`,
      `Total Pages: ${allPages.length} (providing top ${selected.length} relevant pages: ${selected.map((p) => p.page).join(', ')})`,
      '',
      'PDF STUDY MATERIAL:',
      contextBlock,
      '',
      `STUDENT QUESTION: ${question.trim()}`,
    ].join('\n'),
  })

  const result = await callFreeModelChat({
    messages,
    temperature: 0.25,
    maxTokens: modeMeta.maxTokens,
  })

  return {
    answer: result.text,
    model: result.model,
    mode: selectedMode,
    mode_label: modeMeta.label,
    total_pages: allPages.length,
    pages_sent: selected.map((p) => p.page),
    citations: selected.map((p) => ({
      page: p.page,
      score: p.score,
      excerpt: p.excerpt,
    })),
    usage: result.usage,
  }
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
    const explanation = String(item.explanation ?? 'Grounded in the provided PDF study material.').trim()
    normalized.push({ question, options, correctIndex, explanation })
  }

  if (normalized.length === 0) {
    throw new TutorApiError(502, 'Could not extract valid multiple-choice questions from the FreeModel response.', {
      code: 'empty_quiz',
    })
  }
  return normalized.slice(0, expectedCount)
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
  const count = [5, 10, 15, 20].includes(Number(questionCount))
    ? Number(questionCount)
    : Math.max(1, Math.min(20, Number(questionCount) || 5))
  const safeDifficulty = ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium'

  const allPages =
    Array.isArray(preExtractedPages) && preExtractedPages.length > 0
      ? preExtractedPages
      : await extractPdfPages(pdfBuffer)
  const nonEmpty = allPages.filter((p) => p.text && p.text.length > 0)
  if (nonEmpty.length === 0) {
    throw new TutorApiError(
      422,
      'No readable text could be extracted from this PDF. It may be a scanned image PDF without embedded text.',
      { code: 'no_extractable_text' },
    )
  }

  const pageRange = parsePageRangeFocus(focus, allPages.length)
  let chosenPages
  if (pageRange) {
    chosenPages = nonEmpty.filter((p) => p.page >= pageRange.start && p.page <= pageRange.end).slice(0, 12)
    if (chosenPages.length === 0) chosenPages = nonEmpty.slice(0, 8)
  } else if (focus && focus.trim()) {
    chosenPages = selectTopRelevantPages(allPages, focus, 8)
  } else {
    const maxSample = Math.min(10, nonEmpty.length)
    const step = nonEmpty.length / maxSample
    const sampled = []
    for (let i = 0; i < maxSample; i += 1) {
      sampled.push(nonEmpty[Math.min(nonEmpty.length - 1, Math.floor(i * step))])
    }
    chosenPages = sampled
  }

  const contextPages = enforceBudget(chosenPages, 24_000, 3_500)
  const contextBlock = contextPages.map((p) => `--- [Page ${p.page}] ---\n${p.text}`).join('\n\n')
  const avoidList = Array.isArray(existingQuestions)
    ? existingQuestions.map((q) => String(q ?? '').trim()).filter(Boolean).slice(-30)
    : []

  const difficultyGuidance =
    safeDifficulty === 'Hard'
      ? 'University exam level: analytical, scenario-based, and conceptual application questions.'
      : safeDifficulty === 'Easy'
        ? 'Clear definitions, key terms, and foundational facts.'
        : 'Balanced mix of conceptual understanding, comparisons, and applied recall.'

  const systemPrompt = [
    'You are an expert university examiner creating multiple-choice practice quizzes.',
    'Generate questions grounded STRICTLY in the provided PDF study material.',
    'Return ONLY a valid JSON object shaped as {"questions": [...]} where every item has:',
    '- "question": string',
    '- "options": array of exactly 4 distinct answer strings',
    '- "correctIndex": integer 0, 1, 2, or 3',
    '- "explanation": detailed explanation of why the answer is correct, citing exact page numbers like [Page X]',
  ].join('\n')

  const userPrompt = [
    `PDF Title: ${title}`,
    `Total Pages: ${allPages.length} (using ${contextPages.length} pages: ${contextPages.map((p) => p.page).join(', ')})`,
    `Requested Questions: ${count}`,
    `Difficulty: ${safeDifficulty} — ${difficultyGuidance}`,
    focus?.trim() ? `Topic / Page Focus: ${focus.trim()}` : '',
    avoidList.length > 0
      ? `DO NOT repeat or closely paraphrase any of these previously generated questions:\n${avoidList.map((q, i) => `${i + 1}. ${q}`).join('\n')}`
      : '',
    '',
    'PDF STUDY MATERIAL:',
    contextBlock,
    '',
    `Return {"questions": [...]} with exactly ${count} unique multiple-choice questions now.`,
  ]
    .filter(Boolean)
    .join('\n')

  const result = await callFreeModelChat({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.6,
    maxTokens: Math.min(8192, Math.max(2048, count * 320)),
    jsonMode: true,
  })

  const questions = normalizeQuizArray(result.text, count)
  return {
    title: `${title} — ${safeDifficulty} Practice Set`,
    difficulty: safeDifficulty,
    focus: focus?.trim() || null,
    total_pages: allPages.length,
    pages_used: contextPages.map((p) => p.page),
    model: result.model,
    questions,
    usage: result.usage,
  }
}
