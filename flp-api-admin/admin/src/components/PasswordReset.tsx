import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/auth/AuthProvider'
import { Field } from '@/components/Field'
import { PasswordInput } from '@/components/PasswordInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const RESEND_SECONDS = 30
const MIN_PASSWORD = 8
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

// Forgot password: a code goes to the staff email, then the person chooses a new password and is
// logged in with it. onDone runs only if that login didn't work, so they can log in themselves.
export function PasswordReset({ onBack, onDone }: { onBack(): void; onDone(): void }) {
  const { passwordReset, sendResetCode, resetPassword, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (cooldown <= 0) return
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(id)
  }, [cooldown])

  async function send(to: string) {
    setError(null)
    setBusy(true)
    try {
      await sendResetCode(to)
      setSentTo(to)
      setCode('')
      setCooldown(RESEND_SECONDS)
    } catch (err) {
      setError(messageOf(err, 'Could not send the code. Please try again.'))
    } finally {
      setBusy(false)
    }
  }

  async function onSend(event: FormEvent) {
    event.preventDefault()
    const to = email.trim().toLowerCase()
    if (!EMAIL.test(to)) {
      setError(to ? 'Enter a valid email' : 'Email is required')
      return
    }
    await send(to)
  }

  async function onReset(event: FormEvent) {
    event.preventDefault()
    if (!sentTo) return
    if (code.length !== 6) return setError('Enter the 6-digit code from the email')
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters`)
    if (password !== again) return setError('The two passwords are different')
    setError(null)
    setBusy(true)
    try {
      await resetPassword(sentTo, code, password)
    } catch (err) {
      setError(messageOf(err, 'Could not change the password. Please try again.'))
      setBusy(false)
      return
    }
    try {
      await signIn(sentTo, password)
    } catch {
      onDone()
    }
  }

  const back = (
    <button
      type="button"
      className="text-muted-foreground hover:text-foreground w-full text-center text-sm hover:underline"
      onClick={onBack}
    >
      Back to login
    </button>
  )

  if (!passwordReset) {
    return (
      <div className="space-y-4">
        <p role="alert" className="text-muted-foreground text-sm">
          Password reset by email isn’t available right now. Please ask your FLP administrator.
        </p>
        {back}
      </div>
    )
  }

  const errorBox = error && (
    <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
      {error}
    </p>
  )

  if (!sentTo) {
    return (
      <form onSubmit={onSend} noValidate className="space-y-4">
        <p className="text-muted-foreground text-sm">Enter your login email. We’ll send you a code to choose a new password.</p>
        {errorBox}
        <Field id="reset-email" label="Email">
          <Input
            id="reset-email"
            type="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setError(null)
            }}
          />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Sending…' : 'Send reset code'}
        </Button>
        {back}
      </form>
    )
  }

  return (
    <form onSubmit={onReset} noValidate className="space-y-4">
      <p className="text-muted-foreground text-sm">
        If <span className="text-foreground font-medium">{sentTo}</span> is an FLP admin or teacher, a 6-digit code is on
        its way. It expires in 10 minutes.
      </p>
      {errorBox}
      {/* Tells password managers which account the new password is for. */}
      <input type="email" name="username" autoComplete="username" value={sentTo} readOnly hidden />
      <Field id="reset-code" label="Reset code">
        <Input
          id="reset-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          className="text-center text-lg tracking-[0.5em]"
          value={code}
          onChange={(e) => {
            // Pasted text like "Your code is 123 456" keeps only its digits.
            setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
            setError(null)
          }}
        />
      </Field>
      <Field id="reset-password" label="New password" hint={`At least ${MIN_PASSWORD} characters`}>
        <PasswordInput
          id="reset-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            setError(null)
          }}
        />
      </Field>
      <Field id="reset-password-again" label="New password again">
        <PasswordInput
          id="reset-password-again"
          autoComplete="new-password"
          value={again}
          onChange={(e) => {
            setAgain(e.target.value)
            setError(null)
          }}
        />
      </Field>
      <Button type="submit" className="w-full" disabled={busy}>
        {busy ? 'Saving…' : 'Change password and log in'}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          className="text-primary font-medium hover:underline disabled:text-muted-foreground disabled:no-underline"
          disabled={busy || cooldown > 0}
          onClick={() => void send(sentTo)}
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground hover:underline"
          onClick={() => {
            setSentTo(null)
            setError(null)
            setCode('')
          }}
        >
          Use a different email
        </button>
      </div>
      {back}
    </form>
  )
}
