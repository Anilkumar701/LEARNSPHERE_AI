import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react'
import { Turnstile } from './Turnstile'

export interface CaptchaResult {
  kind: 'turnstile' | 'challenge'
  token: string
  solved: boolean
}

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function generateCode(length = 6): string {
  const bytes = new Uint32Array(length)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (b) => CHARS[b % CHARS.length]).join('')
  }
  return Array.from({ length }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('')
}

function drawCaptchaCanvas(canvas: HTMLCanvasElement, code: string) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const { width, height } = canvas

  ctx.clearRect(0, 0, width, height)
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, '#f8fafc')
  bg.addColorStop(1, '#eef2ff')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Subtle noise lines
  for (let i = 0; i < 6; i += 1) {
    ctx.strokeStyle = `rgba(36, 49, 120, ${0.12 + (i % 3) * 0.06})`
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(Math.random() * width, Math.random() * height)
    ctx.bezierCurveTo(
      Math.random() * width,
      Math.random() * height,
      Math.random() * width,
      Math.random() * height,
      Math.random() * width,
      Math.random() * height,
    )
    ctx.stroke()
  }

  // Noise dots
  for (let i = 0; i < 36; i += 1) {
    ctx.fillStyle = `rgba(100, 116, 139, ${0.15 + Math.random() * 0.25})`
    ctx.beginPath()
    ctx.arc(Math.random() * width, Math.random() * height, 1 + Math.random() * 1.2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Characters with mild random jitter & rotation
  const step = width / (code.length + 1)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  code.split('').forEach((ch, idx) => {
    ctx.save()
    const x = step * (idx + 1)
    const y = height / 2 + (Math.random() * 8 - 4)
    const angle = (Math.random() - 0.5) * 0.35
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.font = `700 ${20 + Math.floor(Math.random() * 4)}px ui-monospace, SFMono-Regular, Menlo, monospace`
    ctx.fillStyle = idx % 2 === 0 ? '#1e293b' : '#243178'
    ctx.fillText(ch, 0, 0)
    ctx.restore()
  })
}

/**
 * Unified CAPTCHA gate for Sign In, Sign Up, and Forgot Password.
 *
 * - Uses Cloudflare Turnstile when `turnstileRequired` is true and a site key is
 *   supplied (exchanged server-side for an HMAC ticket).
 * - Otherwise (or if Turnstile cannot load offline), renders an interactive
 *   canvas-based security code challenge so submission always requires solving
 *   a working CAPTCHA.
 */
export function SecurityCaptcha({
  siteKey,
  turnstileRequired,
  resetSignal = 0,
  onChange,
}: {
  siteKey?: string
  turnstileRequired: boolean
  resetSignal?: number
  onChange: (result: CaptchaResult) => void
}) {
  const [useFallback, setUseFallback] = useState(!turnstileRequired || !siteKey)
  const [challengeCode, setChallengeCode] = useState(() => generateCode())
  const [answer, setAnswer] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const shouldUseTurnstile = turnstileRequired && Boolean(siteKey) && !useFallback

  const refreshChallenge = useCallback(() => {
    const next = generateCode()
    setChallengeCode(next)
    setAnswer('')
    onChangeRef.current({ kind: 'challenge', token: '', solved: false })
  }, [])

  useEffect(() => {
    setUseFallback(!turnstileRequired || !siteKey)
  }, [turnstileRequired, siteKey])

  useEffect(() => {
    if (resetSignal === 0) return
    if (!shouldUseTurnstile) {
      refreshChallenge()
    } else {
      onChangeRef.current({ kind: 'turnstile', token: '', solved: false })
    }
  }, [resetSignal, shouldUseTurnstile, refreshChallenge])

  useEffect(() => {
    if (!shouldUseTurnstile && canvasRef.current) {
      drawCaptchaCanvas(canvasRef.current, challengeCode)
    }
  }, [shouldUseTurnstile, challengeCode])

  const handleAnswer = (raw: string) => {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
    setAnswer(cleaned)
    const matched = cleaned.length === challengeCode.length && cleaned === challengeCode
    onChangeRef.current({
      kind: 'challenge',
      token: matched ? `solved:${challengeCode}` : '',
      solved: matched,
    })
  }

  if (shouldUseTurnstile) {
    return (
      <div className="space-y-1.5">
        <Turnstile
          siteKey={siteKey!}
          resetSignal={resetSignal}
          onToken={(token) => onChangeRef.current({ kind: 'turnstile', token, solved: true })}
          onExpire={() => {
            onChangeRef.current({ kind: 'turnstile', token: '', solved: false })
          }}
        />
        <button
          type="button"
          onClick={() => {
            setUseFallback(true)
            refreshChallenge()
          }}
          className="text-[11px] text-slate-400 transition hover:text-slate-600"
        >
          Having trouble loading the widget? Use image code instead.
        </button>
      </div>
    )
  }

  const solved = answer.length === challengeCode.length && answer === challengeCode
  const mismatch = answer.length === challengeCode.length && !solved

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--ls-primary)]" />
          Security verification
        </span>
        <button
          type="button"
          onClick={refreshChallenge}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium text-slate-500 transition hover:bg-white hover:text-[var(--ls-primary)]"
          title="New security code"
          aria-label="Generate a new security code"
        >
          <RefreshCw className="h-3 w-3" />
          New code
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <canvas
          ref={canvasRef}
          width={168}
          height={44}
          className="h-11 w-[168px] shrink-0 select-none rounded-lg border border-slate-200 bg-white"
          aria-label="Security verification image"
        />
        <div className="relative flex-1">
          <input
            type="text"
            value={answer}
            onChange={(e) => handleAnswer(e.target.value)}
            placeholder="Enter 6-char code"
            autoComplete="off"
            spellCheck={false}
            maxLength={6}
            aria-label="Enter the 6-character security code"
            className={`input h-11 font-mono text-sm uppercase tracking-[0.2em] ${
              solved ? 'border-emerald-400 bg-emerald-50/40 pr-8' : mismatch ? 'border-red-300' : ''
            }`}
          />
          {solved && (
            <CheckCircle2 className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
          )}
        </div>
      </div>

      {solved ? (
        <p className="mt-1.5 text-xs font-medium text-emerald-600">Verification passed.</p>
      ) : mismatch ? (
        <p className="mt-1.5 text-xs text-red-600">Code does not match. Please try again.</p>
      ) : (
        <p className="mt-1.5 text-xs text-slate-400">Type the characters shown above to continue.</p>
      )}
    </div>
  )
}
