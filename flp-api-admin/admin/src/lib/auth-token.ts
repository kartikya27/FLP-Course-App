import { supabase } from '@/lib/supabase'

// Demo admin logins (local and demo servers) get their access token from the FLP API.
const KEY = 'flp.adminDemoToken'

export function getDemoToken(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setDemoToken(token: string): void {
  try {
    localStorage.setItem(KEY, token)
  } catch {
    // Storage unavailable (private mode); the session lasts until reload.
  }
}

export function clearDemoToken(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing stored.
  }
}

export async function getAccessToken(): Promise<string | null> {
  const demo = getDemoToken()
  if (demo) return demo
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}
