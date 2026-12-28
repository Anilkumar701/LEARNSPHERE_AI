/**
 * Fullstack AWS Amplify Gen 3 backend bridge for LearnSphere AI.
 *
 * Connects the Node `/api/*` compute server directly to:
 *   - AWS Cognito User Pool (cryptographic RS256 JWKS JWT verification + public client auth flows)
 *   - AWS Amplify Gen 3 PostgreSQL (via `@aws-amplifygen3/backend-client-js` & `@aws-amplifygen3/auth-js/server`
 *     using AWS SigV4 `service_role`, server-side only, strictly after verifying caller JWT + RBAC)
 *   - Amazon S3 presigned uploads & downloads (`BUCKET_NAME` / `S3_BUCKET_NAME` + `BUCKET_REGION`)
 */

import crypto from 'node:crypto'
import { createServerAdmin } from '@aws-amplifygen3/auth-js/server'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const VALID_BRANCHES = ['CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common']
const VALID_ROLES = ['student', 'teacher', 'admin']
const VALID_STATUSES = ['pending_approval', 'active', 'rejected']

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

export function getS3Config() {
  const bucket = process.env.BUCKET_NAME?.trim() || process.env.S3_BUCKET_NAME?.trim() || ''
  const region =
    process.env.BUCKET_REGION?.trim() ||
    process.env.S3_REGION?.trim() ||
    process.env.AWS_REGION?.trim() ||
    'ap-south-1'
  const missing = []
  if (!bucket) missing.push('BUCKET_NAME (or S3_BUCKET_NAME)')
  return { bucket, region, configured: Boolean(bucket), missing }
}

export function createCaptchaTicket() {
  const secret = process.env.CAPTCHA_SECRET?.trim() || 'learnsphere-captcha-ticket'
  const now = Math.floor(Date.now() / 1000)
  const payload = { t: now, x: now + 900, n: crypto.randomBytes(8).toString('hex') }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex')
  return { ticket: `${body}.${sig}`, expires_in: 900 }
}

// ---------------------------------------------------------------------------
// Cognito RS256 JWKS JWT Verification
// ---------------------------------------------------------------------------

const JWKS_TTL_MS = 60 * 60 * 1000 // 1 hour
let _jwksCache = { issuer: null, fetchedAt: 0, keys: new Map() }

function getCognitoIssuer() {
  const { region, user_pool_id } = getPublicAuthConfig().cognito
  return `https://cognito-idp.${region}.amazonaws.com/${user_pool_id}`
}

async function fetchCognitoJwks(issuer, force = false) {
  if (!force && _jwksCache.issuer === issuer && Date.now() - _jwksCache.fetchedAt < JWKS_TTL_MS && _jwksCache.keys.size > 0) {
    return _jwksCache.keys
  }
  const resp = await fetch(`${issuer}/.well-known/jwks.json`, { method: 'GET' })
  if (!resp.ok) {
    throw new Error(`Failed to fetch Cognito JWKS (HTTP ${resp.status}).`)
  }
  const json = await resp.json()
  const map = new Map()
  for (const jwk of Array.isArray(json?.keys) ? json.keys : []) {
    if (!jwk?.kid) continue
    try {
      const pubKey = crypto.createPublicKey({ key: jwk, format: 'jwk' })
      map.set(jwk.kid, pubKey)
    } catch {
      /* skip unsupported key */
    }
  }
  _jwksCache = { issuer, fetchedAt: Date.now(), keys: map }
  return map
}

export function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
  } catch {
    return null
  }
}

function decodeJwtHeader(token) {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const padded = parts[0].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'))
  } catch {
    return null
  }
}

/**
 * Verifies a Cognito RS256 ID or Access JWT against the User Pool's public JWKS.
 * Checks cryptographic signature, issuer, client/audience, token_use, and expiry.
 */
export async function verifyCognitoJwt(token) {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null

  const header = decodeJwtHeader(token)
  const payload = decodeJwtPayload(token)
  if (!header || !payload || header.alg !== 'RS256' || !header.kid) return null

  const now = Math.floor(Date.now() / 1000)
  if (!payload.exp || Number(payload.exp) <= now) return null

  const { client_id } = getPublicAuthConfig().cognito
  const issuer = getCognitoIssuer()
  if (payload.iss !== issuer) return null

  const tokenUse = payload.token_use
  if (tokenUse === 'id') {
    if (payload.aud !== client_id) return null
  } else if (tokenUse === 'access') {
    if (payload.client_id !== client_id) return null
  } else {
    return null
  }

  try {
    let keys = await fetchCognitoJwks(issuer, false)
    let pubKey = keys.get(header.kid)
    if (!pubKey) {
      keys = await fetchCognitoJwks(issuer, true)
      pubKey = keys.get(header.kid)
    }
    if (!pubKey) return null

    const signingInput = `${parts[0]}.${parts[1]}`
    const sigBuf = Buffer.from(parts[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const valid = crypto.verify('RSA-SHA256', Buffer.from(signingInput, 'utf8'), pubKey, sigBuf)
    return valid ? payload : null
  } catch (err) {
    console.error('[auth] Cognito JWT verification error:', err?.message || err)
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

// ---------------------------------------------------------------------------
// Amplify Gen 3 Server-Side `service_role` DB & Auth Clients (SigV4 signed)
// ---------------------------------------------------------------------------

let _adminDb = null
let _serverAdminAuth = null

export function getAdminDbClient() {
  const base = process.env.AMPLIFY_BACKEND_URL?.trim()?.replace(/\/+$/, '')
  if (!base) return null
  if (!_adminDb) {
    _adminDb = createClient(base, {
      awsCredentialsProvider: fromNodeProviderChain(),
    })
  }
  return _adminDb
}

export function getServerAdminAuth() {
  const base = process.env.AMPLIFY_BACKEND_URL?.trim()?.replace(/\/+$/, '')
  if (!base) return null
  if (!_serverAdminAuth) {
    _serverAdminAuth = createServerAdmin({
      baseUrl: `${base}/auth`,
    })
  }
  return _serverAdminAuth
}

/**
 * Legacy REST proxy helper forwarding a caller JWT (or publishable key).
 * For Cognito-authenticated admin/profile sync routes, use `getAdminDbClient()`
 * strictly after `verifyCognitoJwt()` + RBAC enforcement.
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
    const role = VALID_ROLES.includes(profile.role) ? profile.role : 'student'
    const status = VALID_STATUSES.includes(profile.status) ? profile.status : 'active'
    return {
      id: profile.user_id ?? profile.id ?? claims?.sub ?? '',
      user_id: profile.user_id ?? profile.id ?? claims?.sub ?? '',
      email: profile.email ?? claims?.email ?? '',
      full_name: profile.full_name ?? claims?.name ?? claims?.email ?? 'User',
      branch: VALID_BRANCHES.includes(profile.branch) ? profile.branch : 'Common',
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
    branch: VALID_BRANCHES.includes(claims['custom:branch']) ? claims['custom:branch'] : 'CSE',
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

async function ensureAuthUserIdByEmail(email, fullName) {
  const adminAuth = getServerAdminAuth()
  if (!adminAuth) return null
  const normalizedEmail = String(email || '').trim().toLowerCase()
  if (!normalizedEmail) return null

  const found = await adminAuth.listUsers({ search: { field: 'email', value: normalizedEmail }, limit: 10 })
  const exact = found?.data?.users?.find((u) => String(u.email || '').toLowerCase() === normalizedEmail)
  if (exact?.id) return exact.id

  const randomPwd = `Ls!${crypto.randomBytes(16).toString('base64url')}9a`
  const created = await adminAuth.createUser({
    email: normalizedEmail,
    password: randomPwd,
    name: fullName || normalizedEmail.split('@')[0],
  })
  if (created?.data?.id) return created.data.id
  if (created?.data?.user?.id) return created.data.user.id

  // Re-check in case of a race condition.
  const retry = await adminAuth.listUsers({ search: { field: 'email', value: normalizedEmail }, limit: 10 })
  const retryExact = retry?.data?.users?.find((u) => String(u.email || '').toLowerCase() === normalizedEmail)
  return retryExact?.id || null
}

/**
 * Looks up (or automatically syncs) a verified Cognito user in PostgreSQL `public.profiles`.
 * Returns normalized profile object.
 */
export async function syncOrFetchProfileFromClaims(claims) {
  if (!claims) return null
  const db = getAdminDbClient()
  const email = String(claims.email || '').trim().toLowerCase()
  const sub = String(claims.sub || '').trim()

  if (!db) {
    return normalizeProfileRow(null, claims)
  }

  try {
    // 1. Try lookup by exact email (canonical across Cognito and Amplify Auth)
    if (email) {
      const { data: byEmail } = await db.from('profiles').select('*').eq('email', email).limit(1)
      if (Array.isArray(byEmail) && byEmail[0]) {
        return normalizeProfileRow(byEmail[0], claims)
      }
    }

    // 2. Fallback lookup by user_id (handles Cognito access tokens without email claim)
    if (sub) {
      const { data: byId } = await db.from('profiles').select('*').eq('user_id', sub).limit(1)
      if (Array.isArray(byId) && byId[0]) {
        return normalizeProfileRow(byId[0], claims)
      }
    }

    // 3. Auto-sync new verified Cognito user into auth."user" + public.profiles
    if (!email) {
      return normalizeProfileRow(null, claims)
    }
    const fallback = normalizeProfileRow(null, claims)
    const authUserId = await ensureAuthUserIdByEmail(email, fallback.full_name)
    if (!authUserId) {
      return fallback
    }

    const institutionId =
      fallback.institution_id && String(fallback.institution_id).trim()
        ? String(fallback.institution_id).trim()
        : fallback.role === 'student'
          ? null
          : `COGNITO-SYNC-${sub.slice(0, 8) || Date.now()}`

    const insertRow = {
      user_id: authUserId,
      full_name: fallback.full_name || email.split('@')[0],
      email,
      branch: VALID_BRANCHES.includes(fallback.branch) ? fallback.branch : 'CSE',
      role: fallback.role,
      institution_id: institutionId,
      status: fallback.status,
      xp: 0,
      streak_days: 0,
    }

    const { data: inserted, error: insertErr } = await db
      .from('profiles')
      .upsert(insertRow, { onConflict: 'email' })
      .select()
    if (insertErr) {
      console.error('[auth] profile auto-sync failed:', insertErr.message)
      return fallback
    }
    const row = Array.isArray(inserted) ? inserted[0] : inserted
    return normalizeProfileRow(row || insertRow, claims)
  } catch (err) {
    console.error('[auth] syncOrFetchProfileFromClaims error:', err?.message || err)
    return normalizeProfileRow(null, claims)
  }
}

export async function getCurrentUserFromRequest(req) {
  const token = extractBearerToken(req)
  if (!token) return null
  const claims = await verifyCognitoJwt(token)
  if (!claims) return null
  return syncOrFetchProfileFromClaims(claims)
}

// ---------------------------------------------------------------------------
// Server-side Admin Profile Operations (caller MUST already be verified active admin)
// ---------------------------------------------------------------------------

export async function listAllProfiles() {
  const db = getAdminDbClient()
  if (!db) return { ok: false, status: 503, error: 'Database backend is not configured.' }
  const { data, error } = await db.from('profiles').select('*').order('created_at', { ascending: false })
  if (error) {
    console.error('[admin] listAllProfiles error:', error.message)
    return { ok: false, status: 500, error: error.message }
  }
  return { ok: true, data: (data || []).map((r) => normalizeProfileRow(r)) }
}

export async function listPendingProfiles() {
  const db = getAdminDbClient()
  if (!db) return { ok: false, status: 503, error: 'Database backend is not configured.' }
  const { data, error } = await db
    .from('profiles')
    .select('*')
    .eq('status', 'pending_approval')
    .order('created_at', { ascending: false })
  if (error) {
    console.error('[admin] listPendingProfiles error:', error.message)
    return { ok: false, status: 500, error: error.message }
  }
  return { ok: true, data: (data || []).map((r) => normalizeProfileRow(r)) }
}

export async function patchProfileById(targetUserId, patch) {
  const db = getAdminDbClient()
  if (!db) return { ok: false, status: 503, error: 'Database backend is not configured.' }
  const { data, error } = await db
    .from('profiles')
    .update(patch)
    .eq('user_id', targetUserId)
    .select()
  if (error) {
    console.error('[admin] patchProfileById error:', error.message)
    return { ok: false, status: 500, error: error.message }
  }
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return { ok: false, status: 404, error: 'User profile not found.' }
  return { ok: true, data: normalizeProfileRow(row) }
}

export async function deleteProfileById(targetUserId) {
  const db = getAdminDbClient()
  if (!db) return { ok: false, status: 503, error: 'Database backend is not configured.' }
  const { error } = await db.from('profiles').delete().eq('user_id', targetUserId)
  if (error) {
    console.error('[admin] deleteProfileById error:', error.message)
    return { ok: false, status: 500, error: error.message }
  }
  return { ok: true }
}

export async function getAdminStats() {
  const db = getAdminDbClient()
  if (!db) {
    return { users: 0, users_by_role: {}, courses: 0, indexed_pdfs: 0, vector_count: 0, quiz_attempts: 0 }
  }
  const [usersRes, chunksRes, coursesRes, attemptsRes] = await Promise.all([
    db.from('profiles').select('role'),
    db.from('pdf_chunks').select('id'),
    db.from('courses').select('id'),
    db.from('quiz_attempts').select('id'),
  ])
  const usersList = Array.isArray(usersRes.data) ? usersRes.data : []
  const byRole = {}
  for (const u of usersList) byRole[u.role] = (byRole[u.role] || 0) + 1
  const chunksCount = Array.isArray(chunksRes.data) ? chunksRes.data.length : 0
  return {
    users: usersList.length,
    users_by_role: byRole,
    courses: Array.isArray(coursesRes.data) ? coursesRes.data.length : 0,
    indexed_pdfs: chunksCount,
    vector_count: chunksCount,
    quiz_attempts: Array.isArray(attemptsRes.data) ? attemptsRes.data.length : 0,
  }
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

  const claims = await verifyCognitoJwt(idToken)
  const user = await syncOrFetchProfileFromClaims(claims)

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
 * Admin user creation: registers user in Cognito (best effort) and Amplify Auth,
 * then inserts an active profile record in `public.profiles` via `service_role`.
 */
export async function createAdminUser(body) {
  const email = String(body.email || '').trim().toLowerCase()
  const full_name = String(body.full_name || '').trim()
  const password = String(body.password || '')
  const role = VALID_ROLES.includes(body.role) ? body.role : 'student'
  const branch = VALID_BRANCHES.includes(body.branch) ? body.branch : 'Common'
  const institution_id =
    body.institution_id && String(body.institution_id).trim()
      ? String(body.institution_id).trim()
      : role === 'student'
        ? null
        : `ADMIN-ADDED-${Date.now()}`

  if (!email || !full_name || password.length < 8) {
    return { ok: false, status: 400, error: 'Valid email, full name, and 8+ character password are required.' }
  }

  // Register in Cognito so the user can sign in immediately after confirming email.
  await signupViaCognito({
    email,
    password,
    full_name,
    role,
    institution_id,
    captcha_ticket: createCaptchaTicket().ticket,
  }).catch(() => null)

  const db = getAdminDbClient()
  if (!db) {
    return { ok: false, status: 503, error: 'Database backend is not configured.' }
  }

  const authUserId = await ensureAuthUserIdByEmail(email, full_name)
  if (!authUserId) {
    return { ok: false, status: 500, error: 'Could not create auth account in Amplify backend.' }
  }

  const profilePayload = {
    user_id: authUserId,
    full_name,
    email,
    branch,
    role,
    institution_id,
    status: 'active',
    xp: 0,
    streak_days: 0,
  }

  const { data, error } = await db.from('profiles').upsert(profilePayload, { onConflict: 'email' }).select()
  if (error) {
    console.error('[admin] createAdminUser db error:', error.message)
    return { ok: false, status: 400, error: error.message }
  }
  const row = Array.isArray(data) ? data[0] : data
  return {
    ok: true,
    status: 201,
    data: normalizeProfileRow(row || profilePayload),
  }
}

// ---------------------------------------------------------------------------
// PDF Chunk Indexing & Retrieval (`public.pdf_chunks`)
// ---------------------------------------------------------------------------

export async function savePdfChunksToDb({ sourceKey, sourceType, title, branch, semester, subject, pages, ownerId = null }) {
  if (!Array.isArray(pages) || pages.length === 0) return 0
  const db = getAdminDbClient()
  if (!db) return 0

  const rows = pages
    .filter((p) => p.text && p.text.trim())
    .map((p) => ({
      source_key: sourceKey,
      source_type: sourceType || 'library',
      document_title: title || 'Study Material',
      branch: VALID_BRANCHES.includes(branch) ? branch : 'Common',
      semester: Math.max(1, Math.min(8, Number(semester) || 1)),
      subject: subject || 'General',
      page_number: p.page,
      chunk_text: p.text.slice(0, 8000),
      ...(ownerId ? { owner_id: ownerId } : {}),
    }))

  if (rows.length === 0) return 0
  const { data, error } = await db.from('pdf_chunks').upsert(rows, { onConflict: 'source_key,page_number' }).select('id')
  if (error) {
    console.error('[pdf_chunks] savePdfChunksToDb error:', error.message)
    return 0
  }
  return Array.isArray(data) ? data.length : 0
}

export async function fetchPdfChunksFromDb(sourceKey) {
  if (!sourceKey) return []
  const db = getAdminDbClient()
  if (!db) return []
  const { data, error } = await db
    .from('pdf_chunks')
    .select('page_number,chunk_text,document_title')
    .eq('source_key', sourceKey)
    .order('page_number', { ascending: true })
  if (error || !Array.isArray(data)) return []
  return data.map((row) => ({
    page: Number(row.page_number),
    text: String(row.chunk_text || ''),
    title: row.document_title,
  }))
}

// ---------------------------------------------------------------------------
// S3 Presigned Upload & Download Helpers
// ---------------------------------------------------------------------------

let _s3PresignClient = null
let _s3PresignRegion = null

function getS3PresignClient(region) {
  if (!_s3PresignClient || _s3PresignRegion !== region) {
    _s3PresignClient = new S3Client({ region })
    _s3PresignRegion = region
  }
  return _s3PresignClient
}

export async function createPresignedUploadUrl(s3Key, contentType = 'application/octet-stream') {
  const cfg = getS3Config()
  if (!cfg.configured) return null
  const client = getS3PresignClient(cfg.region)
  const putCmd = new PutObjectCommand({
    Bucket: cfg.bucket,
    Key: s3Key,
    ContentType: contentType || 'application/octet-stream',
    ServerSideEncryption: 'AES256',
  })
  const getCmd = new GetObjectCommand({
    Bucket: cfg.bucket,
    Key: s3Key,
  })
  const [upload_url, download_url] = await Promise.all([
    getSignedUrl(client, putCmd, { expiresIn: 300 }),
    getSignedUrl(client, getCmd, { expiresIn: 3600 }),
  ])
  return { upload_url, download_url, s3_key: s3Key, bucket: cfg.bucket, region: cfg.region, expires_in: 300 }
}

export async function createPresignedDownloadUrl(s3Key, expiresIn = 3600) {
  const cfg = getS3Config()
  if (!cfg.configured) return null
  const client = getS3PresignClient(cfg.region)
  const getCmd = new GetObjectCommand({
    Bucket: cfg.bucket,
    Key: s3Key,
  })
  const download_url = await getSignedUrl(client, getCmd, { expiresIn })
  return { download_url, s3_key: s3Key, bucket: cfg.bucket, region: cfg.region, expires_in: expiresIn }
}

// ---------------------------------------------------------------------------
// Cross-Role Notifications (`public.notifications`)
// ---------------------------------------------------------------------------

export async function createNotification({
  recipientId = null,
  recipientRole = 'all',
  senderName = 'LearnSphere AI',
  senderRole = 'system',
  title,
  message,
  link = null,
}) {
  try {
    const db = getAdminDbClient()
    if (!db || !title || !message) return null
    const safeRecipientRole = ['student', 'teacher', 'admin', 'all'].includes(recipientRole)
      ? recipientRole
      : 'all'
    const safeSenderRole = ['student', 'teacher', 'admin', 'system'].includes(senderRole)
      ? senderRole
      : 'system'
    const { data, error } = await db
      .from('notifications')
      .insert({
        recipient_id: recipientId || null,
        recipient_role: safeRecipientRole,
        sender_name: String(senderName || 'LearnSphere AI').slice(0, 120),
        sender_role: safeSenderRole,
        title: String(title).slice(0, 160),
        message: String(message).slice(0, 600),
        link: link ? String(link).slice(0, 240) : null,
        is_read: false,
      })
      .select()
    if (error) {
      console.warn('[notifications] insert warning:', error.message)
      return null
    }
    return Array.isArray(data) ? data[0] : data
  } catch (err) {
    console.warn('[notifications] create failed:', err?.message || err)
    return null
  }
}

export async function listNotificationsForUser(user) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: true, notifications: [], unread_count: 0 }
  try {
    const { data, error } = await db
      .from('notifications')
      .select('*')
      .or(`recipient_id.eq.${user.user_id},recipient_role.eq.${user.role},recipient_role.eq.all`)
      .order('created_at', { ascending: false })
      .limit(40)
    if (error) {
      console.warn('[notifications] list warning:', error.message)
      return { ok: true, notifications: [], unread_count: 0 }
    }
    const list = Array.isArray(data) ? data : []
    const unread_count = list.filter((n) => !n.is_read).length
    return { ok: true, notifications: list, unread_count }
  } catch (err) {
    console.warn('[notifications] list error:', err?.message || err)
    return { ok: true, notifications: [], unread_count: 0 }
  }
}

export async function markNotificationRead(id, user) {
  const db = getAdminDbClient()
  if (!db || !user || !id) return { ok: false, status: 400, error: 'Missing notification id.' }
  const { error } = await db.from('notifications').update({ is_read: true }).eq('id', id)
  if (error) return { ok: false, status: 500, error: error.message }
  return { ok: true }
}

export async function markAllNotificationsRead(user) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: false, status: 400, error: 'Missing user.' }
  const { error } = await db
    .from('notifications')
    .update({ is_read: true })
    .or(`recipient_id.eq.${user.user_id},recipient_role.eq.${user.role},recipient_role.eq.all`)
    .eq('is_read', false)
  if (error) return { ok: false, status: 500, error: error.message }
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Permanent Digital Library & Archive (`public.library_resources`)
// ---------------------------------------------------------------------------

export async function listLibraryResourcesFromDb({ academicYear = '', branch = '', category = '' } = {}) {
  const db = getAdminDbClient()
  if (!db) return { ok: true, data: [] }
  try {
    let q = db.from('library_resources').select('*').order('created_at', { ascending: false }).limit(200)
    if (academicYear && academicYear !== 'all') q = q.eq('academic_year', academicYear)
    if (branch && branch !== 'all' && VALID_BRANCHES.includes(branch)) q = q.eq('branch', branch)
    if (category && ['Course Notes', 'Reference Books', 'Exam Prep'].includes(category)) q = q.eq('category', category)
    const { data, error } = await q
    if (error) {
      console.warn('[library] list warning:', error.message)
      return { ok: true, data: [] }
    }
    return { ok: true, data: Array.isArray(data) ? data : [] }
  } catch (err) {
    console.warn('[library] list error:', err?.message || err)
    return { ok: true, data: [] }
  }
}

export async function saveLibraryResourceToDb(user, body) {
  const db = getAdminDbClient()
  if (!db || !user) return { ok: false, status: 503, error: 'Database unavailable.' }
  const branch = VALID_BRANCHES.includes(body.branch) ? body.branch : 'Common'
  const role = VALID_ROLES.includes(user.role) ? user.role : 'student'
  const category = ['Course Notes', 'Reference Books', 'Exam Prep'].includes(body.category)
    ? body.category
    : 'Course Notes'
  const payload = {
    uploader_id: user.user_id,
    uploader_role: role,
    title: String(body.title || '').trim(),
    branch,
    semester: Math.max(1, Math.min(8, Number(body.semester) || 1)),
    subject: String(body.subject || 'General').trim() || 'General',
    category,
    s3_key: String(body.s3_key || '').trim(),
    is_verified: role === 'teacher' || role === 'admin',
    academic_year: String(body.academic_year || '2025-26').trim() || '2025-26',
  }
  const { data, error } = await db
    .from('library_resources')
    .upsert(payload, { onConflict: 's3_key' })
    .select()
  if (error) {
    console.warn('[library] save warning:', error.message)
    return { ok: false, status: 400, error: error.message }
  }
  return { ok: true, data: Array.isArray(data) ? data[0] : data }
}

export async function updateLibraryResourceVerifyInDb(id, isVerified) {
  const db = getAdminDbClient()
  if (!db || !id) return { ok: false, status: 400, error: 'Missing id.' }
  const { data, error } = await db
    .from('library_resources')
    .update({ is_verified: Boolean(isVerified) })
    .eq('id', id)
    .select()
  if (error) return { ok: false, status: 400, error: error.message }
  return { ok: true, data: Array.isArray(data) ? data[0] : data }
}

export async function deleteLibraryResourceFromDb(id) {
  const db = getAdminDbClient()
  if (!db || !id) return { ok: false, status: 400, error: 'Missing id.' }
  const { error } = await db.from('library_resources').delete().eq('id', id)
  if (error) return { ok: false, status: 400, error: error.message }
  return { ok: true }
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
