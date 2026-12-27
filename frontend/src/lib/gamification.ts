import { getToken } from '../api/client'
import type { Branch, User } from '../types'

const STORAGE_PREFIX = 'learnsphere_gamification_v1'
export const XP_UPDATED_EVENT = 'learnsphere:xp-updated'

const AMPLIFY_BACKEND_URL = (import.meta.env.VITE_AMPLIFY_BACKEND_URL as string | undefined)?.replace(/\/$/, '') ?? ''
const AMPLIFY_PUBLISHABLE_KEY = (import.meta.env.VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY as string | undefined) ?? ''

export type XpActionType =
  | 'topic_completed'
  | 'pdf_read'
  | 'pdf_download'
  | 'library_share'
  | 'quiz_passed'

export type TierName = 'Bronze' | 'Silver' | 'Gold' | 'Platinum'

export interface XpLogRecord {
  id: string
  student_id: string
  action_type: XpActionType
  label: string
  xp_earned: number
  dedup_key?: string
  created_at: string
}

export interface AchievementRecord {
  badge_key: string
  badge_title: string
  description: string
  unlocked_at: string | null
  progress_label: string
  progress_percent: number
}

export interface LeaderboardEntry {
  user_id: string
  full_name: string
  branch: Branch
  xp: number
  streak_days: number
  role: string
  rank: number
  tier: TierName
}

export interface UserGamificationState {
  xp: number
  streak_days: number
  last_study_date: string | null
  logs: XpLogRecord[]
  unlocked_badges: Record<string, string>
}

export const XP_RULES: Record<XpActionType, { xp: number; label: string }> = {
  topic_completed: { xp: 25, label: 'Completed a course topic' },
  pdf_read: { xp: 15, label: 'Read a library PDF' },
  pdf_download: { xp: 10, label: 'Downloaded a library PDF' },
  library_share: { xp: 50, label: 'Shared a library resource' },
  quiz_passed: { xp: 40, label: 'Passed a quiz' },
}

export const TIER_THRESHOLDS: { name: TierName; min: number; max: number | null; badgeClass: string; color: string }[] = [
  { name: 'Bronze', min: 0, max: 249, badgeClass: 'bg-amber-100 text-amber-800', color: '#b45309' },
  { name: 'Silver', min: 250, max: 599, badgeClass: 'bg-slate-200 text-slate-800', color: '#475569' },
  { name: 'Gold', min: 600, max: 1199, badgeClass: 'bg-yellow-100 text-yellow-800', color: '#ca8a04' },
  { name: 'Platinum', min: 1200, max: null, badgeClass: 'bg-indigo-100 text-indigo-800', color: '#4338ca' },
]

export function getTier(xp: number) {
  for (let i = TIER_THRESHOLDS.length - 1; i >= 0; i -= 1) {
    if (xp >= TIER_THRESHOLDS[i].min) {
      const current = TIER_THRESHOLDS[i]
      const next = TIER_THRESHOLDS[i + 1] ?? null
      const span = next ? next.min - current.min : 1
      const pct = next ? Math.min(100, Math.round(((xp - current.min) / span) * 100)) : 100
      return {
        ...current,
        nextTier: next,
        xpToNextTier: next ? Math.max(0, next.min - xp) : 0,
        tierProgressPercent: pct,
      }
    }
  }
  return {
    ...TIER_THRESHOLDS[0],
    nextTier: TIER_THRESHOLDS[1],
    xpToNextTier: Math.max(0, TIER_THRESHOLDS[1].min - xp),
    tierProgressPercent: 0,
  }
}

function todayKey(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function yesterdayKey(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return todayKey(d)
}

function storageKey(userId: string | number): string {
  return `${STORAGE_PREFIX}:${userId}`
}

function emptyState(): UserGamificationState {
  return {
    xp: 0,
    streak_days: 0,
    last_study_date: null,
    logs: [],
    unlocked_badges: {},
  }
}

export function readGamificationState(userId: string | number): UserGamificationState {
  try {
    const raw = window.localStorage.getItem(storageKey(userId))
    if (!raw) return emptyState()
    const parsed = JSON.parse(raw) as Partial<UserGamificationState>
    return {
      xp: typeof parsed.xp === 'number' ? parsed.xp : 0,
      streak_days: typeof parsed.streak_days === 'number' ? parsed.streak_days : 0,
      last_study_date: parsed.last_study_date ?? null,
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      unlocked_badges: parsed.unlocked_badges ?? {},
    }
  } catch {
    return emptyState()
  }
}

function writeGamificationState(userId: string | number, state: UserGamificationState) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(state))
  } catch {
    /* ignore storage quota errors */
  }
  window.dispatchEvent(new CustomEvent(XP_UPDATED_EVENT, { detail: { userId, xp: state.xp, streak_days: state.streak_days } }))
}

function nextStreak(current: number, lastDate: string | null): { streak: number; today: string } {
  const today = todayKey()
  if (lastDate === today) return { streak: Math.max(1, current), today }
  if (lastDate === yesterdayKey()) return { streak: Math.max(1, current + 1), today }
  return { streak: 1, today }
}

function evaluateUnlockedBadges(
  state: UserGamificationState,
  branchRank: number | null,
): Record<string, string> {
  const next = { ...state.unlocked_badges }
  const now = new Date().toISOString()

  const pdfCount = state.logs.filter((l) => l.action_type === 'pdf_read' || l.action_type === 'pdf_download').length
  if (pdfCount >= 1 && !next.first_pdf_mastered) next.first_pdf_mastered = now

  if (state.streak_days >= 7 && !next.streak_7_days) next.streak_7_days = now

  if (branchRank !== null && branchRank <= 10 && state.xp > 0 && !next.branch_top_10) {
    next.branch_top_10 = now
  }

  const contributionCount = state.logs.filter((l) => l.action_type === 'library_share').length
  if (contributionCount >= 1 && !next.library_contributor) next.library_contributor = now

  return next
}

export function buildAchievements(
  state: UserGamificationState,
  branchRank: number | null,
): AchievementRecord[] {
  const pdfCount = state.logs.filter((l) => l.action_type === 'pdf_read' || l.action_type === 'pdf_download').length
  const contribCount = state.logs.filter((l) => l.action_type === 'library_share').length
  const badges = evaluateUnlockedBadges(state, branchRank)

  return [
    {
      badge_key: 'first_pdf_mastered',
      badge_title: 'First PDF Mastered',
      description: 'Read or download your first PDF from the Digital Library.',
      unlocked_at: badges.first_pdf_mastered ?? null,
      progress_label: `${Math.min(1, pdfCount)}/1 PDF`,
      progress_percent: pdfCount >= 1 ? 100 : 0,
    },
    {
      badge_key: 'streak_7_days',
      badge_title: '7-Day Streak',
      description: 'Study consistently for 7 consecutive days.',
      unlocked_at: badges.streak_7_days ?? null,
      progress_label: `${Math.min(7, state.streak_days)}/7 days`,
      progress_percent: Math.min(100, Math.round((state.streak_days / 7) * 100)),
    },
    {
      badge_key: 'branch_top_10',
      badge_title: 'Branch Top 10',
      description: 'Earn XP and place in the Top 10 of your Academic Branch.',
      unlocked_at: badges.branch_top_10 ?? null,
      progress_label: branchRank !== null && state.xp > 0 ? `Rank #${branchRank}` : 'Earn XP to qualify',
      progress_percent: badges.branch_top_10 ? 100 : state.xp > 0 ? 70 : 0,
    },
    {
      badge_key: 'library_contributor',
      badge_title: 'Library Contributor',
      description: 'Upload and share study material to the Digital Library.',
      unlocked_at: badges.library_contributor ?? null,
      progress_label: `${Math.min(1, contribCount)}/1 upload`,
      progress_percent: contribCount >= 1 ? 100 : 0,
    },
  ]
}

async function tryNotifyServerXp(payload: {
  action_type: XpActionType
  xp_earned: number
  dedup_key?: string
  label: string
}) {
  const token = getToken()
  if (!token) return
  try {
    await fetch('/api/gamification/xp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    })
  } catch {
    /* backend endpoint optional until deployed */
  }
}

/**
 * Awards XP, updates daily study streak, unlocks qualifying achievements, and
 * emits a live update event across the UI. Deduplicates repeated actions when
 * `dedupKey` is supplied.
 */
export function awardXp(params: {
  userId: string | number
  actionType: XpActionType
  xpOverride?: number
  label?: string
  dedupKey?: string
}): { awarded: boolean; xpEarned: number; totalXp: number; streakDays: number } {
  const state = readGamificationState(params.userId)
  if (params.dedupKey && state.logs.some((log) => log.dedup_key === params.dedupKey)) {
    return { awarded: false, xpEarned: 0, totalXp: state.xp, streakDays: state.streak_days }
  }

  const rule = XP_RULES[params.actionType]
  const xpEarned = Math.max(1, params.xpOverride ?? rule.xp)
  const label = params.label ?? rule.label
  const { streak, today } = nextStreak(state.streak_days, state.last_study_date)

  const newLog: XpLogRecord = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `xp-${Date.now()}`,
    student_id: String(params.userId),
    action_type: params.actionType,
    label,
    xp_earned: xpEarned,
    dedup_key: params.dedupKey,
    created_at: new Date().toISOString(),
  }

  const updated: UserGamificationState = {
    xp: state.xp + xpEarned,
    streak_days: streak,
    last_study_date: today,
    logs: [newLog, ...state.logs].slice(0, 200),
    unlocked_badges: state.unlocked_badges,
  }
  updated.unlocked_badges = evaluateUnlockedBadges(updated, null)

  writeGamificationState(params.userId, updated)
  void tryNotifyServerXp({ action_type: params.actionType, xp_earned: xpEarned, dedup_key: params.dedupKey, label })

  return { awarded: true, xpEarned, totalXp: updated.xp, streakDays: updated.streak_days }
}

/**
 * Fetches leaderboard entries from Amplify Data API (`public.profiles`) when
 * configured, merging the logged-in user's live local XP & streak state.
 */
export async function fetchLeaderboard(
  currentUser: User,
  remoteStreakFallback = 0,
): Promise<LeaderboardEntry[]> {
  const localState = readGamificationState(currentUser.id)
  const myBranch: Branch = currentUser.branch ?? 'CSE'
  const myXp = Math.max(localState.xp, currentUser.xp ?? 0)
  const myStreak = Math.max(localState.streak_days, currentUser.streak_days ?? 0, remoteStreakFallback)

  const rawRows: Omit<LeaderboardEntry, 'rank' | 'tier'>[] = []

  if (AMPLIFY_BACKEND_URL && AMPLIFY_PUBLISHABLE_KEY) {
    try {
      const token = getToken()
      const resp = await fetch(
        `${AMPLIFY_BACKEND_URL}/rest/profiles?select=user_id,full_name,branch,xp,streak_days,role,status&status=eq.active&order=xp.desc`,
        {
          headers: {
            apikey: AMPLIFY_PUBLISHABLE_KEY,
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
      )
      if (resp.ok) {
        const rows = (await resp.json()) as Array<{
          user_id: string
          full_name: string
          branch?: Branch
          xp?: number
          streak_days?: number
          role?: string
        }>
        if (Array.isArray(rows)) {
          for (const row of rows) {
            rawRows.push({
              user_id: String(row.user_id),
              full_name: row.full_name,
              branch: (row.branch ?? 'Common') as Branch,
              xp: Number(row.xp ?? 0),
              streak_days: Number(row.streak_days ?? 0),
              role: row.role ?? 'student',
            })
          }
        }
      }
    } catch {
      /* fall through to current user entry */
    }
  }

  const selfId = String(currentUser.id)
  const existingSelfIdx = rawRows.findIndex((r) => r.user_id === selfId)
  if (existingSelfIdx >= 0) {
    rawRows[existingSelfIdx] = {
      ...rawRows[existingSelfIdx],
      full_name: currentUser.full_name,
      branch: myBranch,
      xp: Math.max(rawRows[existingSelfIdx].xp, myXp),
      streak_days: Math.max(rawRows[existingSelfIdx].streak_days, myStreak),
    }
  } else {
    rawRows.push({
      user_id: selfId,
      full_name: currentUser.full_name,
      branch: myBranch,
      xp: myXp,
      streak_days: myStreak,
      role: currentUser.role,
    })
  }

  rawRows.sort((a, b) => b.xp - a.xp || b.streak_days - a.streak_days || a.full_name.localeCompare(b.full_name))

  return rawRows.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
    tier: getTier(entry.xp).name,
  }))
}
