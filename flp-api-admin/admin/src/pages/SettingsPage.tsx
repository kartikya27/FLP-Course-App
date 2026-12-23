import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, XCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthProvider'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { PasswordInput } from '@/components/PasswordInput'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { apiFetch, type ProfileDto } from '@/lib/api'
import { getDemoToken } from '@/lib/auth-token'
import { errorMessage } from '@/lib/error-message'
import { formatPhone } from '@/lib/format'
import { supabase } from '@/lib/supabase'

const MIN_PASSWORD = 8

function ProfileCard() {
  const { profile, status, profileChanged } = useAuth()
  const [fullName, setFullName] = useState(profile?.fullName ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (fullName.trim().length < 2) return setError('Enter your name')
    setError(null)
    setSaving(true)
    try {
      const updated = await apiFetch<ProfileDto>('/v1/me', { method: 'PATCH', body: JSON.stringify({ fullName: fullName.trim() }) })
      profileChanged(updated)
      toast.success('Profile saved')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Profile</CardTitle>
        <CardDescription>{status === 'admin' ? 'Admin: full access to everything in FLP.' : 'Teacher: your batches and classes.'}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <Field id="settings-name" label="Your name">
            <Input id="settings-name" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={80} autoComplete="name" />
          </Field>
          <Field id="settings-email" label="Login email" hint="Contact FLP support to change the login email.">
            <Input id="settings-email" value={profile?.email ?? ''} readOnly disabled />
          </Field>
          {profile?.phone ? (
            <Field id="settings-phone" label="Mobile">
              <Input id="settings-phone" value={formatPhone(profile.phone)} readOnly disabled />
            </Field>
          ) : null}
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <Button type="submit" disabled={saving}>
            Save profile
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const demoLogin = getDemoToken() !== null
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters`)
    if (password !== again) return setError('The two passwords are different')
    setError(null)
    setSaving(true)
    const { error: failed } = await supabase.auth.updateUser({ password })
    setSaving(false)
    if (failed) return setError(failed.message || 'Could not change the password. Please try again.')
    setPassword('')
    setAgain('')
    toast.success('Password changed. Use it next time you log in.')
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Password</CardTitle>
        <CardDescription>
          {demoLogin
            ? 'You logged in with an email code or the shared staff login, so there is no password to change here.'
            : 'Change the password you log in with.'}
        </CardDescription>
      </CardHeader>
      {demoLogin ? null : (
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <Field id="new-password" label="New password" hint={`At least ${MIN_PASSWORD} characters`}>
              <PasswordInput id="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            </Field>
            <Field id="new-password-again" label="New password again">
              <PasswordInput id="new-password-again" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            </Field>
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
            <Button type="submit" disabled={saving}>
              Change password
            </Button>
          </form>
        </CardContent>
      )}
    </Card>
  )
}

interface MessagingSetup {
  otpChannels: { provider: string; channel: 'whatsapp' | 'sms' }[]
  email: string | null
  // Missing on an older API.
  emailProviders?: string[]
}

interface MessagingResult {
  provider: string
  channel: 'whatsapp' | 'sms' | 'email'
  ok: boolean
  error: string | null
}

const providerNames: Record<string, string> = {
  'meta-whatsapp': 'WhatsApp (Meta)',
  'zoho-whatsapp': 'WhatsApp (Zoho)',
  'zoho-sms': 'SMS (Zoho)',
  'zoho-email': 'Email (Zoho)',
  'gmail-smtp': 'Email (Gmail)',
}
const providerName = (provider: string) => providerNames[provider] ?? provider

// Sends a test code through each WhatsApp/SMS provider and a test email, and shows each
// provider's own answer, so a wrong key, phone number ID or template name is easy to spot.
function MessagingCard() {
  const setup = useQuery({ queryKey: ['messaging-setup'], queryFn: () => apiFetch<MessagingSetup>('/v1/admin/messaging') })
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [results, setResults] = useState<MessagingResult[] | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!phone.trim() && !email.trim()) return setError('Enter your mobile number, your email, or both')
    setError(null)
    setResults(null)
    setSending(true)
    try {
      const body = { ...(phone.trim() ? { phone: phone.trim() } : {}), ...(email.trim() ? { email: email.trim() } : {}) }
      const res = await apiFetch<{ results: MessagingResult[] }>('/v1/admin/messaging/test', { method: 'POST', body: JSON.stringify(body) })
      setResults(res.results)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  const on = setup.data
  const emails = on?.emailProviders ?? (on?.email ? [on.email] : [])
  const summary = !on
    ? setup.isError
      ? 'Could not read the server settings.'
      : 'Reading the server settings…'
    : [
        on.otpChannels.length ? `Login codes: ${on.otpChannels.map((c) => providerName(c.provider)).join(', then ')}.` : 'Login codes: no WhatsApp or SMS settings yet.',
        emails.length ? `Email: ${emails.map(providerName).join(', then ')}.` : 'Email: not set up yet.',
      ].join(' ')

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle className="text-base">Login messages</CardTitle>
        <CardDescription>{summary} Send yourself a test to check the WhatsApp, SMS and email settings.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="test-phone" label="Your mobile number" hint="Gets a test code on each WhatsApp/SMS provider.">
              <Input id="test-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={16} placeholder="98765 43210" />
            </Field>
            <Field id="test-email" label="Your email" hint="Gets a test from each email provider.">
              <Input id="test-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} placeholder="you@example.com" />
            </Field>
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <Button type="submit" disabled={sending}>
            {sending ? 'Sending…' : 'Send test'}
          </Button>
        </form>
        {results ? (
          <ul className="mt-4 space-y-2" aria-label="Test results">
            {results.map((r) => (
              <li key={r.provider} className="flex items-start gap-2 text-sm">
                {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircle className="text-destructive mt-0.5 size-4 shrink-0" />}
                <span>
                  <span className="font-medium">{providerName(r.provider)}:</span>{' '}
                  {r.ok ? 'sent. Check that it arrived.' : <span className="break-all">not sent. {r.error}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function SettingsPage() {
  const { status } = useAuth()
  return (
    <>
      <PageHeader title="Settings" description="Your profile and login." />
      <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <ProfileCard />
        <PasswordCard />
        {status === 'admin' ? <MessagingCard /> : null}
      </div>
    </>
  )
}
