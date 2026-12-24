import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ApiError, apiFetch, type ProfileDto } from '@/lib/api'
import { clearDemoToken, getDemoToken, setDemoToken } from '@/lib/auth-token'
import { supabase } from '@/lib/supabase'

// admin: everything. teacher: their own batches and classes.
// unavailable: logged in, but the FLP API could not be reached.
export type AuthStatus = 'loading' | 'signedOut' | 'admin' | 'teacher' | 'notAuthorized' | 'unavailable'

const staffStatus = (role: ProfileDto['role']): AuthStatus | null =>
  role === 'admin' ? 'admin' : role === 'teacher' ? 'teacher' : null

export interface AuthContextValue {
  status: AuthStatus
  profile: ProfileDto | null
  signIn(email: string, password: string): Promise<void>
  // The API can email staff a one-time login code.
  emailLogin: boolean
  // Emails a code; throws Error with a message to show.
  sendEmailCode(email: string): Promise<void>
  // Logs in with the emailed code; throws Error with a message to show.
  signInWithCode(email: string, code: string): Promise<void>
  // Staff can choose a new password with an emailed code.
  passwordReset: boolean
  // Emails a reset code; throws Error with a message to show.
  sendResetCode(email: string): Promise<void>
  // Sets the new password; throws Error with a message to show. Doesn't log in.
  resetPassword(email: string, code: string, password: string): Promise<void>
  signOut(): Promise<void>
  retry(): Promise<void>
  // After the person edits their own profile.
  profileChanged(profile: ProfileDto): void
}

// Exported for tests that render a page as a given role.
// eslint-disable-next-line react-refresh/only-export-components
export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [profile, setProfile] = useState<ProfileDto | null>(null)
  // Only the newest /v1/me answer may change state; older ones are stale.
  const latestRequest = useRef(0)
  const adminId = useRef<string | null>(null)
  // The API offers demo staff login (local and demo servers).
  const demoStaff = useRef(false)
  const [emailLogin, setEmailLogin] = useState(false)
  const [passwordReset, setPasswordReset] = useState(false)

  const forget = useCallback(async () => {
    clearDemoToken()
    await supabase.auth.signOut().catch(() => {})
  }, [])

  const resolve = useCallback(
    async (loggedIn: boolean) => {
      const request = ++latestRequest.current
      if (!loggedIn) {
        adminId.current = null
        setProfile(null)
        // Keep "not authorized" on screen after we sign a non-admin out.
        setStatus((prev) => (prev === 'notAuthorized' ? prev : 'signedOut'))
        return
      }
      try {
        const me = await apiFetch<ProfileDto>('/v1/me')
        if (request !== latestRequest.current) return
        let role = me.status === 'active' ? staffStatus(me.role) : null
        // A teacher the admin deactivated keeps the role but loses staff access.
        if (role === 'teacher') {
          const staffOk = await apiFetch('/v1/staff/me').then(
            () => true,
            (err) => {
              if (err instanceof ApiError && err.status === 403) return false
              throw err
            },
          )
          if (request !== latestRequest.current) return
          if (!staffOk) role = null
        }
        if (role) {
          adminId.current = me.id
          setProfile(me)
          setStatus(role)
        } else {
          adminId.current = null
          setProfile(null)
          setStatus('notAuthorized')
          await forget()
        }
      } catch (err) {
        if (request !== latestRequest.current) return
        adminId.current = null
        setProfile(null)
        if (err instanceof ApiError && err.status === 401) {
          setStatus('signedOut')
          await forget()
        } else {
          setStatus('unavailable')
        }
      }
    },
    [forget],
  )

  useEffect(() => {
    void (async () => {
      try {
        const options = await apiFetch<{ demoStaff?: boolean; emailLogin?: boolean; passwordReset?: boolean }>('/v1/auth/options')
        demoStaff.current = Boolean(options?.demoStaff)
        setEmailLogin(Boolean(options?.emailLogin))
        setPasswordReset(Boolean(options?.passwordReset))
      } catch {
        demoStaff.current = false
      }
    })()

    const requests = latestRequest
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return
      // supabase-js re-emits SIGNED_IN when the tab becomes visible again; nothing changed.
      if (event === 'SIGNED_IN' && session?.user.id === adminId.current) return
      // supabase-js can deadlock if another auth call runs inside this callback, so defer it.
      setTimeout(() => void resolve(Boolean(session) || getDemoToken() !== null), 0)
    })

    return () => {
      // Answers to requests made before unmount are ignored.
      requests.current++
      data.subscription.unsubscribe()
    }
  }, [resolve])

  const signIn = useCallback(async (email: string, password: string) => {
    if (demoStaff.current) {
      try {
        const result = await apiFetch<{ accessToken: string; profile: ProfileDto }>('/v1/auth/demo-staff', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        })
        setDemoToken(result.accessToken)
        latestRequest.current++
        adminId.current = result.profile.id
        setProfile(result.profile)
        setStatus(staffStatus(result.profile.role) ?? 'notAuthorized')
        return
      } catch (err) {
        // Not a demo login: real staff may still log in through Supabase.
        if (!(err instanceof ApiError && err.code === 'INVALID_CREDENTIALS')) {
          throw new Error('Could not log in. Please try again.', { cause: err })
        }
      }
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      throw new Error(
        error.message === 'Invalid login credentials'
          ? 'Wrong email or password'
          : 'Could not log in. Please try again.',
      )
    }
  }, [])

  const sendEmailCode = useCallback(async (email: string) => {
    try {
      await apiFetch('/v1/auth/email-code/send', { method: 'POST', body: JSON.stringify({ email }) })
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Could not send the code. Please try again.', {
        cause: err,
      })
    }
  }, [])

  const signInWithCode = useCallback(async (email: string, code: string) => {
    let result: { accessToken: string; profile: ProfileDto }
    try {
      result = await apiFetch('/v1/auth/email-code/verify', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      })
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Could not log in. Please try again.', { cause: err })
    }
    setDemoToken(result.accessToken)
    latestRequest.current++
    adminId.current = result.profile.id
    setProfile(result.profile)
    setStatus(staffStatus(result.profile.role) ?? 'notAuthorized')
  }, [])

  const sendResetCode = useCallback(async (email: string) => {
    try {
      await apiFetch('/v1/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) })
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Could not send the code. Please try again.', {
        cause: err,
      })
    }
  }, [])

  const resetPassword = useCallback(async (email: string, code: string, password: string) => {
    try {
      await apiFetch('/v1/auth/password/reset', { method: 'POST', body: JSON.stringify({ email, code, password }) })
    } catch (err) {
      throw new Error(err instanceof ApiError ? err.message : 'Could not change the password. Please try again.', {
        cause: err,
      })
    }
  }, [])

  const signOut = useCallback(async () => {
    latestRequest.current++
    adminId.current = null
    setProfile(null)
    setStatus('signedOut')
    await forget()
  }, [forget])

  const retry = useCallback(async () => {
    setStatus('loading')
    const { data } = await supabase.auth.getSession()
    await resolve(Boolean(data.session) || getDemoToken() !== null)
  }, [resolve])

  const profileChanged = useCallback((next: ProfileDto) => setProfile(next), [])

  const value = useMemo(
    () => ({
      status,
      profile,
      signIn,
      emailLogin,
      sendEmailCode,
      signInWithCode,
      passwordReset,
      sendResetCode,
      resetPassword,
      signOut,
      retry,
      profileChanged,
    }),
    [
      status,
      profile,
      signIn,
      emailLogin,
      sendEmailCode,
      signInWithCode,
      passwordReset,
      sendResetCode,
      resetPassword,
      signOut,
      retry,
      profileChanged,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
