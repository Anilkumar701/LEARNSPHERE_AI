import { useCallback, useEffect, useRef, useState } from 'react'
import { courseApi } from '../api/services'

/**
 * Tracks active study time while the tab is visible and flushes it to
 * /api/study/heartbeat every `intervalSeconds`. Heartbeat max is 120s.
 */
export function useStudyTimer(target: { courseId?: number; lessonId?: number; documentId?: number } | null, intervalSeconds = 30) {
  const [seconds, setSeconds] = useState(0)
  const pendingRef = useRef(0)
  const targetRef = useRef(target)
  targetRef.current = target

  const flush = useCallback(async () => {
    const amount = pendingRef.current
    if (amount <= 0) return
    pendingRef.current = 0
    const current = targetRef.current
    if (!current) return
    try {
      await courseApi.heartbeat({
        seconds: Math.min(amount, 120),
        course_id: current.courseId,
        lesson_id: current.lessonId,
        document_id: current.documentId,
      })
    } catch {
      /* non-fatal: study time will be retried on the next tick */
    }
  }, [])

  useEffect(() => {
    if (!target) return
    setSeconds(0)
    pendingRef.current = 0
    const tick = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      setSeconds((value) => value + 1)
      pendingRef.current += 1
    }, 1000)
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === 'visible') void flush()
    }, intervalSeconds * 1000)
    return () => {
      window.clearInterval(tick)
      window.clearInterval(heartbeat)
      void flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.courseId, target?.lessonId, target?.documentId, intervalSeconds])

  return { seconds, flush }
}

export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '—'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}

export function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatDate(value: string): string {
  const date = new Date(value.endsWith('Z') ? value : `${value}Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDateTime(value: string): string {
  const date = new Date(value.endsWith('Z') ? value : `${value}Z`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return 'Something went wrong.'
}

export function isOllamaOffline(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const message = error.message.toLowerCase()
  return message.includes('ollama') && (message.includes('offline') || message.includes('serve') || message.includes('pulled') || message.includes('running'))
}

/**
 * Builds a CSV string from headers + rows and triggers a client-side download.
 * Values are quoted only when they contain a comma, quote, or newline.
 */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
): void {
  const escape = (value: string | number | null | undefined): string => {
    const text = value === null || value === undefined ? '' : String(value)
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const lines = [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/** Small helper for copying a "Markdown-lite" lesson into readable blocks. */
export function renderInlineMarkdown(text: string): string {
  // Escape first so user-authored lesson content can't inject HTML.
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
}
