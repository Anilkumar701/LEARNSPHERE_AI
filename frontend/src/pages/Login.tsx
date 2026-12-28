import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  BookMarked,
  Building2,
  Check,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { authApi } from '../api/services'
import { HOME_BY_ROLE } from '../components/RequireAuth'
import { SecurityCaptcha, type CaptchaResult } from '../components/SecurityCaptcha'
import { SignInConfirmationRequiredError, useAuth } from '../context/AuthContext'
import { errorMessage } from '../lib/hooks'
import { ACADEMIC_BRANCHES, type Branch, type Role, type User } from '../types'

type AuthTab = 'signin' | 'signup' | 'forgot'
type View = AuthTab | 'verify' | 'reset'

const ROLE_OPTIONS: { value: Role; label: string; hint: string }[] = [
  { value: 'student', label: 'Student', hint: 'Active immediately after email OTP verification' },
  { value: 'teacher', label: 'Teacher', hint: 'Requires Employee/Faculty ID and Admin approval' },
  { value: 'admin', label: 'Admin', hint: 'Requires Employee/Faculty ID and Admin approval' },
]

const TABS: { id: AuthTab; label: string }[] = [
  { id: 'signin', label: 'Sign In' },
  { id: 'signup', label: 'Sign Up' },
  { id: 'forgot', label: 'Forgot' },
]

const HEADINGS: Record<View, { title: string; subtitle: string; submit: string }> = {
  signin: {
    title: 'Welcome back',
    subtitle: 'Sign in with your institutional email to access your workspace.',
    submit: 'Sign in',
  },
  signup: {
    title: 'Create your account',
    subtitle: 'Select your academic branch and role to get started.',
    submit: 'Create account',
  },
  forgot: {
    title: 'Forgot password?',
    subtitle: 'Verify your identity and we will email a 6-digit password reset code.',
    submit: 'Send reset code',
  },
  verify: {
    title: 'Verify your email',
    subtitle: '',
    submit: 'Verify & continue',
  },
  reset: {
    title: 'Set a new password',
    subtitle: '',
    submit: 'Update password',
  },
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function passwordChecks(value: string) {
  const checks = {
    length: value.length >= 8,
    upper: /[A-Z]/.test(value),
    lower: /[a-z]/.test(value),
    number: /\d/.test(value),
  }
  const passed = Object.values(checks).filter(Boolean).length
  return { ...checks, passed }
}

function Requirement({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-1.5 ${ok ? 'text-emerald-600' : 'text-slate-400'}`}>
      <Check className={`h-3.5 w-3.5 ${ok ? '' : 'opacity-40'}`} />
      {children}
    </li>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p className="mt-1.5 flex items-center gap-1 text-xs text-red-600">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  )
}

export default function Login({ initialTab = 'signin' }: { initialTab?: AuthTab }) {
  const {
    user,
    loading,
    config,
    login,
    signup,
    confirmSignup,
    resendCode,
    forgotPassword,
    confirmForgotPassword,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [view, setView] = useState<View>(initialTab)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [branch, setBranch] = useState<Branch>('CSE')
  const [role, setRole] = useState<Role>('student')
  const [institutionId, setInstitutionId] = useState('')
  const [code, setCode] = useState('')

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const turnstileRequired = Boolean(config?.captcha.required)
  const [captcha, setCaptcha] = useState<CaptchaResult>({ kind: 'challenge', token: '', solved: false })
  const [captchaReset, setCaptchaReset] = useState(0)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (!loading && user) navigate(HOME_BY_ROLE[user.role], { replace: true })
  }, [loading, user, navigate])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const resetCaptcha = useCallback(() => {
    setCaptcha({ kind: turnstileRequired ? 'turnstile' : 'challenge', token: '', solved: false })
    setCaptchaReset((value) => value + 1)
  }, [turnstileRequired])

  const goTo = useCallback(
    (next: View, message?: string) => {
      setView(next)
      setError(null)
      setFieldErrors({})
      setCode('')
      setNotice(message ?? null)
      if (next === 'signin' || next === 'signup' || next === 'forgot') {
        resetCaptcha()
      }
      if (next === 'verify') {
        setCooldown(60)
      }
    },
    [resetCaptcha],
  )

  const destination = (next: User) => {
    const from = (location.state as { from?: string } | null)?.from
    const home = HOME_BY_ROLE[next.role]
    if (from && from !== '/' && from.startsWith(`/${next.role}`)) return from
    return home
  }

  /**
   * Ensures the user solved the active CAPTCHA challenge.
   * For Cloudflare Turnstile, exchanges the token for a signed HMAC ticket.
   */
  const acquireCaptchaTicket = async (): Promise<string | null> => {
    if (!captcha.solved || !captcha.token) {
      setError('Please complete the security verification challenge first.')
      return null
    }
    if (captcha.kind === 'turnstile') {
      const { ticket } = await authApi.verifyCaptcha(captcha.token)
      return ticket
    }
    return ''
  }

  const validateSignup = (): boolean => {
    const errors: Record<string, string> = {}
    if (fullName.trim().length < 2) errors.full_name = 'Enter your full name.'
    if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address.'
    if (passwordChecks(password).passed < 4) errors.password = 'Password does not meet all requirements.'
    if (confirmPassword !== password) errors.confirm_password = 'Passwords do not match.'
    if (role !== 'student' && !institutionId.trim()) {
      errors.institution_id = 'Employee / Faculty ID is required for Teacher and Admin accounts.'
    }
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError(null)
    setNotice(null)

    if (view === 'signup') {
      if (!validateSignup()) return
    } else if (view === 'signin' || view === 'forgot') {
      if (!EMAIL_PATTERN.test(email.trim())) {
        setFieldErrors({ email: 'Enter a valid email address.' })
        return
      }
      if (view === 'signin' && !password) {
        setFieldErrors({ password: 'Enter your password.' })
        return
      }
      setFieldErrors({})
    } else if (view === 'verify') {
      if (code.trim().length !== 6) {
        setFieldErrors({ code: 'Enter the 6-digit code sent to your email.' })
        return
      }
      setFieldErrors({})
    } else if (view === 'reset') {
      const errors: Record<string, string> = {}
      if (code.trim().length !== 6) errors.code = 'Enter the 6-digit reset code.'
      if (passwordChecks(password).passed < 4) errors.password = 'Password does not meet all requirements.'
      if (confirmPassword !== password) errors.confirm_password = 'Passwords do not match.'
      setFieldErrors(errors)
      if (Object.keys(errors).length) return
    }

    setBusy(true)
    try {
      if (view === 'signin') {
        const ticket = await acquireCaptchaTicket()
        if (ticket === null) return
        const next = await login(email.trim(), password, ticket)
        navigate(destination(next), { replace: true })
      } else if (view === 'signup') {
        const ticket = await acquireCaptchaTicket()
        if (ticket === null) return
        const result = await signup({
          email: email.trim(),
          full_name: fullName.trim(),
          password,
          branch,
          role,
          institution_id: role === 'student' ? null : institutionId.trim(),
          captcha_ticket: ticket,
        })
        goTo('verify', `We emailed a 6-digit verification code to ${result.email}.`)
      } else if (view === 'verify') {
        const result = await confirmSignup(email.trim(), code.trim())
        if (result.access_token && result.user) {
          navigate(destination(result.user), { replace: true })
        } else {
          goTo('signin', result.message)
        }
      } else if (view === 'forgot') {
        const ticket = await acquireCaptchaTicket()
        if (ticket === null) return
        const result = await forgotPassword(email.trim(), ticket)
        goTo('reset', result.message)
      } else if (view === 'reset') {
        const result = await confirmForgotPassword(email.trim(), code.trim(), password)
        setPassword('')
        setConfirmPassword('')
        goTo('signin', result.message)
      }
    } catch (err) {
      if (err instanceof SignInConfirmationRequiredError) {
        setEmail(err.email)
        goTo('verify', err.message)
      } else {
        setError(errorMessage(err))
        if (view === 'signin' || view === 'signup' || view === 'forgot') resetCaptcha()
      }
    } finally {
      setBusy(false)
    }
  }

  const handleResend = async () => {
    if (cooldown > 0 || busy) return
    setBusy(true)
    setError(null)
    try {
      await resendCode(email.trim())
      setNotice('A new 6-digit verification code has been sent.')
      setCooldown(60)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const checks = passwordChecks(password)
  const meterColors = ['bg-red-400', 'bg-amber-400', 'bg-yellow-400', 'bg-emerald-500']
  const heading = HEADINGS[view]
  const isTabView = view === 'signin' || view === 'signup' || view === 'forgot'
  const showStrength = view === 'signup' || view === 'reset'
  const activeRoleMeta = ROLE_OPTIONS.find((item) => item.value === role)

  if (loading) {
    return (
      <div className="ls-auth-shell flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    )
  }

  const subtitle =
    view === 'verify'
      ? `Enter the 6-digit code sent to ${email.trim() || 'your email'}.`
      : view === 'reset'
        ? `Enter the code sent to ${email.trim() || 'your email'} and choose a new password.`
        : heading.subtitle

  return (
    <div className="ls-auth-shell flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[460px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ls-primary)] text-white shadow-lg">
            <GraduationCap className="h-6 w-6" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ls-primary)]">LearnSphere AI</h1>
          <p className="mt-1 text-sm text-slate-500">Institutional AI learning &amp; curriculum platform</p>
        </div>

        <div className="card overflow-hidden">
          <div className="px-6 py-6 sm:px-8 sm:py-7">
            {isTabView ? (
              <div className="mb-6 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Authentication options">
                {TABS.map((tab) => {
                  const active = view === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => goTo(tab.id)}
                      className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition-all duration-200 sm:text-sm ${
                        active
                          ? 'bg-white text-[var(--ls-primary)] shadow-sm'
                          : 'text-slate-500 hover:text-[var(--ls-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => goTo('signin')}
                className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 transition hover:text-[var(--ls-primary)]"
              >
                <ArrowLeft className="h-4 w-4" /> Back to Sign In
              </button>
            )}

            <div className="ls-auth-view" key={view}>
              <div className="mb-5">
                <h2 className="text-xl font-bold tracking-tight text-[var(--ls-ink)]">{heading.title}</h2>
                {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {view === 'signup' && (
                  <div>
                    <label className="label" htmlFor="full_name">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="full_name"
                        className={`input pl-9 ${fieldErrors.full_name ? 'border-red-300' : ''}`}
                        placeholder="Enter your full name"
                        autoComplete="name"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                      />
                    </div>
                    <FieldError message={fieldErrors.full_name} />
                  </div>
                )}

                {isTabView && (
                  <div>
                    <label className="label" htmlFor="email">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="email"
                        type="email"
                        className={`input pl-9 ${fieldErrors.email ? 'border-red-300' : ''}`}
                        placeholder="name@institution.edu"
                        autoComplete="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </div>
                    <FieldError message={fieldErrors.email} />
                  </div>
                )}

                {view === 'signup' && (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="label" htmlFor="branch">
                          Academic Branch
                        </label>
                        <div className="relative">
                          <BookMarked className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <select
                            id="branch"
                            className="input pl-9"
                            value={branch}
                            onChange={(event) => setBranch(event.target.value as Branch)}
                          >
                            {ACADEMIC_BRANCHES.map((item) => (
                              <option key={item} value={item}>
                                {item}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="label" htmlFor="role">
                          Role
                        </label>
                        <div className="relative">
                          <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <select
                            id="role"
                            className="input pl-9"
                            value={role}
                            onChange={(event) => {
                              setRole(event.target.value as Role)
                              setFieldErrors((prev) => ({ ...prev, institution_id: '' }))
                            }}
                          >
                            {ROLE_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {activeRoleMeta && (
                      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        {activeRoleMeta.hint}
                      </p>
                    )}

                    {role !== 'student' && (
                      <div>
                        <label className="label" htmlFor="institution_id">
                          Employee / Faculty ID <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            id="institution_id"
                            required
                            className={`input pl-9 ${fieldErrors.institution_id ? 'border-red-300' : ''}`}
                            placeholder="Enter your Employee or Faculty ID"
                            value={institutionId}
                            onChange={(event) => setInstitutionId(event.target.value)}
                          />
                        </div>
                        <FieldError message={fieldErrors.institution_id} />
                      </div>
                    )}
                  </>
                )}

                {(view === 'signin' || view === 'signup' || view === 'reset') && (
                  <div>
                    <label className="label" htmlFor="password">
                      {view === 'reset' ? 'New Password' : 'Password'}
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        className={`input pl-9 pr-10 ${fieldErrors.password ? 'border-red-300' : ''}`}
                        placeholder={showStrength ? 'Create a strong password' : 'Enter your password'}
                        autoComplete={view === 'signin' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <FieldError message={fieldErrors.password} />

                    {showStrength && (
                      <div className="mt-2.5 space-y-2">
                        <div className="flex gap-1.5">
                          {[0, 1, 2, 3].map((index) => (
                            <span
                              key={index}
                              className={`h-1.5 flex-1 rounded-full transition-colors ${
                                index < checks.passed ? meterColors[checks.passed - 1] : 'bg-slate-200'
                              }`}
                            />
                          ))}
                        </div>
                        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                          <Requirement ok={checks.length}>8+ characters</Requirement>
                          <Requirement ok={checks.upper}>Uppercase letter</Requirement>
                          <Requirement ok={checks.lower}>Lowercase letter</Requirement>
                          <Requirement ok={checks.number}>A number</Requirement>
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {(view === 'signup' || view === 'reset') && (
                  <div>
                    <label className="label" htmlFor="confirm_password">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="confirm_password"
                        type={showConfirm ? 'text' : 'password'}
                        className={`input pl-9 pr-10 ${fieldErrors.confirm_password ? 'border-red-300' : ''}`}
                        placeholder="Re-enter your password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((value) => !value)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                        aria-label={showConfirm ? 'Hide password' : 'Show password'}
                      >
                        {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <FieldError message={fieldErrors.confirm_password} />
                  </div>
                )}

                {(view === 'verify' || view === 'reset') && (
                  <div>
                    <label className="label" htmlFor="code">
                      {view === 'reset' ? '6-Digit Reset Code' : '6-Digit Verification Code'}
                    </label>
                    <input
                      id="code"
                      className={`input ls-otp-input ${fieldErrors.code ? 'border-red-300' : ''}`}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="000000"
                      value={code}
                      onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                    <FieldError message={fieldErrors.code} />

                    {view === 'verify' && (
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500">Check your inbox or spam folder.</span>
                        <button
                          type="button"
                          onClick={handleResend}
                          disabled={cooldown > 0 || busy}
                          className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--ls-primary)] transition hover:text-[var(--ls-accent-600)] disabled:cursor-not-allowed disabled:text-slate-400"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                          {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {isTabView && (
                  <SecurityCaptcha
                    siteKey={config?.captcha.site_key}
                    turnstileRequired={turnstileRequired}
                    resetSignal={captchaReset}
                    onChange={setCaptcha}
                  />
                )}

                {notice && (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                    {notice}
                  </p>
                )}

                {error && (
                  <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="btn-primary w-full"
                  disabled={busy || (isTabView && !captcha.solved)}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {heading.submit}
                </button>
              </form>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-slate-400">
          Secured with AWS Amplify Auth, email OTP verification, and role-based access control.
        </p>
      </div>
    </div>
  )
}
