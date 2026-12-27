import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  confirmResetPassword as amplifyConfirmResetPassword,
  confirmSignUp as amplifyConfirmSignUp,
  fetchAuthSession,
  resendSignUpCode as amplifyResendSignUpCode,
  resetPassword as amplifyResetPassword,
  signIn as amplifySignIn,
  signOut as amplifySignOut,
  signUp as amplifySignUp,
} from 'aws-amplify/auth'
import { getToken, setToken } from '../api/client'
import { authApi, type SignupPayload } from '../api/services'
import { ensureAmplifyConfigured } from '../lib/amplify'
import type { AuthConfig, Branch, ConfirmSignupResult, MessageOut, Role, SignupResult, User } from '../types'

const PENDING_PROFILE_KEY = 'learnsphere_pending_signup'

interface PendingSignupMeta {
  branch: Branch
  role: Role
  institution_id?: string | null
}

function savePendingMeta(email: string, meta: PendingSignupMeta) {
  try {
    window.sessionStorage.setItem(`${PENDING_PROFILE_KEY}:${email.toLowerCase()}`, JSON.stringify(meta))
  } catch {
    /* ignore storage errors */
  }
}

function readPendingMeta(email: string): PendingSignupMeta | null {
  try {
    const raw = window.sessionStorage.getItem(`${PENDING_PROFILE_KEY}:${email.toLowerCase()}`)
    return raw ? (JSON.parse(raw) as PendingSignupMeta) : null
  } catch {
    return null
  }
}

function clearPendingMeta(email: string) {
  try {
    window.sessionStorage.removeItem(`${PENDING_PROFILE_KEY}:${email.toLowerCase()}`)
  } catch {
    /* ignore */
  }
}

function formatAuthError(err: unknown): Error {
  if (err && typeof err === 'object') {
    const e = err as { name?: string; message?: string }
    const name = e.name ?? ''
    if (name === 'UsernameExistsException') {
      return new Error('An account with this email already exists. Please sign in instead.')
    }
    if (name === 'CodeMismatchException') {
      return new Error('That 6-digit verification code is incorrect. Please check and try again.')
    }
    if (name === 'ExpiredCodeException') {
      return new Error('That verification code has expired. Request a new code to continue.')
    }
    if (name === 'NotAuthorizedException') {
      return new Error('Incorrect email or password, or your account has been disabled.')
    }
    if (name === 'LimitExceededException') {
      return new Error('Too many attempts. Please wait a minute before trying again.')
    }
    if (name === 'InvalidPasswordException') {
      return new Error('Password does not meet security requirements (8+ chars, upper, lower, number).')
    }
    if (e.message) return new Error(e.message)
  }
  return new Error('Authentication request failed. Please try again.')
}

export class SignInConfirmationRequiredError extends Error {
  email: string
  constructor(email: string) {
    super('Please verify your email address with the 6-digit code sent to your inbox.')
    this.name = 'SignInConfirmationRequiredError'
    this.email = email
  }
}

export interface ExtendedSignupPayload extends SignupPayload {
  branch: Branch
}

interface AuthContextValue {
  user: User | null
  loading: boolean
  config: AuthConfig | null
  usingAmplifyAuth: boolean
  login: (email: string, password: string, captchaTicket: string) => Promise<User>
  signup: (payload: ExtendedSignupPayload) => Promise<SignupResult>
  confirmSignup: (email: string, code: string) => Promise<ConfirmSignupResult>
  resendCode: (email: string) => Promise<SignupResult>
  forgotPassword: (email: string, captchaTicket: string) => Promise<MessageOut>
  confirmForgotPassword: (email: string, code: string, newPassword: string) => Promise<MessageOut>
  logout: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [usingAmplifyAuth, setUsingAmplifyAuth] = useState(false)

  const syncTokenFromAmplifySession = useCallback(async (): Promise<string | null> => {
    try {
      const session = await fetchAuthSession()
      const idToken = session.tokens?.idToken?.toString() ?? null
      if (idToken) setToken(idToken)
      return idToken
    } catch {
      return null
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      if (usingAmplifyAuth) {
        await syncTokenFromAmplifySession()
      }
      const me = await authApi.me()
      const pendingMeta = readPendingMeta(me.email)
      setUser(pendingMeta && !me.branch ? { ...me, branch: pendingMeta.branch } : me)
    } catch {
      setToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [usingAmplifyAuth, syncTokenFromAmplifySession])

  useEffect(() => {
    let active = true
    const boot = async () => {
      try {
        const cfg = await authApi.config()
        if (!active) return
        setConfig(cfg)
        const ready = ensureAmplifyConfigured(cfg)
        setUsingAmplifyAuth(ready)
        if (ready && !getToken()) {
          await syncTokenFromAmplifySession()
        }
      } catch {
        if (!active) return
        const ready = ensureAmplifyConfigured(null)
        setUsingAmplifyAuth(ready)
      }
      await refresh()
    }
    void boot()

    const onUnauthorized = () => setUser(null)
    window.addEventListener('learnsphere:unauthorized', onUnauthorized)
    return () => {
      active = false
      window.removeEventListener('learnsphere:unauthorized', onUnauthorized)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const login = useCallback(
    async (email: string, password: string, captchaTicket: string): Promise<User> => {
      const normalized = email.trim().toLowerCase()
      const useAmplify = usingAmplifyAuth || ensureAmplifyConfigured(config)

      if (useAmplify) {
        try {
          // Clear any stale Cognito session before initiating a fresh sign-in.
          await amplifySignOut().catch(() => undefined)
          const outcome = await amplifySignIn({
            username: normalized,
            password,
            options: {
              authFlowType: 'USER_PASSWORD_AUTH',
              ...(captchaTicket ? { clientMetadata: { captcha_ticket: captchaTicket } } : {}),
            },
          })

          if (outcome.nextStep.signInStep === 'CONFIRM_SIGN_UP') {
            throw new SignInConfirmationRequiredError(normalized)
          }
          if (!outcome.isSignedIn) {
            throw new Error(`Additional verification step required: ${outcome.nextStep.signInStep}`)
          }

          const idToken = await syncTokenFromAmplifySession()
          if (!idToken) {
            throw new Error('Sign-in succeeded, but no session token was returned.')
          }

          const me = await authApi.me()
          const pendingMeta = readPendingMeta(normalized)
          const enriched = pendingMeta && !me.branch ? { ...me, branch: pendingMeta.branch } : me
          setUser(enriched)
          return enriched
        } catch (err) {
          if (err instanceof SignInConfirmationRequiredError) throw err
          throw formatAuthError(err)
        }
      }

      const result = await authApi.login({ email: normalized, password, captcha_ticket: captchaTicket })
      setToken(result.access_token)
      setUser(result.user)
      return result.user
    },
    [usingAmplifyAuth, config, syncTokenFromAmplifySession],
  )

  const signup = useCallback(
    async (payload: ExtendedSignupPayload): Promise<SignupResult> => {
      const normalized = payload.email.trim().toLowerCase()
      const useAmplify = usingAmplifyAuth || ensureAmplifyConfigured(config)
      savePendingMeta(normalized, {
        branch: payload.branch,
        role: payload.role,
        institution_id: payload.institution_id,
      })

      if (useAmplify) {
        try {
          const userAttributes: Record<string, string> = {
            email: normalized,
            name: payload.full_name.trim(),
            'custom:requested_role': payload.role,
          }
          if (payload.role !== 'student' && payload.institution_id?.trim()) {
            userAttributes['custom:institution_id'] = payload.institution_id.trim()
          }

          const clientMetadata: Record<string, string> = {
            requested_role: payload.role,
            branch: payload.branch,
          }
          if (payload.institution_id?.trim()) {
            clientMetadata.institution_id = payload.institution_id.trim()
          }
          if (payload.captcha_ticket) {
            clientMetadata.captcha_ticket = payload.captcha_ticket
          }

          await amplifySignUp({
            username: normalized,
            password: payload.password,
            options: {
              userAttributes,
              clientMetadata,
            },
          })

          return {
            needs_confirmation: true,
            email: normalized,
            status: payload.role === 'student' ? 'unconfirmed' : 'pending_approval',
            message: `We emailed a 6-digit verification code to ${normalized}.`,
          }
        } catch (err) {
          throw formatAuthError(err)
        }
      }

      return authApi.signup({
        email: normalized,
        full_name: payload.full_name.trim(),
        password: payload.password,
        role: payload.role,
        institution_id: payload.role === 'student' ? null : payload.institution_id?.trim() ?? null,
        captcha_ticket: payload.captcha_ticket,
      })
    },
    [usingAmplifyAuth, config],
  )

  const confirmSignup = useCallback(
    async (email: string, code: string): Promise<ConfirmSignupResult> => {
      const normalized = email.trim().toLowerCase()
      const useAmplify = usingAmplifyAuth || ensureAmplifyConfigured(config)
      const pendingMeta = readPendingMeta(normalized)

      if (useAmplify) {
        try {
          await amplifyConfirmSignUp({
            username: normalized,
            confirmationCode: code.trim(),
          })
          const isPrivileged = pendingMeta?.role === 'teacher' || pendingMeta?.role === 'admin'
          if (!isPrivileged) clearPendingMeta(normalized)
          return {
            status: isPrivileged ? 'pending_approval' : 'active',
            message: isPrivileged
              ? 'Email verified. Your account is pending administrator approval — sign in to view your verification status.'
              : 'Email verified! Your student account is now active. Please sign in to continue.',
            access_token: null,
            token_type: 'bearer',
            user: null,
          }
        } catch (err) {
          throw formatAuthError(err)
        }
      }

      const result = await authApi.confirmSignup({ email: normalized, code: code.trim() })
      if (result.access_token) {
        setToken(result.access_token)
        if (result.user) setUser(result.user)
      }
      return result
    },
    [usingAmplifyAuth, config],
  )

  const resendCode = useCallback(
    async (email: string): Promise<SignupResult> => {
      const normalized = email.trim().toLowerCase()
      const useAmplify = usingAmplifyAuth || ensureAmplifyConfigured(config)
      if (useAmplify) {
        try {
          await amplifyResendSignUpCode({ username: normalized })
          return {
            needs_confirmation: true,
            email: normalized,
            status: 'unconfirmed',
            message: 'A fresh 6-digit verification code has been sent to your email.',
          }
        } catch (err) {
          throw formatAuthError(err)
        }
      }
      return authApi.resendCode(normalized)
    },
    [usingAmplifyAuth, config],
  )

  const forgotPassword = useCallback(
    async (email: string, captchaTicket: string): Promise<MessageOut> => {
      const normalized = email.trim().toLowerCase()
      const useAmplify = usingAmplifyAuth || ensureAmplifyConfigured(config)
      if (useAmplify) {
        try {
          await amplifyResetPassword({
            username: normalized,
            options: captchaTicket ? { clientMetadata: { captcha_ticket: captchaTicket } } : undefined,
          })
          return {
            message: `If an account exists for ${normalized}, we sent a 6-digit password reset code.`,
          }
        } catch (err) {
          throw formatAuthError(err)
        }
      }
      return authApi.forgotPassword({ email: normalized, captcha_ticket: captchaTicket })
    },
    [usingAmplifyAuth, config],
  )

  const confirmForgotPassword = useCallback(
    async (email: string, code: string, newPassword: string): Promise<MessageOut> => {
      const normalized = email.trim().toLowerCase()
      const useAmplify = usingAmplifyAuth || ensureAmplifyConfigured(config)
      if (useAmplify) {
        try {
          await amplifyConfirmResetPassword({
            username: normalized,
            confirmationCode: code.trim(),
            newPassword,
          })
          return { message: 'Password updated successfully. You can now sign in.' }
        } catch (err) {
          throw formatAuthError(err)
        }
      }
      return authApi.confirmForgotPassword({
        email: normalized,
        code: code.trim(),
        new_password: newPassword,
      })
    },
    [usingAmplifyAuth, config],
  )

  const logout = useCallback(async () => {
    try {
      if (usingAmplifyAuth || ensureAmplifyConfigured(config)) {
        await amplifySignOut()
      }
    } catch {
      /* ignore sign-out network errors */
    } finally {
      setToken(null)
      setUser(null)
    }
  }, [usingAmplifyAuth, config])

  const value = useMemo(
    () => ({
      user,
      loading,
      config,
      usingAmplifyAuth,
      login,
      signup,
      confirmSignup,
      resendCode,
      forgotPassword,
      confirmForgotPassword,
      logout,
      refresh,
    }),
    [
      user,
      loading,
      config,
      usingAmplifyAuth,
      login,
      signup,
      confirmSignup,
      resendCode,
      forgotPassword,
      confirmForgotPassword,
      logout,
      refresh,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
