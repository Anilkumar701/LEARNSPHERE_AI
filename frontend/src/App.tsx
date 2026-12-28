import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { RequireAuth, RequireRole, RoleHome } from './components/RequireAuth'
import HelpDeskPage from './pages/HelpDesk'
import Login from './pages/Login'
import AdminApprovals from './pages/admin/Approvals'
import AdminHealth from './pages/admin/Health'
import AdminUsers from './pages/admin/Users'
import StudentCourseView from './pages/student/CourseView'
import StudentCourses from './pages/student/Courses'
import StudentDashboard from './pages/student/Dashboard'
import StudentDiscover from './pages/student/Discover'
import StudentLeaderboard from './pages/student/Leaderboard'
import StudentLibrary from './pages/student/Library'
import StudentQuizzes from './pages/student/Quizzes'
import StudentTutor from './pages/student/Tutor'
import TeacherAnalytics from './pages/teacher/Analytics'
import TeacherCourses from './pages/teacher/Courses'
import TeacherMaterials from './pages/teacher/Materials'
import TeacherOverview from './pages/teacher/Overview'
import TeacherQuizzes from './pages/teacher/Quizzes'

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Login initialTab="signup" />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<RoleHome />} />

          <Route
            path="/student"
            element={
              <RequireRole role="student">
                <StudentDashboard />
              </RequireRole>
            }
          />
          <Route
            path="/student/courses"
            element={
              <RequireRole role="student">
                <StudentCourses />
              </RequireRole>
            }
          />
          <Route
            path="/student/courses/:courseId"
            element={
              <RequireRole role="student">
                <StudentCourseView />
              </RequireRole>
            }
          />
          <Route
            path="/student/library"
            element={
              <RequireRole role="student">
                <StudentLibrary />
              </RequireRole>
            }
          />
          <Route
            path="/student/helpdesk"
            element={
              <RequireRole role="student">
                <HelpDeskPage />
              </RequireRole>
            }
          />
          <Route
            path="/student/leaderboard"
            element={
              <RequireRole role="student">
                <StudentLeaderboard />
              </RequireRole>
            }
          />
          <Route
            path="/student/discover"
            element={
              <RequireRole role="student">
                <StudentDiscover />
              </RequireRole>
            }
          />
          <Route
            path="/student/tutor"
            element={
              <RequireRole role="student">
                <StudentTutor />
              </RequireRole>
            }
          />
          <Route
            path="/student/quizzes"
            element={
              <RequireRole role="student">
                <StudentQuizzes />
              </RequireRole>
            }
          />
          <Route
            path="/student/quizzes/:quizId"
            element={
              <RequireRole role="student">
                <StudentQuizzes />
              </RequireRole>
            }
          />

          <Route
            path="/teacher"
            element={
              <RequireRole role="teacher">
                <TeacherOverview />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/courses"
            element={
              <RequireRole role="teacher">
                <TeacherCourses />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/courses/:courseId"
            element={
              <RequireRole role="teacher">
                <TeacherCourses />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/quizzes"
            element={
              <RequireRole role="teacher">
                <TeacherQuizzes />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/quizzes/:quizId"
            element={
              <RequireRole role="teacher">
                <TeacherQuizzes />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/discover"
            element={
              <RequireRole roles={['teacher', 'admin']}>
                <StudentDiscover />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/materials"
            element={
              <RequireRole role="teacher">
                <TeacherMaterials />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/library"
            element={
              <RequireRole roles={['teacher', 'admin']}>
                <StudentLibrary />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/leaderboard"
            element={
              <RequireRole roles={['teacher', 'admin']}>
                <StudentLeaderboard />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/analytics"
            element={
              <RequireRole role="teacher">
                <TeacherAnalytics />
              </RequireRole>
            }
          />
          <Route
            path="/teacher/helpdesk"
            element={
              <RequireRole roles={['teacher', 'admin']}>
                <HelpDeskPage />
              </RequireRole>
            }
          />

          <Route
            path="/admin"
            element={
              <RequireRole role="admin">
                <AdminHealth />
              </RequireRole>
            }
          />
          <Route
            path="/admin/users"
            element={
              <RequireRole role="admin">
                <AdminUsers />
              </RequireRole>
            }
          />
          <Route
            path="/admin/approvals"
            element={
              <RequireRole role="admin">
                <AdminApprovals />
              </RequireRole>
            }
          />
          <Route
            path="/admin/library"
            element={
              <RequireRole role="admin">
                <StudentLibrary />
              </RequireRole>
            }
          />
          <Route
            path="/admin/leaderboard"
            element={
              <RequireRole role="admin">
                <StudentLeaderboard />
              </RequireRole>
            }
          />
          <Route
            path="/admin/helpdesk"
            element={
              <RequireRole role="admin">
                <HelpDeskPage />
              </RequireRole>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
