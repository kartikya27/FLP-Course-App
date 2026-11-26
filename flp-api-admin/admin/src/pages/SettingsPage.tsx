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
            ? 'You logged in with the demo login, whose password is set on the server. Log in with your own email and password to change it here.'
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

export function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile and login." />
      <div className="grid max-w-4xl gap-6 lg:grid-cols-2">
        <ProfileCard />
        <PasswordCard />
      </div>
    </>
  )
}
