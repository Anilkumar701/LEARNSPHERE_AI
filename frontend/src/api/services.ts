import { apiDelete, apiGet, apiPatch, apiPost, apiUpload, streamSSE, type StreamHandlers } from './client'
import type {
  AdminHealth,
  ApprovalResult,
  Attempt,
  AuthConfig,
  CaptchaTicket,
  CatalogFeed,
  CatalogMaterial,
  CatalogTrack,
  CatalogVideo,
  ChatMessage,
  ChatSession,
  ConfirmSignupResult,
  CourseDetail,
  CourseSummary,
  DocumentOut,
  Lesson,
  MessageOut,
  Module,
  OllamaStatus,
  Quiz,
  Role,
  SignupResult,
  StudentAnalytics,
  TeacherAnalytics,
  TokenOut,
  User,
} from '../types'

export interface SignupPayload {
  email: string
  full_name: string
  password: string
  role: Role
  institution_id?: string | null
  captcha_ticket: string
}

export const authApi = {
  config: () => apiGet<AuthConfig>('/api/auth/config'),
  verifyCaptcha: (token: string) => apiPost<CaptchaTicket>('/api/auth/captcha/verify', { token }),
  signup: (body: SignupPayload) => apiPost<SignupResult>('/api/auth/signup', body),
  confirmSignup: (body: { email: string; code: string }) => apiPost<ConfirmSignupResult>('/api/auth/confirm-signup', body),
  resendCode: (email: string) => apiPost<SignupResult>('/api/auth/resend-code', { email }),
  login: (body: { email: string; password: string; captcha_ticket: string }) => apiPost<TokenOut>('/api/auth/login', body),
  forgotPassword: (body: { email: string; captcha_ticket: string }) =>
    apiPost<MessageOut>('/api/auth/forgot-password', body),
  confirmForgotPassword: (body: { email: string; code: string; new_password: string }) =>
    apiPost<MessageOut>('/api/auth/confirm-forgot-password', body),
  me: () => apiGet<User>('/api/auth/me'),
}

export const courseApi = {
  list: () => apiGet<CourseSummary[]>('/api/courses'),
  catalog: () => apiGet<CourseSummary[]>('/api/courses/catalog'),
  get: (id: number | string) => apiGet<CourseDetail>(`/api/courses/${id}`),
  create: (body: { title: string; description: string; subject: string; published: boolean }) =>
    apiPost<CourseDetail>('/api/courses', body),
  update: (id: number | string, body: Partial<{ title: string; description: string; subject: string; published: boolean }>) =>
    apiPatch<CourseDetail>(`/api/courses/${id}`, body),
  remove: (id: number | string) => apiDelete(`/api/courses/${id}`),
  enroll: (id: number | string) => apiPost<CourseDetail>(`/api/courses/${id}/enroll`),
  addModule: (courseId: number | string, body: { title: string; description: string }) =>
    apiPost<Module>(`/api/courses/${courseId}/modules`, body),
  updateModule: (moduleId: number | string, body: Partial<{ title: string; description: string; position: number }>) =>
    apiPatch<Module>(`/api/modules/${moduleId}`, body),
  removeModule: (moduleId: number | string) => apiDelete(`/api/modules/${moduleId}`),
  addLesson: (moduleId: number | string, body: { title: string; content_md: string; estimated_minutes: number }) =>
    apiPost<Lesson>(`/api/modules/${moduleId}/lessons`, body),
  updateLesson: (lessonId: number | string, body: Partial<{ title: string; content_md: string; estimated_minutes: number; position: number }>) =>
    apiPatch<Lesson>(`/api/lessons/${lessonId}`, body),
  removeLesson: (lessonId: number | string) => apiDelete(`/api/lessons/${lessonId}`),
  setProgress: (lessonId: number | string, completed: boolean) => apiPost<Lesson>(`/api/lessons/${lessonId}/progress`, { completed }),
  heartbeat: (body: { seconds: number; course_id?: number | string; lesson_id?: number | string; document_id?: number }) =>
    apiPost<{ ok: boolean }>('/api/study/heartbeat', body),
}

export const ragApi = {
  listDocuments: () => apiGet<DocumentOut[]>('/api/documents'),
  upload: (form: FormData) => apiUpload<DocumentOut>('/api/documents', form),
  reindex: (id: number) => apiPost<DocumentOut>(`/api/documents/${id}/index`),
  remove: (id: number) => apiDelete(`/api/documents/${id}`),
  listSessions: () => apiGet<ChatSession[]>('/api/chat/sessions'),
  createSession: (body: { title?: string; document_id?: number | null; course_id?: number | null }) =>
    apiPost<ChatSession>('/api/chat/sessions', body),
  renameSession: (id: number, title: string) => apiPatch<ChatSession>(`/api/chat/sessions/${id}`, { title }),
  deleteSession: (id: number) => apiDelete(`/api/chat/sessions/${id}`),
  listMessages: (id: number) => apiGet<ChatMessage[]>(`/api/chat/sessions/${id}/messages`),
  streamMessage: (sessionId: number, content: string, handlers: StreamHandlers) =>
    streamSSE(`/api/chat/sessions/${sessionId}/stream`, { content }, handlers),
}

export const quizApi = {
  list: () => apiGet<Quiz[]>('/api/quizzes'),
  get: (id: number) => apiGet<Quiz>(`/api/quizzes/${id}`),
  create: (body: { title: string; description: string; course_id: number | null; module_id: number | null; published: boolean }) =>
    apiPost<Quiz>('/api/quizzes', body),
  update: (
    id: number,
    body: Partial<{ title: string; description: string; course_id: number | null; module_id: number | null; published: boolean; clear_module: boolean }>,
  ) => apiPatch<Quiz>(`/api/quizzes/${id}`, body),
  remove: (id: number) => apiDelete(`/api/quizzes/${id}`),
  addQuestion: (quizId: number, body: { prompt: string; options: string[]; correct_index: number; topic: string }) =>
    apiPost<Quiz['questions'][number]>(`/api/quizzes/${quizId}/questions`, body),
  updateQuestion: (questionId: number, body: Partial<{ prompt: string; options: string[]; correct_index: number; topic: string }>) =>
    apiPatch<Quiz['questions'][number]>(`/api/questions/${questionId}`, body),
  removeQuestion: (questionId: number) => apiDelete(`/api/questions/${questionId}`),
  generate: (body: { document_id: number; count: number; title?: string; course_id?: number | null; module_id?: number | null }) =>
    apiPost<Quiz>('/api/quizzes/generate', body),
  submit: (quizId: number, answers: { question_id: number; selected_index: number }[]) =>
    apiPost<Attempt>(`/api/quizzes/${quizId}/submit`, { answers }),
  myAttempts: () => apiGet<Attempt[]>('/api/quizzes/attempts/me'),
}

export const discoveryApi = {
  catalog: (params: { q?: string; category?: string; provider?: string } = {}) => {
    const search = new URLSearchParams()
    if (params.q) search.set('q', params.q)
    if (params.category) search.set('category', params.category)
    if (params.provider) search.set('provider', params.provider)
    const query = search.toString()
    return apiGet<CatalogFeed>(`/api/discovery/catalog${query ? `?${query}` : ''}`)
  },
  track: (id: string) => apiGet<CatalogTrack>(`/api/discovery/catalog/${encodeURIComponent(id)}`),
  video: (q: string) => apiGet<CatalogVideo>(`/api/discovery/video?q=${encodeURIComponent(q)}`),
  material: (url: string, title = '') =>
    apiGet<CatalogMaterial>(
      `/api/discovery/material?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`,
    ),
}

export const analyticsApi = {
  student: () => apiGet<StudentAnalytics>('/api/analytics/student'),
  teacher: () => apiGet<TeacherAnalytics>('/api/analytics/teacher'),
}

export const adminApi = {
  listUsers: () => apiGet<User[]>('/api/admin/users'),
  createUser: (body: { email: string; full_name: string; password: string; role: string }) =>
    apiPost<User>('/api/admin/users', body),
  patchUser: (id: number, body: Partial<{ full_name: string; role: string; is_active: boolean; password: string }>) =>
    apiPatch<User>(`/api/admin/users/${id}`, body),
  deleteUser: (id: number | string) => apiDelete(`/api/admin/users/${id}`),
  listApprovals: () => apiGet<User[]>('/api/admin/approvals'),
  approveUser: (id: number) => apiPost<ApprovalResult>(`/api/admin/approvals/${id}/approve`),
  rejectUser: (id: number) => apiPost<ApprovalResult>(`/api/admin/approvals/${id}/reject`),
  health: () => apiGet<AdminHealth>('/api/admin/health'),
  ollama: () => apiGet<OllamaStatus>('/api/health/ollama'),
}
