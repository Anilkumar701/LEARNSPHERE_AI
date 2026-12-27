import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  ChevronRight,
  ClipboardCheck,
  Compass,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import type { Role } from '../types'
import { WelcomeBanner } from './ui'

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  roles: Role[]
  end?: boolean
  inBottomNav?: boolean
  bottomLabel?: string
}

const NAV: NavItem[] = [
  // Student
  { to: '/student', label: 'Dashboard', icon: <LayoutDashboard className="h-[18px] w-[18px]" />, roles: ['student'], end: true, inBottomNav: true },
  { to: '/student/courses', label: 'My Courses', icon: <BookOpen className="h-[18px] w-[18px]" />, roles: ['student'], inBottomNav: true },
  { to: '/student/discover', label: 'Free Courses', icon: <Compass className="h-[18px] w-[18px]" />, roles: ['student'], inBottomNav: true, bottomLabel: 'Discover' },
  { to: '/student/library', label: 'Digital Library', icon: <FileText className="h-[18px] w-[18px]" />, roles: ['student'], inBottomNav: true, bottomLabel: 'Library' },
  { to: '/student/tutor', label: 'AI Tutor', icon: <Bot className="h-[18px] w-[18px]" />, roles: ['student'], inBottomNav: true, bottomLabel: 'Tutor' },
  { to: '/student/quizzes', label: 'Quizzes', icon: <ClipboardCheck className="h-[18px] w-[18px]" />, roles: ['student'] },
  { to: '/student/leaderboard', label: 'Leaderboard', icon: <Trophy className="h-[18px] w-[18px]" />, roles: ['student'] },
  // Teacher
  { to: '/teacher', label: 'Overview', icon: <LayoutDashboard className="h-[18px] w-[18px]" />, roles: ['teacher'], end: true, inBottomNav: true },
  { to: '/teacher/courses', label: 'Curriculum Builder', icon: <BookOpen className="h-[18px] w-[18px]" />, roles: ['teacher'], inBottomNav: true, bottomLabel: 'Curriculum' },
  { to: '/teacher/materials', label: 'Course Materials', icon: <FileText className="h-[18px] w-[18px]" />, roles: ['teacher'], inBottomNav: true, bottomLabel: 'Materials' },
  { to: '/teacher/library', label: 'Digital Library', icon: <BookOpen className="h-[18px] w-[18px]" />, roles: ['teacher'] },
  { to: '/teacher/discover', label: 'Free Courses', icon: <Compass className="h-[18px] w-[18px]" />, roles: ['teacher'] },
  { to: '/teacher/quizzes', label: 'Quiz Studio', icon: <ClipboardCheck className="h-[18px] w-[18px]" />, roles: ['teacher'] },
  { to: '/teacher/analytics', label: 'Class Progress', icon: <BarChart3 className="h-[18px] w-[18px]" />, roles: ['teacher'], inBottomNav: true, bottomLabel: 'Analytics' },
  { to: '/teacher/leaderboard', label: 'Leaderboard', icon: <Trophy className="h-[18px] w-[18px]" />, roles: ['teacher'] },
  // Admin
  { to: '/admin', label: 'System Health', icon: <ShieldCheck className="h-[18px] w-[18px]" />, roles: ['admin'], end: true, inBottomNav: true, bottomLabel: 'Health' },
  { to: '/admin/users', label: 'Users & Roles', icon: <Users className="h-[18px] w-[18px]" />, roles: ['admin'], inBottomNav: true },
  { to: '/admin/approvals', label: 'Role Approvals', icon: <UserCheck className="h-[18px] w-[18px]" />, roles: ['admin'] },
  { to: '/admin/library', label: 'Digital Library', icon: <BookOpen className="h-[18px] w-[18px]" />, roles: ['admin'] },
  { to: '/admin/leaderboard', label: 'Leaderboard', icon: <Trophy className="h-[18px] w-[18px]" />, roles: ['admin'] },
]

const ROLE_LABEL: Record<Role, string> = { student: 'Student', teacher: 'Teacher', admin: 'Administrator' }

const ROLE_BLURB: Record<Role, string> = {
  student: 'Study smarter with grounded answers from your own materials.',
  teacher: 'Build curriculum, generate quizzes, and monitor your class.',
  admin: 'Manage accounts and monitor local AI health.',
}

const SEARCH_TARGET: Record<Role, string> = {
  student: '/student/discover',
  teacher: '/teacher/courses',
  admin: '/admin/users',
}

const HOME_PATH: Record<Role, string> = { student: '/student', teacher: '/teacher', admin: '/admin' }

const NOTIFICATIONS: Record<Role, { title: string; body: string }[]> = {
  student: [
    { title: 'New free course added', body: 'A fresh Coursera learning roadmap is in Free Courses.' },
    { title: 'Quiz ready', body: 'Your teacher published a new quiz for this week.' },
    { title: 'Keep your streak', body: 'Study today to keep your streak alive.' },
  ],
  teacher: [
    { title: 'Learners at risk', body: 'Some learners dropped below 50% completion.' },
    { title: 'New uploads', body: 'Course materials were indexed and are ready.' },
    { title: 'Quiz results', body: 'New quiz attempts are available in Class Progress.' },
  ],
  admin: [
    { title: 'AI engine status', body: 'Check the local model health on the dashboard.' },
    { title: 'New signups', body: 'Student and teacher accounts were created.' },
    { title: 'System healthy', body: 'No incidents reported in the last 24 hours.' },
  ],
}

export function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const [query, setQuery] = useState('')

  // Close transient overlays whenever the route changes.
  useEffect(() => {
    setDrawerOpen(false)
    setMenuOpen(false)
    setBellOpen(false)
  }, [location.pathname])

  if (!user) return null

  const items = NAV.filter((item) => item.roles.includes(user.role))
  const bottomItems = items.filter((item) => item.inBottomNav).slice(0, 4)
  const onHome = location.pathname === HOME_PATH[user.role]
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const initials = user.full_name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  // Breadcrumb label = the most specific nav item that matches the current path.
  const current =
    [...items].sort((a, b) => b.to.length - a.to.length).find((item) => location.pathname.startsWith(item.to))?.label ??
    ROLE_LABEL[user.role]

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault()
    navigate(SEARCH_TARGET[user.role])
    setQuery('')
  }

  return (
    <div className="min-h-screen">
      {/* Sidebar */}
      <aside
        className={`ls-sidebar fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col transition-transform duration-200 lg:translate-x-0 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-5 pb-5 pt-6">
          <span className="ls-brand-badge is-teal">
            <GraduationCap className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[15px] font-bold tracking-tight text-white">LearnSphere</p>
            <p className="truncate text-[11px] text-white/55">AI learning portal</p>
          </div>
          <button type="button" className="ls-iconbtn !text-white/70 hover:!bg-white/10 lg:hidden" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          <p className="ls-nav-label">Menu</p>
          <div className="space-y-1">
            {items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `ls-nav-link ${isActive ? 'is-active' : ''}`}>
                <span className="ls-nav-icon">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>

        <div className="border-t border-white/10 p-3">
          <div className="ls-user-card">
            <span className="ls-avatar">{initials}</span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-sm font-semibold text-white">{user.full_name}</p>
              <p className="truncate text-[11px] text-white/55">{ROLE_LABEL[user.role]}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="ls-iconbtn !h-9 !w-9 !text-white/70 hover:!bg-white/10"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
      )}

      <div className="lg:pl-[264px]">
        {/* Top bar */}
        <header className="ls-topbar sticky top-0 z-30">
          <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-3 sm:px-5 lg:px-8">
            <button type="button" className="ls-iconbtn lg:hidden" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden min-w-0 items-center gap-2 sm:flex">
              <span className="text-sm font-medium text-slate-400">LearnSphere</span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
              <span className="truncate text-sm font-semibold text-[var(--ls-ink)]">{current}</span>
            </div>

            <form onSubmit={submitSearch} className="ml-auto hidden max-w-sm flex-1 md:block">
              <label className="ls-search w-full">
                <Search className="h-4 w-4" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search…"
                  aria-label="Search"
                />
              </label>
            </form>

            <div className="ml-auto flex items-center gap-1 md:ml-3">
              <div className="relative">
                <button
                  type="button"
                  className="ls-iconbtn"
                  onClick={() => {
                    setBellOpen((value) => !value)
                    setMenuOpen(false)
                  }}
                  aria-label="Notifications"
                >
                  <Bell className="h-5 w-5" />
                  <span className="ls-dot" />
                </button>
                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-72 overflow-hidden rounded-2xl border border-[var(--ls-line)] bg-white shadow-xl">
                    <p className="border-b border-[var(--ls-line)] px-4 py-3 text-sm font-bold text-[var(--ls-ink)]">Notifications</p>
                    <ul className="max-h-80 overflow-y-auto">
                      {NOTIFICATIONS[user.role].map((note) => (
                        <li key={note.title} className="border-b border-[var(--ls-line)] px-4 py-3 last:border-0 hover:bg-slate-50">
                          <p className="text-sm font-semibold text-[var(--ls-ink)]">{note.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{note.body}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen((value) => !value)
                    setBellOpen(false)
                  }}
                  className="ml-1 flex items-center gap-2 rounded-xl p-1 pr-2 transition hover:bg-slate-100"
                  aria-label="Account"
                >
                  <span className="ls-avatar">{initials}</span>
                  <span className="hidden text-left leading-tight lg:block">
                    <span className="block text-sm font-semibold text-[var(--ls-ink)]">{user.full_name.split(/\s+/)[0]}</span>
                    <span className="block text-[11px] text-slate-500">{ROLE_LABEL[user.role]}</span>
                  </span>
                </button>
                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-[var(--ls-line)] bg-white shadow-xl">
                    <div className="border-b border-[var(--ls-line)] px-4 py-3">
                      <p className="truncate text-sm font-semibold text-[var(--ls-ink)]">{user.full_name}</p>
                      <p className="truncate text-xs text-slate-500">{user.email}</p>
                      <span className="mt-2 inline-block badge-blue">{ROLE_LABEL[user.role]} portal</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2 px-4 py-3 text-sm font-medium text-[var(--ls-red)] hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1500px] px-3 pb-24 pt-6 sm:px-5 lg:px-8 lg:pb-12">
          {onHome && (
            <WelcomeBanner name={user.full_name} subtitle={`${ROLE_LABEL[user.role]} · ${today} — ${ROLE_BLURB[user.role]}`} />
          )}
          <Outlet />
        </main>

        {/* Mobile bottom navigation */}
        <nav className="ls-bottomnav lg:hidden">
          {bottomItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `ls-bottomnav-item ${isActive ? 'is-active' : ''}`}>
              <span className="ls-bottomnav-icon">{item.icon}</span>
              {item.bottomLabel ?? item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
