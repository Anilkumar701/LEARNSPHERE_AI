import { fetchAuthSession } from 'aws-amplify/auth'

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? ''

const TOKEN_KEY = 'learnsphere_token'

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token)
    else window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable */
  }
}

/**
 * Resolves a fresh Cognito `idToken` (preferred, contains email/role claims) or
 * `accessToken` via Amplify Auth `fetchAuthSession()`, caching it in localStorage
 * and falling back to any existing stored token.
 */
export async function resolveAuthToken(): Promise<string | null> {
  try {
    const session = await fetchAuthSession()
    const fresh =
      session.tokens?.idToken?.toString() ?? session.tokens?.accessToken?.toString() ?? null
    if (fresh) {
      setToken(fresh)
      return fresh
    }
  } catch {
    /* Amplify Auth not configured or signed out — fall back to stored token */
  }
  return getToken()
}

/**
 * Authenticated `fetch()` wrapper for direct `/api/*` calls outside `apiRequest`.
 * Automatically attaches `Authorization: Bearer <cognito-jwt>`.
 */
export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers ?? {})
  if (!headers.has('Authorization')) {
    const token = await resolveAuthToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
  }
  return fetch(`${API_BASE}${input}`, { ...init, headers })
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'ApiError'
  }
}

function detailFrom(body: unknown, fallback: string): string {
  if (typeof body === 'string' && body.trim()) return body
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    if (typeof record.detail === 'string') return record.detail
    if (Array.isArray(record.detail)) {
      return record.detail
        .map((item) => (typeof item === 'object' && item && 'msg' in item ? String((item as { msg: unknown }).msg) : String(item)))
        .join('; ')
    }
    if (typeof record.message === 'string') return record.message
  }
  return fallback
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {})
  const isPublicAuth =
    path === '/api/auth/config' ||
    path === '/api/auth/login' ||
    path === '/api/auth/signup' ||
    path === '/api/auth/confirm-signup' ||
    path === '/api/auth/resend-code' ||
    path === '/api/auth/forgot-password' ||
    path === '/api/auth/confirm-forgot-password' ||
    path === '/api/auth/captcha/verify'
  const token = isPublicAuth ? getToken() : await resolveAuthToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers })
  } catch {
    throw new ApiError(0, 'Could not reach the LearnSphere API. Make sure the backend is running on port 8000.')
  }
  if (response.status === 204) return undefined as T
  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
  }
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/signup') {
      setToken(null)
      window.dispatchEvent(new CustomEvent('learnsphere:unauthorized'))
    }
    throw new ApiError(response.status, detailFrom(body, `Request failed (${response.status})`))
  }
  return body as T
}

export function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>(path, { method: 'GET' })
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
}

export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body) })
}

export function apiDelete(path: string): Promise<void> {
  return apiRequest<void>(path, { method: 'DELETE' })
}

export function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return apiRequest<T>(path, { method: 'POST', body: form })
}

export interface StreamHandlers {
  onSources?: (sources: import('../types').Source[]) => void
  onToken?: (token: string) => void
  onDone?: (payload: { message_id: number }) => void
  onError?: (detail: string) => void
}

/**
 * POST an SSE request with auth headers (EventSource cannot send Authorization),
 * parse `event:`/`data:` frames, and dispatch each one to the matching handler.
 * Throws ApiError when the server rejects the request before streaming starts.
 */
export async function streamSSE(path: string, body: unknown, handlers: StreamHandlers): Promise<void> {
  const token = await resolveAuthToken()
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
  if (token) headers.Authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
  } catch {
    throw new ApiError(0, 'Could not reach the LearnSphere API. Make sure the backend is running on port 8000.')
  }
  if (!response.ok) {
    const text = await response.text()
    let parsed: unknown = text
    try {
      parsed = JSON.parse(text)
    } catch {
      /* plain text */
    }
    if (response.status === 401) {
      setToken(null)
      window.dispatchEvent(new CustomEvent('learnsphere:unauthorized'))
    }
    throw new ApiError(response.status, detailFrom(parsed, `Request failed (${response.status})`))
  }
  if (!response.body) {
    handlers.onError?.('The browser does not support streaming responses.')
    return
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false

  const handleFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/)
    let event = 'message'
    const dataLines: string[] = []
    for (const line of lines) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (!dataLines.length) return
    let payload: Record<string, unknown> = {}
    try {
      payload = JSON.parse(dataLines.join('\n'))
    } catch {
      return
    }
    if (event === 'sources' && Array.isArray(payload.sources)) {
      handlers.onSources?.(payload.sources as import('../types').Source[])
    } else if (event === 'token' && typeof payload.token === 'string') {
      handlers.onToken?.(payload.token)
    } else if (event === 'done') {
      finished = true
      handlers.onDone?.(payload as unknown as { message_id: number })
    } else if (event === 'error') {
      handlers.onError?.(String(payload.detail ?? 'The tutor stream failed.'))
    }
  }

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let separator = buffer.indexOf('\n\n')
      while (separator !== -1) {
        const frame = buffer.slice(0, separator)
        buffer = buffer.slice(separator + 2)
        if (frame.trim()) handleFrame(frame)
        separator = buffer.indexOf('\n\n')
      }
    }
    if (buffer.trim()) handleFrame(buffer)
    if (!finished) handlers.onDone?.({ message_id: 0 })
  } catch {
    handlers.onError?.('The connection was interrupted while the tutor was answering.')
  } finally {
    reader.releaseLock()
  }
}
