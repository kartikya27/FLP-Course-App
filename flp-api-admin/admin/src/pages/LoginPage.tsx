import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Navigate } from 'react-router'
import { z } from 'zod'
import { useAuth } from '@/auth/AuthProvider'
import { EmailCodeLogin } from '@/components/EmailCodeLogin'
import { Logo } from '@/components/Logo'
import { PasswordInput } from '@/components/PasswordInput'
import { PasswordReset } from '@/components/PasswordReset'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email')),
  password: z.string().min(1, 'Password is required'),
})

export function LoginPage() {
  const { status, signIn, signOut, retry, emailLogin } = useAuth()
  const [formError, setFormError] = useState<string | null>(null)
  // With email codes on, staff start there; a password stays one click away.
  const [chosen, setChosen] = useState<'code' | 'password' | 'reset' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const mode = chosen ?? (emailLogin ? 'code' : 'password')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema) })

  if (status === 'admin') return <Navigate to="/" replace />
  if (status === 'teacher') return <Navigate to="/teaching" replace />

  const openReset = () => {
    setNotice(null)
    setFormError(null)
    setChosen('reset')
  }

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null)
    try {
      await signIn(email, password)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not log in. Please try again.')
    }
  })

  return (
    <main className="bg-muted flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <Logo className="mb-3 h-11 self-start" />
          <CardTitle>FLP Admin</CardTitle>
          <CardDescription>Admins and teachers log in here.</CardDescription>
        </CardHeader>
        <CardContent>
          {status === 'loading' ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : status === 'unavailable' ? (
            <div className="space-y-4">
              <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
                Could not reach the FLP server. Check your connection and try again.
              </p>
              <Button className="w-full" onClick={() => void retry()}>
                Try again
              </Button>
              <Button variant="outline" className="w-full" onClick={() => void signOut()}>
                Use a different account
              </Button>
            </div>
          ) : mode === 'reset' ? (
            <PasswordReset
              onBack={() => setChosen(null)}
              onDone={() => {
                setNotice('Your password was changed. Log in with the new one.')
                setChosen('password')
              }}
            />
          ) : mode === 'code' ? (
            <div className="space-y-4">
              {status === 'notAuthorized' && (
                <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
                  Not authorized. This account isn’t an FLP admin or an active teacher.
                </p>
              )}
              <EmailCodeLogin />
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground w-full text-center text-sm hover:underline"
                onClick={() => setChosen('password')}
              >
                Log in with a password instead
              </button>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground w-full text-center text-sm hover:underline"
                onClick={openReset}
              >
                Forgot password?
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-4">
              {status === 'notAuthorized' && (
                <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
                  Not authorized. This account isn’t an FLP admin or an active teacher.
                </p>
              )}
              {notice && !formError && (
                <p role="status" className="bg-muted rounded-md p-3 text-sm">
                  {notice}
                </p>
              )}
              {formError && (
                <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
                  {formError}
                </p>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={errors.email ? true : undefined}
                  {...register('email')}
                />
                {errors.email && <p className="text-destructive text-sm">{errors.email.message}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <PasswordInput
                  id="password"
                  autoComplete="current-password"
                  aria-invalid={errors.password ? true : undefined}
                  {...register('password')}
                />
                {errors.password && (
                  <p className="text-destructive text-sm">{errors.password.message}</p>
                )}
                <button
                  type="button"
                  className="text-primary block w-fit text-sm font-medium hover:underline"
                  onClick={openReset}
                >
                  Forgot password?
                </button>
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                Log in
              </Button>
              {emailLogin && (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground w-full text-center text-sm hover:underline"
                  onClick={() => setChosen('code')}
                >
                  Email me a login code instead
                </button>
              )}
            </form>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
