import type { ReactNode } from 'react'
import { AlertCircle, Inbox, Loader2, RefreshCw, Star, Terminal, X } from 'lucide-react'

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={`${className} animate-spin`} />
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="ls-page-title">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Navy banner echoing the “Welcome, <name>” header in the reference app. */
export function WelcomeBanner({
  name,
  subtitle,
  right,
}: {
  name: string
  subtitle?: string
  right?: ReactNode
}) {
  return (
    <div className="ls-welcome mb-6 flex items-center justify-between gap-4 px-5 py-5">
      <div className="min-w-0">
        <p className="truncate text-xl font-bold tracking-tight">
          Welcome, <span className="ls-welcome-name">{name}</span>
        </p>
        {subtitle && <p className="mt-0.5 truncate text-sm text-white/80">{subtitle}</p>}
      </div>
      <div className="shrink-0">
        {right ?? (
          <span className="ls-avatar is-lg">
            <svg viewBox="0 0 24 24" className="h-8 w-8" fill="currentColor" aria-hidden="true">
              <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-4.42 0-8 2.24-8 5v1h16v-1c0-2.76-3.58-5-8-5Z" />
            </svg>
          </span>
        )}
      </div>
    </div>
  )
}

export function SectionCard({
  title,
  action,
  children,
  className = '',
  bodyClassName = 'p-5',
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={`card flex h-full flex-col ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-[var(--ls-line)] px-5 py-4">
          <h2 className="ls-section-card-title truncate">{title}</h2>
          {action}
        </div>
      )}
      <div className={`flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  )
}

export function Pill({
  active = false,
  children,
  onClick,
  title,
}: {
  active?: boolean
  children: ReactNode
  onClick?: () => void
  title?: string
}) {
  return (
    <button type="button" title={title} onClick={onClick} className={`ls-pill ${active ? 'is-active' : ''}`}>
      {children}
    </button>
  )
}

export function Rating({ value = 0, max = 5 }: { value?: number; max?: number }) {
  return (
    <span className="ls-rating" aria-label={`${value} of ${max}`}>
      {Array.from({ length: max }).map((_, index) => (
        <Star key={index} className={`h-3.5 w-3.5 ${index < value ? 'is-on' : ''}`} fill="currentColor" />
      ))}
    </span>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      )}
    </div>
  )
}

/** Shown whenever the AI engine is unreachable so the UI never crashes on a 503. */
export function OllamaBanner({ message }: { message?: string }) {
  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="alert">
      <Terminal className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="font-medium">The local AI engine (Ollama) is offline.</p>
        <p className="mt-0.5 text-amber-800">
          {message ??
            'Open a terminal and run "ollama serve", then make sure the configured model is pulled with "ollama pull llama3.2:3b".'}
        </p>
      </div>
    </div>
  )
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  if (!open) return null
  return (
    <>
      <div className="modal fade show d-block" tabIndex={-1} role="dialog" onMouseDown={onClose}>
        <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${wide ? 'modal-lg' : ''}`}>
          <div className="modal-content border-0 shadow-lg" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header border-[var(--ls-line)]">
              <h2 className="ls-section-card-title">{title}</h2>
              <button type="button" onClick={onClose} className="btn-ghost btn-sm" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="modal-body">{children}</div>
            {footer && <div className="modal-footer border-[var(--ls-line)]">{footer}</div>}
          </div>
        </div>
      </div>
      <div className="modal-backdrop fade show" />
    </>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  delta,
  tone = 'indigo',
}: {
  label: string
  value: ReactNode
  hint?: string
  icon?: ReactNode
  delta?: { value: string; direction: 'up' | 'down' }
  tone?: 'indigo' | 'teal'
}) {
  return (
    <div className="card card-hover p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-2xl font-bold tracking-tight text-[var(--ls-ink)]">{value}</p>
            {delta && <span className={`ls-kpi ${delta.direction}`}>{delta.direction === 'up' ? '▲' : '▼'} {delta.value}</span>}
          </div>
          {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
        </div>
        {icon && <div className={`ls-stat-icon ${tone === 'teal' ? 'is-teal' : ''}`}>{icon}</div>}
      </div>
    </div>
  )
}

export function ProgressBar({
  value,
  className = '',
  variant = 'navy',
}: {
  value: number
  className?: string
  variant?: 'navy' | 'teal' | 'green'
}) {
  const clamped = Math.max(0, Math.min(100, value))
  const tone = variant === 'navy' ? '' : variant === 'teal' ? 'is-teal' : 'is-green'
  return (
    <div className={`ls-progress ${tone} ${className}`}>
      <span style={{ width: `${clamped}%` }} />
    </div>
  )
}
