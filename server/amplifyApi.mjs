/**
 * Fullstack AWS Amplify Gen 3 backend bridge for LearnSphere AI.
 *
 * Connects the Node `/api/*` compute server directly to:
 *   - AWS Amplify Gen 3 PostgreSQL Data API (via AMPLIFY_BACKEND_URL + AMPLIFY_BACKEND_PUBLISHABLE_KEY)
 *   - AWS Cognito User Pool (public client flows, zero IAM secret keys required)
 *   - AWS S3 presigned uploads (via BUCKET_NAME + BUCKET_REGION when connected)
 *   - FreeModel OpenAI-compatible API (via FREEMODEL_API_KEY, FREEMODEL_BASE_URL, FREEMODEL_MODEL)
 */

import crypto from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

export function getPublicAuthConfig() {
  const region = process.env.COGNITO_REGION?.trim() || 'ap-south-1'
  const userPoolId = process.env.COGNITO_USER_POOL_ID?.trim() || 'ap-south-1_3ECsnHKnw'
  const clientId = process.env.COGNITO_CLIENT_ID?.trim() || '5f80bfddpe7ukocahitlpb0c91'
  const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY?.trim() || '1x00000000000000000000AA'
  const captchaRequired = String(process.env.CAPTCHA_REQUIRED || 'false').toLowerCase() === 'true'

  return {
    provider: process.env.AUTH_PROVIDER?.trim() || 'cognito',
    cognito: {
      region,
      user_pool_id: userPoolId,
      client_id: clientId,
      domain: process.env.COGNITO_DOMAIN?.trim() || '',
    },
    captcha: {
      provider: 'turnstile',
      site_key: turnstileSiteKey,
      required: captchaRequired,
    },
    amplify_backend: {
      url: process.env.AMPLIFY_BACKEND_URL?.trim() || null,
      database_host_configured: Boolean(process.env.AMPLIFY_DATABASE_HOST?.trim()),
      database_name: process.env.AMPLIFY_DATABASE_NAME?.trim() || null,
    },
  }
}

export function getDatabaseStatus() {
  return {
    backend_url_configured: Boolean(process.env.AMPLIFY_BACKEND_URL?.trim()),
    publishable_key_configured: Boolean(process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim()),
    host_configured: Boolean(process.env.AMPLIFY_DATABASE_HOST?.trim()),
    port: process.env.AMPLIFY_DATABASE_PORT?.trim() || null,
    database_name: process.env.AMPLIFY_DATABASE_NAME?.trim() || null,
  }
}

export function createCaptchaTicket() {
  const secret = process.env.CAPTCHA_SECRET?.trim() || 'learnsphere-captcha-ticket'
  const now = Math.floor(Date.now() / 1000)
  const payload = { t: now, x: now + 900, n: crypto.randomBytes(8).toString('hex') }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex')
  return { ticket: `${body}.${sig}`, expires_in: 900 }
}

export function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length < 2) return null
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
  } catch {
    return null
  }
}

function mapGroupsToRole(groups, requestedRole) {
  const list = Array.isArray(groups) ? groups.map((g) => String(g).toLowerCase()) : []
  if (list.includes('admins')) return 'admin'
  if (list.includes('teachers')) return 'teacher'
  if (list.includes('students')) return 'student'
  const req = String(requestedRole || 'student').toLowerCase()
  return req === 'admin' || req === 'teacher' ? req : 'student'
}

export function extractBearerToken(req) {
  const auth = req.headers.authorization || ''
  if (!auth.toLowerCase().startsWith('bearer ')) return null
  return auth.slice(7).trim() || null
}

/**
 * Queries Amplify Gen 3 PostgreSQL Data API (`/rest/<table>`) forwarding the
 * caller's Bearer JWT so PostgreSQL RLS policies are enforced strictly.
 */
export async function queryAmplifyRest(
  tablePath,
  { method = 'GET', token = null, body = null, prefer = 'return=representation' } = {},
) {
  const base = process.env.AMPLIFY_BACKEND_URL?.trim()?.replace(/\/+$/, '')
  const apikey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim()
  if (!base || !apikey) return { ok: false, status: 503, data: null }

  const headers = { apikey }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== null) {
    headers['Content-Type'] = 'application/json'
    if (prefer) headers.Prefer = prefer
  }

  try {
    const resp = await fetch(`${base}/rest/${tablePath}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    })
    if (resp.status === 204) return { ok: true, status: 204, data: [] }
    const text = await resp.text()
    let data = null
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = text
      }
    }
    return { ok: resp.ok, status: resp.status, data }
  } catch (err) {
    console.error(`[amplify-rest] ${method} ${tablePath} failed:`, err?.message || err)
    return { ok: false, status: 502, data: null }
  }
}

export function normalizeProfileRow(profile, claims = null) {
  if (profile && typeof profile === 'object') {
    const role = profile.role ?? 'student'
    const status = profile.status ?? 'active'
    return {
      id: profile.user_id ?? profile.id ?? claims?.sub ?? '',
      user_id: profile.user_id ?? profile.id ?? claims?.sub ?? '',
      email: profile.email ?? claims?.email ?? '',
      full_name: profile.full_name ?? claims?.name ?? claims?.email ?? 'User',
      branch: profile.branch ?? 'Common',
      role,
      requested_role: profile.requested_role ?? role,
      institution_id: profile.institution_id ?? null,
      status,
      email_verified: true,
      is_active: status === 'active',
      xp: Number(profile.xp ?? 0),
      streak_days: Number(profile.streak_days ?? 0),
      created_at: profile.created_at ?? new Date().toISOString(),
    }
  }
  if (!claims) return null
  const requestedRole = String(claims['custom:requested_role'] || claims.role || 'student').toLowerCase()
  const groups = claims['cognito:groups'] || []
  const role = mapGroupsToRole(groups, requestedRole)
  const isPrivileged = requestedRole === 'teacher' || requestedRole === 'admin'
  const hasGroup =
    Array.isArray(groups) &&
    groups.some((g) => String(g).toLowerCase() === (requestedRole === 'admin' ? 'admins' : 'teachers'))
  const status = !isPrivileged || hasGroup ? 'active' : 'pending_approval'

  return {
    id: claims.sub || claims.email || 'user',
    user_id: claims.sub || claims.email || 'user',
    email: claims.email || '',
    full_name: claims.name || claims.email || 'User',
    branch: claims['custom:branch'] || 'CSE',
    role,
    requested_role: requestedRole === 'admin' || requestedRole === 'teacher' ? requestedRole : 'student',
    institution_id: claims['custom:institution_id'] || null,
    status,
    email_verified: Boolean(claims.email_verified ?? true),
    is_active: status === 'active',
    xp: 0,
    streak_days: 0,
    created_at: new Date().toISOString(),
  }
}

export async function getCurrentUserFromRequest(req) {
  const token = extractBearerToken(req)
  if (!token) return null
  const claims = decodeJwtPayload(token)
  if (!claims) return null
  if (claims.exp && Number(claims.exp) < Math.floor(Date.now() / 1000)) return null

  const res = await queryAmplifyRest(
    `profiles?user_id=eq.${encodeURIComponent(String(claims.sub || ''))}&limit=1`,
    { token },
  )
  const profile = res.ok && Array.isArray(res.data) ? res.data[0] : null
  return normalizeProfileRow(profile, claims)
}

// ---------------------------------------------------------------------------
// AWS Cognito Public Client Actions (zero IAM secret keys needed)
// ---------------------------------------------------------------------------

async function cognitoCall(target, payload) {
  const cfg = getPublicAuthConfig().cognito
  const url = `https://cognito-idp.${cfg.region}.amazonaws.com/`
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(payload),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const errMsg = data?.message || data?.__type || 'Authentication service error.'
    return { ok: false, status: resp.status === 400 ? 400 : resp.status, error: errMsg, code: data?.__type }
  }
  return { ok: true, status: resp.status, data }
}

export async function loginViaCognito(email, password) {
  const cfg = getPublicAuthConfig().cognito
  const res = await cognitoCall('InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: cfg.client_id,
    AuthParameters: { USERNAME: email, PASSWORD: password },
  })
  if (!res.ok) return { ok: false, status: 401, error: res.error }

  const idToken = res.data?.AuthenticationResult?.IdToken
  if (!idToken) {
    return { ok: false, status: 401, error: 'Email verification required before signing in.' }
  }

  const claims = decodeJwtPayload(idToken)
  const profRes = await queryAmplifyRest(
    `profiles?user_id=eq.${encodeURIComponent(String(claims?.sub || ''))}&limit=1`,
    { token: idToken },
  )
  const user = normalizeProfileRow(profRes.ok && Array.isArray(profRes.data) ? profRes.data[0] : null, claims)

  return {
    ok: true,
    data: { access_token: idToken, token_type: 'bearer', user },
  }
}

export async function signupViaCognito({ email, password, full_name, role, institution_id, captcha_ticket }) {
  const cfg = getPublicAuthConfig().cognito
  const attrs = [
    { Name: 'email', Value: email },
    { Name: 'name', Value: full_name },
    { Name: 'custom:requested_role', Value: role },
  ]
  if (role !== 'student' && institution_id) {
    attrs.push({ Name: 'custom:institution_id', Value: institution_id })
  }
  const clientMetadata = { requested_role: role }
  if (institution_id) clientMetadata.institution_id = institution_id
  if (captcha_ticket) clientMetadata.captcha_ticket = captcha_ticket

  const res = await cognitoCall('SignUp', {
    ClientId: cfg.client_id,
    Username: email,
    Password: password,
    UserAttributes: attrs,
    ClientMetadata: clientMetadata,
  })
  if (!res.ok) return res
  return {
    ok: true,
    data: {
      needs_confirmation: !res.data?.UserConfirmed,
      email,
      status: role === 'student' ? 'unconfirmed' : 'pending_approval',
      message: `We emailed a 6-digit verification code to ${email}.`,
      user_sub: res.data?.UserSub || null,
    },
  }
}

export async function confirmSignupViaCognito(email, code) {
  const cfg = getPublicAuthConfig().cognito
  const res = await cognitoCall('ConfirmSignUp', {
    ClientId: cfg.client_id,
    Username: email,
    ConfirmationCode: code,
  })
  if (!res.ok) return res
  return {
    ok: true,
    data: {
      message: 'Email verified! Please sign in to continue.',
      status: 'confirmed',
      access_token: null,
      token_type: 'bearer',
      user: null,
    },
  }
}

export async function resendCodeViaCognito(email) {
  const cfg = getPublicAuthConfig().cognito
  const res = await cognitoCall('ResendConfirmationCode', {
    ClientId: cfg.client_id,
    Username: email,
  })
  if (!res.ok) return res
  return {
    ok: true,
    data: {
      needs_confirmation: true,
      email,
      status: 'unconfirmed',
      message: 'A new 6-digit verification code has been sent.',
    },
  }
}

export async function forgotPasswordViaCognito(email) {
  const cfg = getPublicAuthConfig().cognito
  const res = await cognitoCall('ForgotPassword', {
    ClientId: cfg.client_id,
    Username: email,
  })
  if (!res.ok) return res
  return { ok: true, data: { message: 'If an account exists for that email, a 6-digit reset code has been sent.' } }
}

export async function confirmForgotPasswordViaCognito(email, code, newPassword) {
  const cfg = getPublicAuthConfig().cognito
  const res = await cognitoCall('ConfirmForgotPassword', {
    ClientId: cfg.client_id,
    Username: email,
    ConfirmationCode: code,
    Password: newPassword,
  })
  if (!res.ok) return res
  return { ok: true, data: { message: 'Password updated successfully. You can now sign in.' } }
}

/**
 * Admin user creation: registers user in Amplify Auth (when configured) or
 * Cognito, and inserts an active profile record in `public.profiles` returning 201.
 */
export async function createAdminUser(adminToken, body) {
  const email = String(body.email || '').trim().toLowerCase()
  const full_name = String(body.full_name || '').trim()
  const password = String(body.password || '')
  const role = ['student', 'teacher', 'admin'].includes(body.role) ? body.role : 'student'
  const branch = ['CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common'].includes(body.branch)
    ? body.branch
    : 'Common'
  const institution_id =
    body.institution_id && String(body.institution_id).trim()
      ? String(body.institution_id).trim()
      : role === 'student'
        ? null
        : `ADMIN-ADDED-${Date.now()}`

  if (!email || !full_name || password.length < 8) {
    return { ok: false, status: 400, error: 'Valid email, full name, and 8+ character password are required.' }
  }

  // Try creating via Cognito public SignUp first, fallback to Amplify Auth email sign-up.
  let userId = null
  const cognitoRes = await signupViaCognito({
    email,
    password,
    full_name,
    role,
    institution_id,
    captcha_ticket: createCaptchaTicket().ticket,
  })
  if (cognitoRes.ok && cognitoRes.data?.user_sub) {
    userId = cognitoRes.data.user_sub
  } else {
    const authBase = process.env.AMPLIFY_BACKEND_URL?.trim()?.replace(/\/+$/, '')
    const apikey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim()
    if (authBase && apikey) {
      try {
        const resp = await fetch(`${authBase}/auth/sign-up/email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey },
          body: JSON.stringify({ email, password, name: full_name }),
        })
        const data = await resp.json().catch(() => ({}))
        if (resp.ok && data?.user?.id) {
          userId = data.user.id
        } else if (!cognitoRes.ok) {
          return { ok: false, status: resp.status || 400, error: data?.message || cognitoRes.error }
        }
      } catch {
        if (!cognitoRes.ok) return { ok: false, status: 400, error: cognitoRes.error }
      }
    } else if (!cognitoRes.ok) {
      return { ok: false, status: 400, error: cognitoRes.error }
    }
  }

  const finalUserId = userId || `usr-${crypto.randomUUID()}`
  const profilePayload = {
    user_id: finalUserId,
    full_name,
    email,
    branch,
    role,
    institution_id,
    status: 'active',
    xp: 0,
    streak_days: 0,
  }

  const dbRes = await queryAmplifyRest('profiles', {
    method: 'POST',
    token: adminToken,
    body: profilePayload,
  })
  const row = dbRes.ok && Array.isArray(dbRes.data) && dbRes.data[0] ? dbRes.data[0] : profilePayload
  return {
    ok: true,
    status: 201,
    data: normalizeProfileRow(row),
  }
}

// ---------------------------------------------------------------------------
// PDF Chunk Indexing & Retrieval (`public.pdf_chunks`)
// ---------------------------------------------------------------------------

export async function savePdfChunksToDb({ sourceKey, sourceType, title, branch, semester, subject, pages, token }) {
  if (!Array.isArray(pages) || pages.length === 0) return 0
  const rows = pages
    .filter((p) => p.text && p.text.trim())
    .map((p) => ({
      source_key: sourceKey,
      source_type: sourceType || 'library',
      document_title: title || 'Study Material',
      branch: ['CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common'].includes(branch) ? branch : 'Common',
      semester: Math.max(1, Math.min(8, Number(semester) || 1)),
      subject: subject || 'General',
      page_number: p.page,
      chunk_text: p.text.slice(0, 8000),
    }))

  if (rows.length === 0) return 0
  const res = await queryAmplifyRest('pdf_chunks?on_conflict=source_key,page_number', {
    method: 'POST',
    token,
    body: rows,
    prefer: 'resolution=merge-duplicates,return=representation',
  })
  return res.ok && Array.isArray(res.data) ? res.data.length : 0
}

export async function fetchPdfChunksFromDb(sourceKey, token) {
  if (!sourceKey) return []
  const res = await queryAmplifyRest(
    `pdf_chunks?source_key=eq.${encodeURIComponent(sourceKey)}&select=page_number,chunk_text,document_title&order=page_number.asc`,
    { token },
  )
  if (!res.ok || !Array.isArray(res.data)) return []
  return res.data.map((row) => ({
    page: Number(row.page_number),
    text: String(row.chunk_text || ''),
    title: row.document_title,
  }))
}

// ---------------------------------------------------------------------------
// S3 Presigned Upload Helper
// ---------------------------------------------------------------------------

let _s3PresignClient = null
export async function createPresignedUploadUrl(s3Key, contentType = 'application/pdf') {
  const bucket = process.env.BUCKET_NAME?.trim()
  const region = process.env.BUCKET_REGION?.trim() || process.env.AWS_REGION?.trim() || 'ap-south-1'
  if (!bucket) return null
  if (!_s3PresignClient) {
    _s3PresignClient = new S3Client({ region })
  }
  const cmd = new PutObjectCommand({
    Bucket: bucket,
    Key: s3Key,
    ContentType: contentType,
    ServerSideEncryption: 'AES256',
  })
  const upload_url = await getSignedUrl(_s3PresignClient, cmd, { expiresIn: 300 })
  return { upload_url, s3_key: s3Key, expires_in: 300 }
}

export function emptyStudentAnalytics(user) {
  return {
    completion_percent: 0,
    study_minutes: 0,
    average_quiz_score: null,
    streak_days: Number(user?.streak_days ?? 0),
    quiz_attempts: 0,
    enrolled_count: 0,
    weak_topics: [],
    study_series: [],
    continue_learning: [],
    recent_scores: [],
  }
}
