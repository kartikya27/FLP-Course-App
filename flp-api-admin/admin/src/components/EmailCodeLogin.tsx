import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const RESEND_SECONDS = 30
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Log in with a one-time code the API emails to an admin or teacher (no password needed).
export function EmailCodeLogin() {
  const { sendEmailCode, signInWithCode } = useAuth()
  const [email, setEmail] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [code, setCode] = useState('')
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
      await sendEmailCode(to)
      setSentTo(to)
      setCode('')
      setCooldown(RESEND_SECONDS)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the code. Please try again.')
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

  async function onVerify(event: FormEvent) {
    event.preventDefault()
    if (!sentTo) return
    if (code.length !== 6) {
      setError('Enter the 6-digit code from the email')
      return
    }
    setError(null)
    setBusy(true)
    try {
      await signInWithCode(sentTo, code)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log in. Please try again.')
      setBusy(false)
    }
  }

  const errorBox = error && (
    <p role="alert" className="bg-destructive/10 text-destructive rounded-md p-3 text-sm">
      {error}
    </p>
  )

  if (!sentTo) {
    return (
      <form onSubmit={onSend} noValidate className="space-y-4">
        {errorBox}
        <div className="space-y-2">
          <Label htmlFor="code-email">Email</Label>
          <Input
            id="code-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (error) setError(null)
            }}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Sending…' : 'Email me a login code'}
        </Button>
      </form>
    )
  }

  return (
    <form onSubmit={onVerify} noValidate className="space-y-4">
      <p className="text-muted-foreground text-sm">
        If <span className="text-foreground font-medium">{sentTo}</span> is an FLP admin or teacher, a 6-digit code is on
        its way. It expires in 10 minutes.
      </p>
      {errorBox}
      <div className="space-y-2">
        <Label htmlFor="login-code">Login code</Label>
        <Input
          id="login-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          className="text-center text-lg tracking-[0.5em]"
          value={code}
          onChange={(e) => {
            // Pasted text like "Your code is 123 456" keeps only its digits.
            setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
            if (error) setError(null)
          }}
        />
      </div>
      <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
        {busy ? 'Logging in…' : 'Log in'}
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
    </form>
  )
}
