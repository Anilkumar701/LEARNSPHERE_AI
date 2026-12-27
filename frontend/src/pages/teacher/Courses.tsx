import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  FileText,
  LayoutList,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { courseApi } from '../../api/services'
import { MaterialUploader, createMaterialDraft, type MaterialUploadDraft } from '../../components/MaterialUploader'
import { useAuth } from '../../context/AuthContext'
import {
  MATERIALS_UPDATED_EVENT,
  deleteCourseMaterial,
  downloadCourseMaterial,
  formatBytes,
  listCourseMaterials,
  uploadCourseMaterial,
} from '../../lib/courseMaterials'
import { Markdown } from '../../components/Markdown'
import { EmptyState, ErrorBanner, Modal, OllamaBanner, PageHeader, Spinner, StatCard } from '../../components/ui'
import { errorMessage, formatMinutes, isOllamaOffline } from '../../lib/hooks'
import type { CourseDetail, CourseMaterialRecord, CourseSummary, Lesson, Module } from '../../types'

type CourseFilter = 'all' | 'published' | 'draft'

export default function TeacherCourses() {
  const { courseId } = useParams()
  const id = courseId ? Number(courseId) : null
  if (id !== null && Number.isFinite(id)) return <CourseBuilder courseId={id} />
  return <CourseList />
}

function CourseList() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [subject, setSubject] = useState('')
  const [published, setPublished] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<unknown>(null)
  const [materialDraft, setMaterialDraft] = useState<MaterialUploadDraft>(() => createMaterialDraft())
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [uploadStage, setUploadStage] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<CourseFilter>('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setCourses(await courseApi.list())
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const openCreate = () => {
    setTitle('')
    setDescription('')
    setSubject('')
    setPublished(false)
    setMaterialDraft(createMaterialDraft({ branch: user?.branch ?? 'CSE' }))
    setUploadProgress(null)
    setUploadStage('')
    setFormError(null)
    setOpen(true)
  }

  const handleCreate = async () => {
    if (!title.trim()) {
      setFormError(new Error('A course title is required.'))
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const created = await courseApi.create({
        title: title.trim(),
        description: description.trim(),
        subject: subject.trim(),
        published,
      })
      if (materialDraft.file) {
        await uploadCourseMaterial({
          file: materialDraft.file,
          courseId: created.id,
          topicId: materialDraft.topicTitle.trim() || 'overview',
          teacherId: String(user?.id ?? 'teacher'),
          title: materialDraft.title || materialDraft.file.name,
          branch: materialDraft.branch,
          semester: materialDraft.semester,
          scheme: materialDraft.scheme,
          subject: materialDraft.subject || subject.trim() || title.trim(),
          topicTitle: materialDraft.topicTitle || 'Course Overview',
          onProgress: (pct, stage) => {
            setUploadProgress(pct)
            setUploadStage(stage)
          },
        })
      }
      setOpen(false)
      navigate(`/teacher/courses/${created.id}`)
    } catch (err) {
      setFormError(err)
    } finally {
      setSaving(false)
    }
  }

  const list = useMemo(() => {
    const source = courses ?? []
    const needle = query.trim().toLowerCase()
    return source.filter((course) => {
      if (filter === 'published' && !course.published) return false
      if (filter === 'draft' && course.published) return false
      if (!needle) return true
      return course.title.toLowerCase().includes(needle) || course.subject.toLowerCase().includes(needle)
    })
  }, [courses, query, filter])

  const publishedCount = (courses ?? []).filter((course) => course.published).length
  const totalLessons = (courses ?? []).reduce((sum, course) => sum + course.lesson_count, 0)

  return (
    <div>
      <PageHeader
        title="Curriculum builder"
        subtitle="Author courses, organise modules, and write lessons."
        actions={
          <button type="button" className="btn-primary" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New course
          </button>
        }
      />

      {error !== null && <ErrorBanner message={errorMessage(error)} onRetry={load} />}
      {error !== null && isOllamaOffline(error) && <OllamaBanner />}

      {loading && !courses ? (
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      ) : !courses ? null : courses.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No courses yet"
          description="Create a course to start building modules and lessons for your learners."
          action={
            <button type="button" className="btn-primary" onClick={openCreate}>
              <Plus className="h-4 w-4" /> New course
            </button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Courses" value={courses.length} hint="Total authored" icon={<BookOpen className="h-4 w-4" />} />
            <StatCard
              label="Published"
              value={publishedCount}
              hint={`${courses.length - publishedCount} still in draft`}
              tone="teal"
              icon={<ChevronRight className="h-4 w-4" />}
            />
            <StatCard label="Lessons" value={totalLessons} hint="Across all courses" icon={<LayoutList className="h-4 w-4" />} />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-9"
                style={{ minWidth: 240 }}
                placeholder="Search courses"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search courses"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['all', 'All'],
                ['published', 'Published'],
                ['draft', 'Drafts'],
              ] as [CourseFilter, string][]).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    filter === key
                      ? 'bg-[var(--ls-navy)] text-white'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {list.length === 0 ? (
            <div className="card px-5 py-10 text-center text-sm text-slate-500">
              No courses match your filters.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((course) => (
                <Link
                  key={course.id}
                  to={`/teacher/courses/${course.id}`}
                  className="card card-hover flex flex-col p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{course.title}</h3>
                    <span className={`${course.published ? 'badge-green' : 'badge-slate'} shrink-0`}>
                      {course.published ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  {course.subject && <span className="badge-blue mt-2 self-start">{course.subject}</span>}
                  <p className="mt-2 line-clamp-2 flex-1 text-sm text-slate-500">
                    {course.description || 'No description yet.'}
                  </p>
                  <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span>{course.module_count} modules</span>
                    <span>{course.lesson_count} lessons</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        open={open}
        wide
        title="New course"
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={handleCreate} disabled={saving}>
              {saving && <Spinner />} Create course
            </button>
          </>
        }
      >
        {formError !== null && <ErrorBanner message={errorMessage(formError)} />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="new-course-title">
              Title
            </label>
            <input
              id="new-course-title"
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Introduction to Data Structures"
            />
          </div>
          <div>
            <label className="label" htmlFor="new-course-subject">
              Subject
            </label>
            <input
              id="new-course-subject"
              className="input"
              value={subject}
              onChange={(event) => {
                const value = event.target.value
                setSubject(value)
                setMaterialDraft((prev) => ({ ...prev, subject: prev.subject || value }))
              }}
              placeholder="Data Structures & Algorithms"
            />
          </div>
          <div>
            <label className="label" htmlFor="new-course-description">
              Description
            </label>
            <textarea
              id="new-course-description"
              className="input min-h-[84px]"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What will learners take away from this course?"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              checked={published}
              onChange={(event) => setPublished(event.target.checked)}
            />
            Publish immediately
          </label>

          <MaterialUploader
            draft={materialDraft}
            onChange={setMaterialDraft}
            courseId="new-course"
            topicId="overview"
            progress={uploadProgress}
            progressStage={uploadStage}
            uploading={saving}
            compact
          />
        </div>
      </Modal>
    </div>
  )
}

function CourseBuilder({ courseId }: { courseId: number }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [materials, setMaterials] = useState<CourseMaterialRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<unknown>(null)
  const [expanded, setExpanded] = useState<Record<number, boolean>>({})
  const [togglingPublish, setTogglingPublish] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [reordering, setReordering] = useState(false)

  const [editOpen, setEditOpen] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editSubject, setEditSubject] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<unknown>(null)
  const [editMaterialDraft, setEditMaterialDraft] = useState<MaterialUploadDraft>(() => createMaterialDraft())
  const [editUploadProgress, setEditUploadProgress] = useState<number | null>(null)
  const [editUploadStage, setEditUploadStage] = useState('')

  const [moduleOpen, setModuleOpen] = useState(false)
  const [editingModule, setEditingModule] = useState<Module | null>(null)
  const [moduleTitle, setModuleTitle] = useState('')
  const [moduleDescription, setModuleDescription] = useState('')
  const [moduleSaving, setModuleSaving] = useState(false)
  const [moduleError, setModuleError] = useState<unknown>(null)

  const [lessonOpen, setLessonOpen] = useState(false)
  const [lessonModuleId, setLessonModuleId] = useState<number | null>(null)
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null)
  const [lessonTitle, setLessonTitle] = useState('')
  const [lessonContent, setLessonContent] = useState('')
  const [lessonMinutes, setLessonMinutes] = useState('15')
  const [lessonSaving, setLessonSaving] = useState(false)
  const [lessonError, setLessonError] = useState<unknown>(null)
  const [lessonMaterialDraft, setLessonMaterialDraft] = useState<MaterialUploadDraft>(() => createMaterialDraft())
  const [lessonUploadProgress, setLessonUploadProgress] = useState<number | null>(null)
  const [lessonUploadStage, setLessonUploadStage] = useState('')

  const refreshMaterials = useCallback(() => {
    setMaterials(listCourseMaterials(courseId))
  }, [courseId])

  useEffect(() => {
    refreshMaterials()
    const onUpdated = () => refreshMaterials()
    window.addEventListener(MATERIALS_UPDATED_EVENT, onUpdated)
    return () => window.removeEventListener(MATERIALS_UPDATED_EVENT, onUpdated)
  }, [refreshMaterials])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setCourse(await courseApi.get(courseId))
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [courseId])

  useEffect(() => {
    void load()
  }, [load])

  const openEdit = () => {
    if (!course) return
    setEditTitle(course.title)
    setEditDescription(course.description)
    setEditSubject(course.subject)
    setEditMaterialDraft(
      createMaterialDraft({
        branch: user?.branch ?? 'CSE',
        subject: course.subject,
        topicTitle: 'Course Overview',
      }),
    )
    setEditUploadProgress(null)
    setEditUploadStage('')
    setEditError(null)
    setEditOpen(true)
  }

  const saveEdit = async () => {
    if (!course) return
    if (!editTitle.trim()) {
      setEditError(new Error('A course title is required.'))
      return
    }
    setEditSaving(true)
    setEditError(null)
    try {
      await courseApi.update(course.id, {
        title: editTitle.trim(),
        description: editDescription.trim(),
        subject: editSubject.trim(),
      })
      if (editMaterialDraft.file) {
        await uploadCourseMaterial({
          file: editMaterialDraft.file,
          courseId: course.id,
          topicId: editMaterialDraft.topicTitle.trim() || 'overview',
          teacherId: String(user?.id ?? 'teacher'),
          title: editMaterialDraft.title || editMaterialDraft.file.name,
          branch: editMaterialDraft.branch,
          semester: editMaterialDraft.semester,
          scheme: editMaterialDraft.scheme,
          subject: editMaterialDraft.subject || editSubject.trim() || course.subject,
          topicTitle: editMaterialDraft.topicTitle || 'Course Overview',
          onProgress: (pct, stage) => {
            setEditUploadProgress(pct)
            setEditUploadStage(stage)
          },
        })
        refreshMaterials()
      }
      setEditOpen(false)
      await load()
    } catch (err) {
      setEditError(err)
    } finally {
      setEditSaving(false)
    }
  }

  const togglePublish = async () => {
    if (!course) return
    setTogglingPublish(true)
    setActionError(null)
    try {
      await courseApi.update(course.id, { published: !course.published })
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setTogglingPublish(false)
    }
  }

  const deleteCourse = async () => {
    if (!course) return
    if (!window.confirm(`Delete "${course.title}" and all of its modules and lessons?`)) return
    setDeleting(true)
    setActionError(null)
    try {
      await courseApi.remove(course.id)
      navigate('/teacher/courses')
    } catch (err) {
      setActionError(err)
      setDeleting(false)
    }
  }

  const openAddModule = () => {
    setEditingModule(null)
    setModuleTitle('')
    setModuleDescription('')
    setModuleError(null)
    setModuleOpen(true)
  }

  const openEditModule = (module: Module) => {
    setEditingModule(module)
    setModuleTitle(module.title)
    setModuleDescription(module.description)
    setModuleError(null)
    setModuleOpen(true)
  }

  const saveModule = async () => {
    if (!moduleTitle.trim()) {
      setModuleError(new Error('A module title is required.'))
      return
    }
    setModuleSaving(true)
    setModuleError(null)
    try {
      if (editingModule) {
        await courseApi.updateModule(editingModule.id, {
          title: moduleTitle.trim(),
          description: moduleDescription.trim(),
        })
      } else {
        await courseApi.addModule(courseId, { title: moduleTitle.trim(), description: moduleDescription.trim() })
      }
      setModuleOpen(false)
      await load()
    } catch (err) {
      setModuleError(err)
    } finally {
      setModuleSaving(false)
    }
  }

  const deleteModule = async (module: Module) => {
    if (!window.confirm(`Delete module "${module.title}" and its lessons?`)) return
    setActionError(null)
    try {
      await courseApi.removeModule(module.id)
      await load()
    } catch (err) {
      setActionError(err)
    }
  }

  const openAddLesson = (moduleId: number) => {
    setEditingLesson(null)
    setLessonModuleId(moduleId)
    setLessonTitle('')
    setLessonContent('')
    setLessonMinutes('15')
    setLessonMaterialDraft(
      createMaterialDraft({
        branch: user?.branch ?? 'CSE',
        subject: course?.subject ?? '',
        topicTitle: '',
      }),
    )
    setLessonUploadProgress(null)
    setLessonUploadStage('')
    setLessonError(null)
    setLessonOpen(true)
  }

  const openEditLesson = (moduleId: number, lesson: Lesson) => {
    setEditingLesson(lesson)
    setLessonModuleId(moduleId)
    setLessonTitle(lesson.title)
    setLessonContent(lesson.content_md)
    setLessonMinutes(String(lesson.estimated_minutes))
    setLessonMaterialDraft(
      createMaterialDraft({
        branch: user?.branch ?? 'CSE',
        subject: course?.subject ?? '',
        topicTitle: lesson.title,
      }),
    )
    setLessonUploadProgress(null)
    setLessonUploadStage('')
    setLessonError(null)
    setLessonOpen(true)
  }

  const saveLesson = async () => {
    if (!lessonTitle.trim()) {
      setLessonError(new Error('A lesson title is required.'))
      return
    }
    const minutes = Number(lessonMinutes)
    if (!Number.isFinite(minutes) || minutes <= 0) {
      setLessonError(new Error('Estimated minutes must be a positive number.'))
      return
    }
    setLessonSaving(true)
    setLessonError(null)
    try {
      let targetTopicId: number | string = editingLesson?.id ?? 'topic'
      if (editingLesson) {
        await courseApi.updateLesson(editingLesson.id, {
          title: lessonTitle.trim(),
          content_md: lessonContent,
          estimated_minutes: Math.round(minutes),
        })
      } else if (lessonModuleId !== null) {
        const createdLesson = await courseApi.addLesson(lessonModuleId, {
          title: lessonTitle.trim(),
          content_md: lessonContent,
          estimated_minutes: Math.round(minutes),
        })
        targetTopicId = createdLesson.id
      }
      if (lessonMaterialDraft.file) {
        await uploadCourseMaterial({
          file: lessonMaterialDraft.file,
          courseId,
          topicId: targetTopicId,
          teacherId: String(user?.id ?? 'teacher'),
          title: lessonMaterialDraft.title || lessonMaterialDraft.file.name,
          branch: lessonMaterialDraft.branch,
          semester: lessonMaterialDraft.semester,
          scheme: lessonMaterialDraft.scheme,
          subject: lessonMaterialDraft.subject || course?.subject || '',
          topicTitle: lessonMaterialDraft.topicTitle || lessonTitle.trim(),
          onProgress: (pct, stage) => {
            setLessonUploadProgress(pct)
            setLessonUploadStage(stage)
          },
        })
        refreshMaterials()
      }
      setLessonOpen(false)
      await load()
    } catch (err) {
      setLessonError(err)
    } finally {
      setLessonSaving(false)
    }
  }

  const deleteLesson = async (lesson: Lesson) => {
    if (!window.confirm(`Delete lesson "${lesson.title}"?`)) return
    setActionError(null)
    try {
      await courseApi.removeLesson(lesson.id)
      await load()
    } catch (err) {
      setActionError(err)
    }
  }

  const toggleLesson = (lessonId: number) =>
    setExpanded((prev) => ({ ...prev, [lessonId]: !prev[lessonId] }))

  if (loading && !course) {
    return (
      <div>
        <PageHeader title="Course" subtitle="Loading course..." />
        <div className="flex items-center justify-center py-20 text-slate-400">
          <Spinner className="h-6 w-6" />
        </div>
      </div>
    )
  }

  if (!course) {
    return (
      <div>
        <PageHeader
          title="Course"
          actions={
            <Link to="/teacher/courses" className="btn-secondary">
              <LayoutList className="h-4 w-4" /> All courses
            </Link>
          }
        />
        <ErrorBanner message={error !== null ? errorMessage(error) : 'Course not found.'} onRetry={load} />
        {error !== null && isOllamaOffline(error) && <OllamaBanner />}
      </div>
    )
  }

  const modules = [...course.modules].sort((a, b) => a.position - b.position)
  const totalLessons = course.modules.reduce((sum, module) => sum + module.lessons.length, 0)
  const totalMinutes = course.modules.reduce(
    (sum, module) => sum + module.lessons.reduce((inner, lesson) => inner + lesson.estimated_minutes, 0),
    0,
  )

  const moveModule = async (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= modules.length) return
    const reordered = [...modules]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    setReordering(true)
    setActionError(null)
    try {
      await Promise.all(reordered.map((module, position) => courseApi.updateModule(module.id, { position: position + 1 })))
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setReordering(false)
    }
  }

  const moveLesson = async (module: Module, index: number, direction: -1 | 1) => {
    const lessons = [...module.lessons].sort((a, b) => a.position - b.position)
    const target = index + direction
    if (target < 0 || target >= lessons.length) return
    const reordered = [...lessons]
    ;[reordered[index], reordered[target]] = [reordered[target], reordered[index]]
    setReordering(true)
    setActionError(null)
    try {
      await Promise.all(reordered.map((lesson, position) => courseApi.updateLesson(lesson.id, { position: position + 1 })))
      await load()
    } catch (err) {
      setActionError(err)
    } finally {
      setReordering(false)
    }
  }

  return (
    <div>
      <PageHeader
        title={course.title}
        subtitle={course.subject || 'No subject'}
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={openEdit}>
              <Pencil className="h-4 w-4" /> Edit details
            </button>
            <button type="button" className="btn-secondary" onClick={togglePublish} disabled={togglingPublish}>
              {togglingPublish && <Spinner />} {course.published ? 'Unpublish' : 'Publish'}
            </button>
            <button type="button" className="btn-danger" onClick={deleteCourse} disabled={deleting}>
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </>
        }
      />

      {actionError !== null && <ErrorBanner message={errorMessage(actionError)} />}
      {actionError !== null && isOllamaOffline(actionError) && <OllamaBanner />}

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Status" value={course.published ? 'Published' : 'Draft'} hint="Visibility to learners" icon={<BookOpen className="h-4 w-4" />} />
        <StatCard label="Modules" value={modules.length} hint="Curriculum sections" icon={<LayoutList className="h-4 w-4" />} />
        <StatCard label="Lessons" value={totalLessons} hint="Total lessons" tone="teal" icon={<LayoutList className="h-4 w-4" />} />
        <StatCard label="Est. duration" value={formatMinutes(totalMinutes)} hint="Sum of lesson time" icon={<ChevronRight className="h-4 w-4" />} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {reordering && (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Spinner className="h-3.5 w-3.5" /> Saving order…
          </span>
        )}
        <Link to="/teacher/courses" className="btn-ghost btn-sm ml-auto">
          <LayoutList className="h-4 w-4" /> All courses
        </Link>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">Curriculum</h2>
        <button type="button" className="btn-primary btn-sm" onClick={openAddModule}>
          <Plus className="h-4 w-4" /> Add module
        </button>
      </div>

      {modules.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-5 w-5" />}
          title="No modules yet"
          description="Add your first module to start structuring this course."
          action={
            <button type="button" className="btn-primary" onClick={openAddModule}>
              <Plus className="h-4 w-4" /> Add module
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {modules.map((module, moduleIndex) => {
            const lessons = [...module.lessons].sort((a, b) => a.position - b.position)
            return (
              <div key={module.id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <span className="badge-slate shrink-0">Module {moduleIndex + 1}</span>
                      <span className="truncate">{module.title}</span>
                    </h3>
                    {module.description && <p className="mt-1 text-sm text-slate-500">{module.description}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => moveModule(moduleIndex, -1)}
                      disabled={moduleIndex === 0 || reordering}
                      aria-label="Move module up"
                      title="Move up"
                    >
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => moveModule(moduleIndex, 1)}
                      disabled={moduleIndex === modules.length - 1 || reordering}
                      aria-label="Move module down"
                      title="Move down"
                    >
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => openEditModule(module)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button type="button" className="btn-danger btn-sm" onClick={() => deleteModule(module)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {lessons.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-sm text-slate-400">
                      No lessons yet.
                    </p>
                  ) : (
                    lessons.map((lesson, lessonIndex) => (
                      <div key={lesson.id} className="rounded-lg border border-slate-200">
                        <div className="flex items-center justify-between gap-3 px-3 py-2">
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            onClick={() => toggleLesson(lesson.id)}
                            aria-expanded={Boolean(expanded[lesson.id])}
                          >
                            {expanded[lesson.id] ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                            )}
                            <span className="truncate text-sm font-medium text-slate-800">{lesson.title}</span>
                            <span className="badge-slate shrink-0">{formatMinutes(lesson.estimated_minutes)}</span>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              className="btn-ghost btn-sm"
                              onClick={() => moveLesson(module, lessonIndex, -1)}
                              disabled={lessonIndex === 0 || reordering}
                              aria-label="Move lesson up"
                              title="Move up"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost btn-sm"
                              onClick={() => moveLesson(module, lessonIndex, 1)}
                              disabled={lessonIndex === lessons.length - 1 || reordering}
                              aria-label="Move lesson down"
                              title="Move down"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost btn-sm"
                              onClick={() => openEditLesson(module.id, lesson)}
                              aria-label="Edit lesson"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                              onClick={() => deleteLesson(lesson)}
                              aria-label="Delete lesson"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {expanded[lesson.id] && (
                          <div className="space-y-3 border-t border-slate-200 bg-slate-50/60 px-4 py-3">
                            {lesson.content_md.trim() ? (
                              <Markdown source={lesson.content_md} />
                            ) : (
                              <p className="text-sm text-slate-400">No content yet.</p>
                            )}
                            {materials.filter((m) => m.topic_id === String(lesson.id)).length > 0 && (
                              <div className="border-t border-slate-200 pt-3">
                                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Attached Topic Materials
                                </p>
                                <div className="space-y-1.5">
                                  {materials
                                    .filter((m) => m.topic_id === String(lesson.id))
                                    .map((mat) => (
                                      <div
                                        key={mat.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                                      >
                                        <div className="flex min-w-0 items-center gap-2">
                                          <FileText className="h-4 w-4 shrink-0 text-[var(--ls-primary)]" />
                                          <span className="truncate text-sm font-medium text-slate-800">{mat.title}</span>
                                          <span className="badge-blue">{mat.file_type}</span>
                                          <span className="badge-slate">{mat.branch}</span>
                                          <span className="text-xs text-slate-500">
                                            Sem {mat.semester}
                                            {mat.size_bytes ? ` · ${formatBytes(mat.size_bytes)}` : ''}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            className="btn-ghost btn-sm"
                                            onClick={() => void downloadCourseMaterial(mat).catch((e) => setActionError(e))}
                                            title={mat.s3_key}
                                          >
                                            <Download className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            className="btn-ghost btn-sm text-red-600 hover:bg-red-50"
                                            onClick={() => void deleteCourseMaterial(mat)}
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                  <button type="button" className="btn-secondary btn-sm" onClick={() => openAddLesson(module.id)}>
                    <Plus className="h-3.5 w-3.5" /> Add lesson
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Modal
        open={editOpen}
        wide
        title="Edit course details"
        onClose={() => setEditOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={saveEdit} disabled={editSaving}>
              {editSaving && <Spinner />} Save changes
            </button>
          </>
        }
      >
        {editError !== null && <ErrorBanner message={errorMessage(editError)} />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="edit-course-title">
              Title
            </label>
            <input
              id="edit-course-title"
              className="input"
              value={editTitle}
              onChange={(event) => setEditTitle(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="edit-course-subject">
              Subject
            </label>
            <input
              id="edit-course-subject"
              className="input"
              value={editSubject}
              onChange={(event) => setEditSubject(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="edit-course-description">
              Description
            </label>
            <textarea
              id="edit-course-description"
              className="input min-h-[84px]"
              value={editDescription}
              onChange={(event) => setEditDescription(event.target.value)}
            />
          </div>
          <MaterialUploader
            draft={editMaterialDraft}
            onChange={setEditMaterialDraft}
            courseId={course.id}
            topicId="overview"
            progress={editUploadProgress}
            progressStage={editUploadStage}
            uploading={editSaving}
            compact
          />
        </div>
      </Modal>

      <Modal
        open={moduleOpen}
        title={editingModule ? 'Edit module' : 'Add module'}
        onClose={() => setModuleOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setModuleOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={saveModule} disabled={moduleSaving}>
              {moduleSaving && <Spinner />} {editingModule ? 'Save module' : 'Add module'}
            </button>
          </>
        }
      >
        {moduleError !== null && <ErrorBanner message={errorMessage(moduleError)} />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="module-title">
              Module title
            </label>
            <input
              id="module-title"
              className="input"
              value={moduleTitle}
              onChange={(event) => setModuleTitle(event.target.value)}
              placeholder="Foundations"
            />
          </div>
          <div>
            <label className="label" htmlFor="module-description">
              Description
            </label>
            <textarea
              id="module-description"
              className="input min-h-[80px]"
              value={moduleDescription}
              onChange={(event) => setModuleDescription(event.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={lessonOpen}
        wide
        title={editingLesson ? 'Edit lesson' : 'Add lesson'}
        onClose={() => setLessonOpen(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setLessonOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={saveLesson} disabled={lessonSaving}>
              {lessonSaving && <Spinner />} {editingLesson ? 'Save lesson' : 'Add lesson'}
            </button>
          </>
        }
      >
        {lessonError !== null && <ErrorBanner message={errorMessage(lessonError)} />}
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="lesson-title">
              Topic / Lesson title
            </label>
            <input
              id="lesson-title"
              className="input"
              value={lessonTitle}
              onChange={(event) => {
                const val = event.target.value
                setLessonTitle(val)
                setLessonMaterialDraft((prev) => ({ ...prev, topicTitle: val }))
              }}
              placeholder="Binary Trees & Traversals"
            />
          </div>
          <div>
            <label className="label" htmlFor="lesson-content">
              Content (Markdown)
            </label>
            <textarea
              id="lesson-content"
              className="input min-h-[160px] font-mono text-[13px]"
              value={lessonContent}
              onChange={(event) => setLessonContent(event.target.value)}
              placeholder={'## Learning objectives\n\n- Explain the ...'}
            />
          </div>
          <div className="w-40">
            <label className="label" htmlFor="lesson-minutes">
              Estimated minutes
            </label>
            <input
              id="lesson-minutes"
              type="number"
              min={1}
              className="input"
              value={lessonMinutes}
              onChange={(event) => setLessonMinutes(event.target.value)}
            />
          </div>
          <MaterialUploader
            draft={lessonMaterialDraft}
            onChange={setLessonMaterialDraft}
            courseId={courseId}
            topicId={editingLesson?.id ?? 'new-topic'}
            progress={lessonUploadProgress}
            progressStage={lessonUploadStage}
            uploading={lessonSaving}
            compact
          />
        </div>
      </Modal>
    </div>
  )
}
