import { useEffect, useState } from 'react'
import { Download, Share, Smartphone } from 'lucide-react'
import { Modal } from './ui'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isIosSafari(): boolean {
  const ua = window.navigator.userAgent.toLowerCase()
  const isIos = /iphone|ipad|ipod/.test(ua)
  const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua)
  return isIos && isSafari
}

function isStandaloneMode(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

export function InstallAppButton({ variant = 'sidebar' }: { variant?: 'sidebar' | 'topbar' }) {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  const [iosGuideOpen, setIosGuideOpen] = useState(false)

  useEffect(() => {
    setInstalled(isStandaloneMode())
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return null

  const handleInstall = async () => {
    if (promptEvent) {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
      setPromptEvent(null)
      return
    }
    setIosGuideOpen(true)
  }

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => void handleInstall()}
          className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-400/20"
        >
          <Download className="h-3.5 w-3.5" />
          Install App
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstall()}
          className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-[var(--ls-primary)] transition hover:bg-indigo-50 sm:inline-flex"
          title="Install LearnSphere AI on your device"
        >
          <Smartphone className="h-3.5 w-3.5" />
          Install App
        </button>
      )}

      <Modal open={iosGuideOpen} title="Install LearnSphere AI" onClose={() => setIosGuideOpen(false)}>
        <div className="space-y-3 text-sm text-slate-600">
          {isIosSafari() ? (
            <>
              <p>Install LearnSphere AI on your iPhone or iPad for full-screen app access:</p>
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  Tap the <strong className="inline-flex items-center gap-1 text-slate-900"><Share className="h-3.5 w-3.5" /> Share</strong> icon in Safari’s bottom toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-slate-900">Add</strong> in the top-right corner.
                </li>
              </ol>
            </>
          ) : (
            <>
              <p>Add LearnSphere AI to your phone or desktop home screen:</p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li><strong>Android / Chrome:</strong> Open the browser menu (⋮) and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li><strong>iOS Safari:</strong> Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.</li>
                <li><strong>Desktop Chrome / Edge:</strong> Click the install icon in the address bar.</li>
              </ul>
            </>
          )}
          <div className="pt-2 text-right">
            <button type="button" className="btn-primary btn-sm" onClick={() => setIosGuideOpen(false)}>
              Got it
            </button>
          </div>
        </div>
      </Modal>
    </>
  )
}
