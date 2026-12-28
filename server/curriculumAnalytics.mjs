/**
 * Real PostgreSQL curriculum enrichment & two-way Teacher ↔ Student analytics.
 *
 * All functions use Amplify Gen 3 `service_role` (`getAdminDbClient()`), so
 * callers in `server/index.mjs` MUST verify the Cognito JWT (and role where
 * restricted) before invoking write or teacher-scoped operations.
 */

import { getAdminDbClient } from './amplifyApi.mjs'

// Lightweight presence tracker (user_id -> last heartbeat epoch ms)
const _lastActive = new Map()
const ONLINE_WINDOW_MS = 5 * 60 * 1000

export function touchUserPresence(userId) {
  if (userId) _lastActive.set(String(userId), Date.now())
}

export function isUserOnline(userId) {
  const ts = _lastActive.get(String(userId))
  return Boolean(ts && Date.now() - ts < ONLINE_WINDOW_MS)
}

export async function listCoursesEnriched(user = null, { publishedOnly = false } = {}) {
  const db = getAdminDbClient()
  if (!db) return []

  let q = db.from('courses').select('*').order('created_at', { ascending: false })
  if (publishedOnly) q = q.eq('published', true)
  const { data: courses, error } = await q
  if (error || !Array.isArray(courses)) return []

  const [{ data: modules }, { data: lessons }, { data: enrollments }, { data: progress }] =
    await Promise.all([
      db.from('course_modules').select('id,course_id'),
      db.from('course_lessons').select('id,module_id'),
      user
        ? db.from('course_enrollments').select('course_id,user_id').eq('user_id', user.user_id)
        : Promise.resolve({ data: [] }),
      user
        ? db.from('lesson_progress').select('lesson_id,completed').eq('user_id', user.user_id)
        : Promise.resolve({ data: [] }),
    ])

  const moduleList = Array.isArray(modules) ? modules : []
  const lessonList = Array.isArray(lessons) ? lessons : []
  const enrolledSet = new Set((Array.isArray(enrollments) ? enrollments : []).map((e) => String(e.course_id)))
  const completedSet = new Set(
    (Array.isArray(progress) ? progress : []).filter((p) => p.completed).map((p) => String(p.lesson_id)),
  )

  const moduleToCourse = new Map()
  const moduleCountMap = new Map()
  for (const m of moduleList) {
    const cid = String(m.course_id)
    moduleToCourse.set(String(m.id), cid)
    moduleCountMap.set(cid, (moduleCountMap.get(cid) || 0) + 1)
  }

  const lessonCountMap = new Map()
  const completedCountMap = new Map()
  for (const l of lessonList) {
    const cid = moduleToCourse.get(String(l.module_id))
    if (!cid) continue
    lessonCountMap.set(cid, (lessonCountMap.get(cid) || 0) + 1)
    if (completedSet.has(String(l.id))) {
      completedCountMap.set(cid, (completedCountMap.get(cid) || 0) + 1)
    }
  }

  return courses.map((c) => {
    const cid = String(c.id)
    const module_count = Number(moduleCountMap.get(cid) || 0)
    const lesson_count = Number(lessonCountMap.get(cid) || 0)
    const done_count = Number(completedCountMap.get(cid) || 0)
    const completion_percent = lesson_count > 0 ? Math.round((done_count / lesson_count) * 100) : 0
    return {
      ...c,
      module_count,
      lesson_count,
      enrolled: enrolledSet.has(cid),
      completion_percent,
    }
  })
}

export async function getCourseDetailEnriched(courseId, user = null) {
  const db = getAdminDbClient()
  if (!db) return null
  const { data: courseRows } = await db.from('courses').select('*').eq('id', courseId).limit(1)
  const course = Array.isArray(courseRows) ? courseRows[0] : null
  if (!course) return null

  const { data: modules } = await db
    .from('course_modules')
    .select('*')
    .eq('course_id', courseId)
    .order('position', { ascending: true })
  const modList = Array.isArray(modules) ? modules : []
  const modIds = modList.map((m) => m.id)

  let lessonList = []
  if (modIds.length > 0) {
    const { data: lessons } = await db
      .from('course_lessons')
      .select('*')
      .in('module_id', modIds)
      .order('position', { ascending: true })
    lessonList = Array.isArray(lessons) ? lessons : []
  }

  let enrolled = false
  const completedSet = new Set()
  if (user) {
    const [{ data: enr }, { data: prog }] = await Promise.all([
      db.from('course_enrollments').select('course_id').eq('user_id', user.user_id).eq('course_id', courseId).limit(1),
      db.from('lesson_progress').select('lesson_id,completed').eq('user_id', user.user_id),
    ])
    enrolled = Array.isArray(enr) && enr.length > 0
    for (const p of Array.isArray(prog) ? prog : []) {
      if (p.completed) completedSet.add(String(p.lesson_id))
    }
  }

  const totalLessons = lessonList.length
  let completedLessons = 0
  const nestedModules = modList.map((m) => {
    const mLessons = lessonList
      .filter((l) => String(l.module_id) === String(m.id))
      .map((l) => {
        const done = completedSet.has(String(l.id))
        if (done) completedLessons += 1
        return { ...l, completed: done }
      })
    return { ...m, lessons: mLessons }
  })

  return {
    ...course,
    enrolled,
    module_count: nestedModules.length,
    lesson_count: totalLessons,
    completion_percent: totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0,
    modules: nestedModules,
  }
}

export async function recordStudyHeartbeat(user, seconds = 60) {
  if (!user) return { ok: false }
  touchUserPresence(user.user_id)
  const minutes = Math.max(1, Math.min(10, Math.round(Number(seconds || 60) / 60)))
  const db = getAdminDbClient()
  if (db) {
    await db.from('student_xp_logs').insert({
      student_id: user.user_id,
      action_type: 'study_heartbeat',
      xp_earned: minutes,
    }).catch(() => undefined)
  }
  return { ok: true, minutes_logged: minutes }
}

export async function buildStudentAnalytics(user) {
  const empty = {
    completion_percent: 0,
    study_minutes: 0,
    average_quiz_score: null,
    streak_days: Number(user?.streak_days ?? 0),
    quiz_attempts: 0,
    enrolled_count: 0,
    weak_topics: [],
    study_series: [],
    continue_learning: [],
    recent_scores: [],
  }
  if (!user) return empty
  const db = getAdminDbClient()
  if (!db) return empty

  touchUserPresence(user.user_id)
  const [courses, { data: xpLogs }, { data: attempts }, { data: profileRows }] = await Promise.all([
    listCoursesEnriched(user),
    db.from('student_xp_logs').select('action_type,xp_earned,created_at').eq('student_id', user.user_id).order('created_at', { ascending: false }).limit(200),
    db.from('quiz_attempts').select('*').eq('user_id', user.user_id).order('created_at', { ascending: false }).limit(50),
    db.from('profiles').select('streak_days,xp').eq('user_id', user.user_id).limit(1),
  ])

  const enrolled = courses.filter((c) => c.enrolled)
  const avgCompletion =
    enrolled.length > 0
      ? Math.round(enrolled.reduce((sum, c) => sum + Number(c.completion_percent || 0), 0) / enrolled.length)
      : 0

  const logs = Array.isArray(xpLogs) ? xpLogs : []
  let studyMinutes = 0
  const byDay = new Map()
  for (const log of logs) {
    const day = String(log.created_at || '').slice(0, 10)
    const addMins = log.action_type === 'study_heartbeat' ? Number(log.xp_earned || 1) : 5
    studyMinutes += addMins
    if (day) byDay.set(day, (byDay.get(day) || 0) + addMins)
  }

  const studySeries = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([date, minutes]) => ({ date, minutes }))

  const attemptList = Array.isArray(attempts) ? attempts : []
  const scores = attemptList
    .map((a) => Number(a.score_percent))
    .filter((n) => Number.isFinite(n))
  const averageQuizScore = scores.length > 0 ? Math.round(scores.reduce((s, n) => s + n, 0) / scores.length) : null

  const recentScores = attemptList.slice(0, 6).map((a) => ({
    quiz_title: a.quiz_title || 'Practice Quiz',
    score_percent: Number(a.score_percent || 0),
    taken_at: a.created_at,
  }))

  const streakDays = Number(profileRows?.[0]?.streak_days ?? user.streak_days ?? 0)

  return {
    completion_percent: avgCompletion,
    study_minutes: studyMinutes,
    average_quiz_score: averageQuizScore,
    streak_days: streakDays,
    quiz_attempts: attemptList.length,
    enrolled_count: enrolled.length,
    weak_topics: [],
    study_series: studySeries,
    continue_learning: enrolled.slice(0, 3).map((c) => ({
      course_id: c.id,
      course_title: c.title,
      lesson_id: c.id,
      lesson_title: `${Number(c.lesson_count || 0)} lessons`,
      module_title: `${Number(c.completion_percent || 0)}% complete`,
    })),
    recent_scores: recentScores,
  }
}

export async function buildTeacherAnalytics(user) {
  if (!user) return { courses: [] }
  const db = getAdminDbClient()
  if (!db) return { courses: [] }

  const [{ data: allCourses }, { data: modules }, { data: lessons }, { data: enrollments }, { data: progress }, { data: profiles }, { data: xpLogs }, { data: attempts }] =
    await Promise.all([
      db.from('courses').select('*').order('created_at', { ascending: false }),
      db.from('course_modules').select('id,course_id'),
      db.from('course_lessons').select('id,module_id'),
      db.from('course_enrollments').select('course_id,user_id'),
      db.from('lesson_progress').select('user_id,lesson_id,completed'),
      db.from('profiles').select('user_id,full_name,email,role,xp,streak_days'),
      db.from('student_xp_logs').select('student_id,action_type,xp_earned'),
      db.from('quiz_attempts').select('user_id,score_percent'),
    ])

  const courseList = Array.isArray(allCourses) ? allCourses : []
  const myProfileEmail = String(user.email || '').trim().toLowerCase()
  const myCourses =
    user.role === 'admin'
      ? courseList
      : courseList.filter((c) => {
          const cid = String(c.teacher_id || '')
          const cname = String(c.teacher_name || '').trim().toLowerCase()
          const cemail = String(c.teacher_email || '').trim().toLowerCase()
          return (
            cid === String(user.user_id) ||
            (myProfileEmail && cemail === myProfileEmail) ||
            (user.full_name && cname === String(user.full_name).trim().toLowerCase())
          )
        })

  const profileMap = new Map((Array.isArray(profiles) ? profiles : []).map((p) => [String(p.user_id), p]))
  const moduleToCourse = new Map((Array.isArray(modules) ? modules : []).map((m) => [String(m.id), String(m.course_id)]))
  const courseLessonIds = new Map()
  for (const l of Array.isArray(lessons) ? lessons : []) {
    const cid = moduleToCourse.get(String(l.module_id))
    if (!cid) continue
    if (!courseLessonIds.has(cid)) courseLessonIds.set(cid, new Set())
    courseLessonIds.get(cid).add(String(l.id))
  }

  const userCompleted = new Map()
  for (const p of Array.isArray(progress) ? progress : []) {
    if (!p.completed) continue
    const uid = String(p.user_id)
    if (!userCompleted.has(uid)) userCompleted.set(uid, new Set())
    userCompleted.get(uid).add(String(p.lesson_id))
  }

  const userStudyMins = new Map()
  for (const log of Array.isArray(xpLogs) ? xpLogs : []) {
    const uid = String(log.student_id)
    const add = log.action_type === 'study_heartbeat' ? Number(log.xp_earned || 1) : 5
    userStudyMins.set(uid, (userStudyMins.get(uid) || 0) + add)
  }

  const userQuizAvg = new Map()
  const quizBuckets = new Map()
  for (const a of Array.isArray(attempts) ? attempts : []) {
    const uid = String(a.user_id)
    const sc = Number(a.score_percent)
    if (!Number.isFinite(sc)) continue
    if (!quizBuckets.has(uid)) quizBuckets.set(uid, [])
    quizBuckets.get(uid).push(sc)
  }
  for (const [uid, arr] of quizBuckets.entries()) {
    userQuizAvg.set(uid, Math.round(arr.reduce((s, n) => s + n, 0) / arr.length))
  }

  const enrList = Array.isArray(enrollments) ? enrollments : []

  const reports = myCourses.map((c) => {
    const cid = String(c.id)
    const lessonIds = courseLessonIds.get(cid) || new Set()
    const totalLessons = lessonIds.size
    const enrolledUids = [...new Set(enrList.filter((e) => String(e.course_id) === cid).map((e) => String(e.user_id)))]

    const students = enrolledUids.map((uid) => {
      const prof = profileMap.get(uid)
      const doneSet = userCompleted.get(uid) || new Set()
      let doneInCourse = 0
      for (const lid of lessonIds) if (doneSet.has(lid)) doneInCourse += 1
      const completion_percent = totalLessons > 0 ? Math.round((doneInCourse / totalLessons) * 100) : 0
      return {
        user_id: uid,
        full_name: prof?.full_name || 'Student',
        email: prof?.email || '',
        completion_percent,
        study_minutes: Number(userStudyMins.get(uid) || 0),
        quiz_average: userQuizAvg.has(uid) ? userQuizAvg.get(uid) : null,
        online: isUserOnline(uid),
      }
    })

    const avgCompletion =
      students.length > 0
        ? Math.round(students.reduce((s, st) => s + st.completion_percent, 0) / students.length)
        : 0

    return {
      course_id: cid,
      title: c.title,
      student_count: students.length,
      average_completion: avgCompletion,
      module_count: (Array.isArray(modules) ? modules : []).filter((m) => String(m.course_id) === cid).length,
      lesson_count: totalLessons,
      students,
      weak_topics: [],
    }
  })

  return { courses: reports }
}
