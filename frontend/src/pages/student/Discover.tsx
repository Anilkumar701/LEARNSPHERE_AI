import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  BookOpen,
  BookText,
  Compass,
  ExternalLink,
  GraduationCap,
  Loader2,
  PlayCircle,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { discoveryApi } from '../../api/services'
import { EmptyState, ErrorBanner, PageHeader, Spinner } from '../../components/ui'
import { errorMessage } from '../../lib/hooks'
import type { CatalogChapter, CatalogMaterial, CatalogTrack, CatalogVideo } from '../../types'

const PROVIDER_STYLE: Record<string, string> = {
  W3Schools: 'from-emerald-500 to-teal-600',
  GeeksforGeeks: 'from-sky-500 to-indigo-600',
  Coursera: 'from-blue-600 to-violet-700',
  'roadmap.sh': 'from-indigo-500 to-purple-700',
}

const PROVIDER_BADGE: Record<string, string> = {
  W3Schools: 'badge-green',
  GeeksforGeeks: 'badge-blue',
  Coursera: 'badge-slate',
  'roadmap.sh': 'badge-blue',
}

function TrackCard({ track, onOpen }: { track: CatalogTrack; onOpen: () => void }) {
  const gradient = PROVIDER_STYLE[track.provider] ?? 'from-slate-500 to-slate-700'
  return (
    <div className="card flex flex-col overflow-hidden">
      <div className={`relative flex h-32 w-full flex-col justify-between bg-gradient-to-br ${gradient} p-4 text-white`}>
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">
            <Sparkles className="h-3 w-3" /> Free
          </span>
          <span className="rounded-full bg-black/25 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">
            {track.provider}
          </span>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-white/80">{track.category}</p>
          <p className="text-lg font-semibold leading-tight">{track.title}</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className={PROVIDER_BADGE[track.provider] ?? 'badge-slate'}>{track.level}</span>
          <span className="inline-flex items-center gap-1">
            <BookOpen className="h-3.5 w-3.5" /> {track.chapter_count} chapters
          </span>
        </div>
        <p className="mt-3 flex-1 text-sm text-slate-600 line-clamp-3">{track.description}</p>
        <button type="button" className="btn-primary btn-sm mt-4 w-full justify-center" onClick={onOpen}>
          <PlayCircle className="h-3.5 w-3.5" /> Open free course
        </button>
      </div>
    </div>
  )
}

function StudyMaterial({ material, loading }: { material: CatalogMaterial | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="mt-3 flex items-center gap-2 text-sm text-slate-400">
        <Spinner className="h-4 w-4" /> Loading study material…
      </div>
    )
  }
  if (!material || material.blocks.length === 0) {
    return (
      <p className="mt-3 text-sm text-slate-500">
        Study material isn’t available for this chapter yet. Open the lesson on {material?.provider ?? 'the source'} to read it there.
      </p>
    )
  }

  const nodes: ReactNode[] = []
  let listBuffer: string[] = []
  const flushList = (key: string) => {
    if (!listBuffer.length) return
    const items = listBuffer
    listBuffer = []
    nodes.push(
      <ul key={key} className="my-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>,
    )
  }

  material.blocks.forEach((block, index) => {
    if (block.type === 'list') {
      listBuffer.push(block.text)
      return
    }
    flushList(`list-${index}`)
    if (block.type === 'heading') {
      nodes.push(
        <h4
          key={index}
          className={
            block.level !== null && block.level <= 2
              ? 'mt-4 text-base font-semibold text-slate-900'
              : 'mt-3 text-sm font-semibold text-slate-800'
          }
        >
          {block.text}
        </h4>,
      )
    } else if (block.type === 'code') {
      nodes.push(
        <pre key={index} className="my-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">
          <code>{block.text}</code>
        </pre>,
      )
    } else {
      nodes.push(
        <p key={index} className="my-2 text-sm leading-relaxed text-slate-600">
          {block.text}
        </p>,
      )
    }
  })
  flushList('list-end')

  return <div className="mt-1">{nodes}</div>
}

function Player({
  track,
  selectedChapter,
  video,
  videoLoading,
  material,
  materialLoading,
  onSelectChapter,
  onClose,
}: {
  track: CatalogTrack
  selectedChapter: CatalogChapter | null
  video: CatalogVideo | null
  videoLoading: boolean
  material: CatalogMaterial | null
  materialLoading: boolean
  onSelectChapter: (chapter: CatalogChapter) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3" onMouseDown={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{track.title}</p>
            <p className="text-xs text-slate-500">
              {track.provider} · {track.category} · {track.level}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid flex-1 overflow-hidden md:grid-cols-[1fr_300px]">
          <div className="flex flex-col overflow-y-auto border-slate-200 p-4 md:border-r">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-900">
              {videoLoading ? (
                <div className="flex h-full w-full items-center justify-center text-slate-300">
                  <Spinner className="h-6 w-6" />
                </div>
              ) : video ? (
                <iframe
                  key={video.video_id}
                  className="h-full w-full"
                  src={`${video.embed_url}?rel=0`}
                  title={video.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400">
                  <PlayCircle className="h-8 w-8" />
                  <p className="text-xs">No video available for this chapter yet.</p>
                </div>
              )}
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {selectedChapter ? selectedChapter.title : `${track.title} — course overview`}
            </p>
            {video && (
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="truncate text-xs text-slate-500">{video.title}</p>
                <a
                  href={video.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Watch on YouTube
                </a>
              </div>
            )}
            <a
              href={selectedChapter ? selectedChapter.url : track.url}
              target="_blank"
              rel="noreferrer noopener"
              className="btn-secondary btn-sm mt-4 w-fit"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open lesson on {track.provider}
            </a>

            <div className="mt-6 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookText className="h-4 w-4 text-[var(--ls-navy)]" />
                  <p className="text-sm font-semibold text-slate-900">Study material</p>
                  {material?.provider ? (
                    <span className={PROVIDER_BADGE[material.provider] ?? 'badge-slate'}>{material.provider}</span>
                  ) : null}
                </div>
                {material?.pdf_url && (
                  <a
                    href={material.pdf_url}
                    download={material.pdf_filename || 'study-notes.pdf'}
                    className="btn-primary btn-sm"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Download Study Notes (PDF)
                  </a>
                )}
              </div>
              <StudyMaterial material={material} loading={materialLoading} />
            </div>
          </div>

          <div className="flex flex-col overflow-hidden">
            <p className="border-b border-slate-100 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Course content
            </p>
            <div className="max-h-[60vh] overflow-y-auto p-2">
              <button
                type="button"
                onClick={() => onSelectChapter({ id: '__overview__', title: 'Course overview', url: track.url, video: null })}
                className={`mb-0.5 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                  selectedChapter === null ? 'bg-[var(--ls-navy)] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <PlayCircle className="h-4 w-4 shrink-0" /> Course overview
              </button>
              {track.chapters.map((chapter, index) => {
                const active = selectedChapter?.id === chapter.id
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    onClick={() => onSelectChapter(chapter)}
                    className={`mb-0.5 flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                      active ? 'bg-[var(--ls-navy)] text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span className={`mt-0.5 w-5 shrink-0 text-xs ${active ? 'text-white/60' : 'text-slate-400'}`}>
                      {index + 1}
                    </span>
                    <span className="line-clamp-2">{chapter.title}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function StudentDiscover() {
  const [tracks, setTracks] = useState<CatalogTrack[]>([])
  const [providers, setProviders] = useState<string[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [provider, setProvider] = useState('all')

  const [openId, setOpenId] = useState<string | null>(null)
  const [detail, setDetail] = useState<CatalogTrack | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<unknown>(null)
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)
  const [chapterVideos, setChapterVideos] = useState<Record<string, CatalogVideo | null>>({})
  const [videoLoading, setVideoLoading] = useState(false)
  const [chapterMaterials, setChapterMaterials] = useState<Record<string, CatalogMaterial | null>>({})
  const [materialLoading, setMaterialLoading] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const feed = await discoveryApi.catalog()
      setTracks(feed.tracks)
      setProviders(feed.providers)
      setCategories(feed.categories)
    } catch (err) {
      if (!silent) setError(err)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return tracks.filter((track) => {
      if (category !== 'all' && track.category !== category) return false
      if (provider !== 'all' && track.provider !== provider) return false
      if (!needle) return true
      return track.title.toLowerCase().includes(needle) || track.description.toLowerCase().includes(needle)
    })
  }, [tracks, query, category, provider])

  const loadMaterial = useCallback(async (key: string, url: string, title: string) => {
    if (!url) return
    setMaterialLoading(true)
    try {
      const material = await discoveryApi.material(url, title)
      setChapterMaterials((prev) => ({ ...prev, [key]: material }))
    } catch {
      setChapterMaterials((prev) => ({ ...prev, [key]: null }))
    } finally {
      setMaterialLoading(false)
    }
  }, [])

  const openTrack = useCallback(
    async (track: CatalogTrack) => {
      setOpenId(track.id)
      setDetail(null)
      setDetailError(null)
      setSelectedChapterId(null)
      setChapterVideos({})
      setChapterMaterials({})
      setDetailLoading(true)
      try {
        const full = await discoveryApi.track(track.id)
        setDetail(full)
        void loadMaterial('__overview__', full.url, full.title)
      } catch (err) {
        setDetailError(err)
      } finally {
        setDetailLoading(false)
      }
    },
    [loadMaterial],
  )

  const closePlayer = () => {
    setOpenId(null)
    setDetail(null)
    setDetailError(null)
    setSelectedChapterId(null)
  }

  const selectChapter = useCallback(
    async (chapter: CatalogChapter) => {
      if (chapter.id === '__overview__') {
        setSelectedChapterId(null)
        if (chapterMaterials['__overview__'] === undefined && detail) {
          void loadMaterial('__overview__', detail.url, detail.title)
        }
        return
      }
      setSelectedChapterId(chapter.id)
      if (chapterMaterials[chapter.id] === undefined) {
        void loadMaterial(chapter.id, chapter.url, chapter.title)
      }
      if (chapterVideos[chapter.id] !== undefined) return
      setVideoLoading(true)
      try {
        const video = await discoveryApi.video(`${chapter.title} ${detail?.title ?? ''} tutorial`)
        setChapterVideos((prev) => ({ ...prev, [chapter.id]: video }))
      } catch {
        setChapterVideos((prev) => ({ ...prev, [chapter.id]: null }))
      } finally {
        setVideoLoading(false)
      }
    },
    [chapterMaterials, chapterVideos, detail, loadMaterial],
  )

  const selectedChapter = useMemo(
    () => (selectedChapterId ? detail?.chapters.find((chapter) => chapter.id === selectedChapterId) ?? null : null),
    [detail, selectedChapterId],
  )

  const activeVideo = selectedChapterId ? chapterVideos[selectedChapterId] ?? null : detail?.video ?? null
  const activeMaterial = chapterMaterials[selectedChapterId ?? '__overview__'] ?? null
  const playerVideoLoading = detailLoading || videoLoading

  return (
    <div>
      <PageHeader
        title="Free Courses"
        subtitle="Complete, free tracks from W3Schools, GeeksforGeeks and Coursera — each with real YouTube lessons."
        actions={
          <button type="button" className="btn-secondary btn-sm" onClick={() => load()} disabled={loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
        }
      />

      {error ? <ErrorBanner message={errorMessage(error)} onRetry={() => load()} /> : null}

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-3 py-24 text-slate-400">
          <Spinner className="h-6 w-6" />
          <p className="text-sm">Scraping W3Schools, GeeksforGeeks and Coursera…</p>
        </div>
      ) : tracks.length === 0 && !error ? (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="No free courses right now"
          description="The catalog source is temporarily unavailable. Check back shortly."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                placeholder="Search free courses…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {['all', ...providers].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setProvider(value)}
                  className={provider === value ? 'badge-blue' : 'badge-slate'}
                >
                  {value === 'all' ? 'All sources' : value}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={category === 'all' ? 'badge-blue' : 'badge-slate'}
            >
              All ({tracks.length})
            </button>
            {categories.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setCategory(value)}
                className={category === value ? 'badge-blue' : 'badge-slate'}
              >
                {value}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title="No courses match your filters"
              description="Try a different keyword, category, or source."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((track) => (
                <TrackCard key={track.id} track={track} onOpen={() => void openTrack(track)} />
              ))}
            </div>
          )}
        </div>
      )}

      {openId !== null && detailError ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" onMouseDown={closePlayer}>
          <div className="w-full max-w-md rounded-xl bg-white p-5" onMouseDown={(event) => event.stopPropagation()}>
            <ErrorBanner message={errorMessage(detailError)} />
            <button type="button" className="btn-secondary btn-sm mt-2 w-full justify-center" onClick={closePlayer}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {detail ? (
        <Player
          track={detail}
          selectedChapter={selectedChapter}
          video={activeVideo}
          videoLoading={playerVideoLoading}
          material={activeMaterial}
          materialLoading={materialLoading}
          onSelectChapter={(chapter) => void selectChapter(chapter)}
          onClose={closePlayer}
        />
      ) : null}

      {detailLoading ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-slate-900/60 text-white">
          <GraduationCap className="h-8 w-8" />
          <Spinner className="h-6 w-6" />
          <p className="text-sm text-white/80">Loading course and finding the best videos…</p>
        </div>
      ) : null}
    </div>
  )
}
