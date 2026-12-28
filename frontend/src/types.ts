export type Role = 'student' | 'teacher' | 'admin'

export const ACADEMIC_BRANCHES = ['CSE', 'ISE', 'ECE', 'EEE', 'AIML', 'Mechanical', 'Civil', 'Common'] as const

export type Branch = (typeof ACADEMIC_BRANCHES)[number]

export const ACCEPTED_MATERIAL_EXTENSIONS = '.pdf,.doc,.docx,.ppt,.pptx'

export const LIBRARY_CATEGORIES = ['Course Notes', 'Reference Books', 'Exam Prep'] as const

export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number]

export interface LibraryResourceRecord {
  id: string
  uploader_id: string
  uploader_name?: string
  uploader_role: Role
  title: string
  branch: Branch
  semester: number
  subject: string
  category: LibraryCategory
  s3_key: string
  filename: string
  size_bytes?: number
  academic_year?: string
  is_verified: boolean
  document_id?: number | null
  download_url?: string | null
  storage_mode: 's3' | 'local' | 'rag'
  created_at: string
}

export interface CourseMaterialRecord {
  id: string
  course_id: string
  topic_id: string
  teacher_id: string
  title: string
  branch: Branch
  semester: number
  scheme?: string | null
  subject: string
  topic_title: string
  s3_key: string
  file_type: string
  filename: string
  size_bytes?: number
  /** Linked RAG document id (when the file is a PDF indexed by the backend). */
  document_id?: number | null
  download_url?: string | null
  storage_mode: 's3' | 'local'
  created_at: string
}

export type UserStatus = 'active' | 'pending_approval' | 'rejected'

export type AuthProvider = 'local' | 'cognito'

export interface User {
  id: number
  email: string
  full_name: string
  branch?: Branch | null
  role: Role
  requested_role: Role | null
  institution_id: string | null
  status: UserStatus
  email_verified: boolean
  is_active: boolean
  xp?: number
  streak_days?: number
  created_at: string
}

export interface TokenOut {
  access_token: string
  token_type: string
  user: User
}

export interface CaptchaConfig {
  provider: string
  site_key: string
  required: boolean
}

export interface CognitoConfig {
  region: string
  user_pool_id: string
  client_id: string
  domain: string
}

export interface AuthConfig {
  provider: AuthProvider
  cognito: CognitoConfig | null
  captcha: CaptchaConfig
}

export interface CaptchaTicket {
  ticket: string
  expires_in: number
}

export interface SignupResult {
  needs_confirmation: boolean
  email: string
  status: string
  message: string
}

export interface ConfirmSignupResult {
  message: string
  status: string
  access_token: string | null
  token_type: string
  user: User | null
}

export interface MessageOut {
  message: string
}

export interface ApprovalResult {
  user: User
  message: string
}

export interface Lesson {
  id: number
  title: string
  content_md: string
  position: number
  estimated_minutes: number
  completed: boolean
}

export interface Module {
  id: number
  title: string
  description: string
  position: number
  lessons: Lesson[]
}

export interface CourseSummary {
  id: number
  title: string
  description: string
  subject: string
  published: boolean
  teacher_id: number
  teacher_name: string
  enrolled: boolean
  module_count: number
  lesson_count: number
  completed_lesson_count: number
  completion_percent: number
}

export interface CourseDetail extends CourseSummary {
  modules: Module[]
}

export interface Source {
  doc_id: number
  doc_title: string
  page_number: number
  excerpt: string
  score: number
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant' | string
  content: string
  sources: Source[]
  created_at: string
}

export interface ChatSession {
  id: number
  title: string
  document_id: number | null
  course_id: number | null
  created_at: string
  updated_at: string
}

export interface DocumentOut {
  id: number
  title: string
  original_filename: string
  course_id: number | null
  course_title: string | null
  subject: string | null
  kind: 'personal' | 'course' | string
  page_count: number
  chunk_count: number
  status: 'pending' | 'indexing' | 'ready' | 'error' | string
  indexed: boolean
  index_error: string | null
  owner_id: number
  can_delete: boolean
  created_at: string
}

export interface Question {
  id: number
  prompt: string
  options: string[]
  topic: string
  position: number
  correct_index: number | null
}

export interface Quiz {
  id: number
  title: string
  description: string
  course_id: number | null
  module_id: number | null
  document_id: number | null
  created_by: number
  published: boolean
  question_count: number
  created_at: string
  questions: Question[]
}

export interface AttemptReviewItem {
  question_id: number
  prompt: string
  options: string[]
  selected_index: number | null
  correct_index: number
  correct: boolean
  topic: string
}

export interface Attempt {
  id: number
  quiz_id: number
  quiz_title: string
  score_percent: number
  correct_count: number
  total: number
  created_at: string
  answers: AttemptReviewItem[]
}

export interface WeakTopic {
  topic: string
  incorrect: number
  attempts: number
  error_rate: number
}

export interface StudentAnalytics {
  completion_percent: number
  study_minutes: number
  average_quiz_score: number | null
  streak_days: number
  quiz_attempts: number
  enrolled_count: number
  weak_topics: WeakTopic[]
  study_series: { date: string; minutes: number }[]
  continue_learning: { course_id: number; course_title: string; lesson_id: number; lesson_title: string; module_title: string }[]
  recent_scores: { quiz_title: string; score_percent: number; taken_at: string }[]
}

export interface StudentProgress {
  user_id: number
  full_name: string
  email: string
  completion_percent: number
  study_minutes: number
  quiz_average: number | null
  online: boolean
}

export interface TeacherCourseReport {
  course_id: number
  title: string
  student_count: number
  average_completion: number
  students: StudentProgress[]
  weak_topics: WeakTopic[]
}

export interface TeacherAnalytics {
  courses: TeacherCourseReport[]
}

export interface OllamaStatus {
  reachable: boolean
  model: string
  model_available: boolean
  loaded_models: string[]
  installed_models: string[]
  provider?: string
  base_url?: string
}

export interface CatalogVideo {
  video_id: string
  title: string
  channel: string | null
  url: string
  embed_url: string
  thumbnail: string
}

export interface CatalogChapter {
  id: string
  title: string
  url: string
  video: CatalogVideo | null
}

export interface CatalogTrack {
  id: string
  title: string
  provider: string
  category: string
  level: string
  description: string
  url: string
  chapter_count: number
  video: CatalogVideo | null
  chapters: CatalogChapter[]
}

export interface CatalogFeed {
  fetched_at: string
  count: number
  providers: string[]
  categories: string[]
  tracks: CatalogTrack[]
}

export interface CatalogMaterialBlock {
  type: 'heading' | 'paragraph' | 'list' | 'code'
  text: string
  level: number | null
}

export interface CatalogMaterial {
  url: string
  title: string
  provider: string | null
  pdf_url?: string | null
  pdf_filename?: string | null
  blocks: CatalogMaterialBlock[]
}

export interface AdminHealth {
  users: number
  users_by_role: Record<string, number>
  courses: number
  indexed_pdfs: number
  vector_count: number
  quiz_attempts: number
  database: string
  ollama: OllamaStatus
}
