import { useEffect, useRef } from 'react'

// Cloudflare Turnstile, rendered explicitly so it can live inside our own form.
declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string
      reset: (widgetId?: string) => void
      remove: (widgetId?: string) => void
    }
  }
}

const SCRIPT_ID = 'cf-turnstile-script'
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let scriptPromise: Promise<void> | null = null

function loadTurnstile(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No DOM'))
  if (window.turnstile) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    const script = existing ?? document.createElement('script')
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => reject(new Error('Could not load the security check')))
    if (!existing) {
      script.id = SCRIPT_ID
      script.src = SCRIPT_SRC
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }
  })
  return scriptPromise
}

/**
 * Renders a Cloudflare Turnstile challenge and reports the one-time token.
 * Changes to `resetSignal` clear the widget so the next submit needs a fresh solve.
 */
export function Turnstile({
  siteKey,
  onToken,
  onExpire,
  resetSignal = 0,
}: {
  siteKey: string
  onToken: (token: string) => void
  onExpire?: () => void
  resetSignal?: number
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const tokenRef = useRef(onToken)
  const expireRef = useRef(onExpire)
  tokenRef.current = onToken
  expireRef.current = onExpire

  useEffect(() => {
    let cancelled = false
    void loadTurnstile()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          callback: (token: string) => tokenRef.current(token),
          'expired-callback': () => expireRef.current?.(),
          'error-callback': () => expireRef.current?.(),
        })
      })
      .catch(() => expireRef.current?.())

    return () => {
      cancelled = true
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          /* widget already gone */
        }
      }
      widgetIdRef.current = null
    }
  }, [siteKey])

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current)
      } catch {
        /* ignore */
      }
    }
  }, [resetSignal])

  return <div ref={containerRef} />
}
