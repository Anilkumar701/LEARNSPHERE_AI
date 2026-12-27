import type { Branch } from '../types'

const QUIZZES_KEY = 'learnsphere_generated_quizzes_v1'
const ATTEMPTS_KEY = 'learnsphere_generated_attempts_v1'

export const GENERATED_QUIZZES_EVENT = 'learnsphere:generated-quizzes-updated'

export type QuizDifficulty = 'Easy' | 'Medium' | 'Hard'

export interface GeneratedQuestion {
  id: string
  question: string
  options: string[]
  correctIndex: number
  explanation: string
}

export interface GeneratedQuizRecord {
  id: string // e.g. "gen-<uuid>"
  title: string
  source_key: string // s3_key or uploaded filename key (used to deduplicate future sets)
  source_title: string
  source_type: 'course' | 'library' | 'upload'
  course_id?: string | null
  branch?: Branch | null
  subject?: string | null
  difficulty: QuizDifficulty
  focus?: string | null
  total_pages: number
  pages_used: number[]
  model?: string
  questions: GeneratedQuestion[]
  created_at: string
}

export interface GeneratedAttemptAnswer {
  question_id: string
  question: string
  options: string[]
  selected_index: number | null
  correct_index: number
  correct: boolean
  explanation: string
}

export interface GeneratedAttemptRecord {
  id: string
  quiz_id: string
  quiz_title: string
  score_percent: number
  correct_count: number
  total: number
  xp_awarded: number
  created_at: string
  answers: GeneratedAttemptAnswer[]
}

export function listGeneratedQuizzes(): GeneratedQuizRecord[] {
  try {
    const raw = window.localStorage.getItem(QUIZZES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as GeneratedQuizRecord[]) : []
  } catch {
    return []
  }
}

export function getGeneratedQuiz(id: string): GeneratedQuizRecord | null {
  return listGeneratedQuizzes().find((q) => q.id === id) ?? null
}

export function saveGeneratedQuiz(quiz: GeneratedQuizRecord): void {
  const existing = listGeneratedQuizzes().filter((q) => q.id !== quiz.id)
  try {
    window.localStorage.setItem(QUIZZES_KEY, JSON.stringify([quiz, ...existing].slice(0, 60)))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(GENERATED_QUIZZES_EVENT))
}

export function deleteGeneratedQuiz(id: string): void {
  const next = listGeneratedQuizzes().filter((q) => q.id !== id)
  try {
    window.localStorage.setItem(QUIZZES_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(GENERATED_QUIZZES_EVENT))
}

export function getExistingQuestionPromptsForPdf(sourceKey: string): string[] {
  const prompts: string[] = []
  for (const quiz of listGeneratedQuizzes()) {
    if (quiz.source_key === sourceKey) {
      for (const q of quiz.questions) prompts.push(q.question)
    }
  }
  return prompts.slice(-40)
}

export function listGeneratedAttempts(userId?: string | number): GeneratedAttemptRecord[] {
  try {
    const key = userId ? `${ATTEMPTS_KEY}:${userId}` : ATTEMPTS_KEY
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as GeneratedAttemptRecord[]) : []
  } catch {
    return []
  }
}

export function saveGeneratedAttempt(userId: string | number, attempt: GeneratedAttemptRecord): void {
  const key = `${ATTEMPTS_KEY}:${userId}`
  const existing = listGeneratedAttempts(userId)
  try {
    window.localStorage.setItem(key, JSON.stringify([attempt, ...existing].slice(0, 100)))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(GENERATED_QUIZZES_EVENT))
}
