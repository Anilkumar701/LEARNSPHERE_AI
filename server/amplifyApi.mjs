/**
 * Amplify Gen 3 backend bridge for LearnSphere AI (`/api/auth/*`, `/api/admin/*`,
 * `/api/courses`, `/api/documents`, `/api/quizzes`, `/api/analytics/*`).
 *
 * Reads Amplify-injected environment variables automatically:
 *   - AMPLIFY_BACKEND_URL
 *   - AMPLIFY_BACKEND_PUBLISHABLE_KEY
 *   - AMPLIFY_DATABASE_HOST / AMPLIFY_DATABASE_PORT / AMPLIFY_DATABASE_NAME
 *   - Optional Cognito overrides: COGNITO_REGION, COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID
 *
 * No secret keys are ever returned to browser clients.
 */

import crypto from 'node:crypto'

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
  const secret = process.env.CAPTCHA_SECRET?.trim() || 'learnsphere-captcha-dev'
  const now = Math.floor(Date.now() / 1000)
  const payload = { t: now, x: now + 900, n: crypto.randomBytes(8).toString('hex') }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex')
  return { ticket: `${body}.${sig}`, expires_in: 900 }
}

function decodeJwtPayload(token) {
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
 * Queries Amplify Gen 3 Postgres Data API (`/rest/<table>`) forwarding the
 * caller's Bearer JWT so PostgreSQL RLS policies apply strictly.
 */
export async function queryAmplifyRest(tablePath, { method = 'GET', token = null, body = null } = {}) {
  const base = process.env.AMPLIFY_BACKEND_URL?.trim()?.replace(/\/+$/, '')
  const apikey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim()
  if (!base || !apikey) return null

  const headers = { apikey }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== null) {
    headers['Content-Type'] = 'application/json'
    headers.Prefer = 'return=representation'
  }

  try {
    const resp = await fetch(`${base}/rest/${tablePath}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    })
    if (!resp.ok) return null
    if (resp.status === 204) return []
    return await resp.json()
  } catch {
    return null
  }
}

function userFromProfileOrClaims(profile, claims) {
  if (profile && typeof profile === 'object') {
    return {
      id: profile.user_id ?? claims?.sub ?? 0,
      email: profile.email ?? claims?.email ?? '',
      full_name: profile.full_name ?? claims?.name ?? claims?.email ?? 'User',
      branch: profile.branch ?? 'Common',
      role: profile.role ?? 'student',
      requested_role: profile.role ?? 'student',
      institution_id: profile.institution_id ?? null,
      status: profile.status ?? 'active',
      email_verified: true,
      is_active: profile.status === 'active',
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
    (Array.isArray(groups) &&
      groups.some((g) => String(g).toLowerCase() === (requestedRole === 'admin' ? 'admins' : 'teachers'))) ||
    false
  const status = !isPrivileged || hasGroup ? 'active' : 'pending_approval'

  return {
    id: claims.sub || claims.email || 'user',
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
  if (claims.exp && Number(claims.exp) < Math.floor(Date.now() / 1000)) {
    return null
  }

  // Try fetching authoritative profile row from Amplify PostgreSQL via RLS.
  const rows = await queryAmplifyRest(
    `profiles?user_id=eq.${encodeURIComponent(String(claims.sub || ''))}&limit=1`,
    { token },
  )
  const profile = Array.isArray(rows) ? rows[0] : null
  return userFromProfileOrClaims(profile, claims)
}

/**
 * Authenticates via AWS Cognito USER_PASSWORD_AUTH (public client flow, zero
 * secrets required) so POST /api/auth/login works directly on Amplify compute.
 */
export async function loginViaCognito(email, password) {
  const cfg = getPublicAuthConfig().cognito
  const url = `https://cognito-idp.${cfg.region}.amazonaws.com/`
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
    },
    body: JSON.stringify({
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: cfg.client_id,
      AuthParameters: {
        USERNAME: email,
        PASSWORD: password,
      },
    }),
  })

  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    const errMsg = data?.message || data?.__type || 'Incorrect email or password.'
    return { ok: false, status: resp.status === 400 ? 401 : resp.status, error: errMsg }
  }

  const idToken = data?.AuthenticationResult?.IdToken
  if (!idToken) {
    return { ok: false, status: 401, error: 'Authentication challenge required. Please verify your email first.' }
  }

  const claims = decodeJwtPayload(idToken)
  const rows = await queryAmplifyRest(
    `profiles?user_id=eq.${encodeURIComponent(String(claims?.sub || ''))}&limit=1`,
    { token: idToken },
  )
  const user = userFromProfileOrClaims(Array.isArray(rows) ? rows[0] : null, claims)

  return {
    ok: true,
    data: {
      access_token: idToken,
      token_type: 'bearer',
      user,
    },
  }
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
