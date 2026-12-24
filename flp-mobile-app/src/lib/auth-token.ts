import { createMMKV } from 'react-native-mmkv';
import { supabase } from './supabase';

// Logins through the FLP API (demo OTP, or a code the API sent by WhatsApp or SMS) get their
// access token from the API instead of Supabase.
const storage = createMMKV({ id: 'flp-auth' });
const DEMO_TOKEN_KEY = 'demoAccessToken';

export function setDemoToken(token: string): void {
  storage.set(DEMO_TOKEN_KEY, token);
}

export function clearDemoToken(): void {
  storage.remove(DEMO_TOKEN_KEY);
}

export function hasDemoToken(): boolean {
  return storage.getString(DEMO_TOKEN_KEY) !== undefined;
}

export async function getAccessToken(): Promise<string | null> {
  const demoToken = storage.getString(DEMO_TOKEN_KEY);
  if (demoToken) return demoToken;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
