import { AppState } from 'react-native';
import { create } from 'zustand';
import { apiFetch, type ProfileDto } from '../lib/api';
import { ApiError } from '../lib/api-error';
import { clearDemoToken, hasDemoToken, setDemoToken } from '../lib/auth-token';
import { supabase } from '../lib/supabase';

// unavailable: signed in, but the FLP API could not be reached. The session is kept.
export type SessionStatus =
  | 'loading'
  | 'signedOut'
  | 'needsProfile'
  | 'blocked'
  | 'ready'
  | 'unavailable';

interface DemoLoginResponse {
  accessToken: string;
  profile: ProfileDto;
}

interface SessionState {
  status: SessionStatus;
  profile: ProfileDto | null;
  // The API offers demo OTP login (spec FR-A8): no SMS, a fixed code.
  demoOtp: boolean;
  loadAuthOptions(): Promise<void>;
  // Throws ApiError (e.g. INVALID_OTP) so the OTP screen can show the API's message.
  demoLogin(phone: string, code: string): Promise<void>;
  // Never throws: failures end in 'signedOut' (session rejected) or 'unavailable' (anything else).
  refreshProfile(): Promise<void>;
  setProfile(profile: ProfileDto): void;
  signOut(): Promise<void>;
}

function statusFor(profile: ProfileDto): SessionStatus {
  if (profile.status === 'blocked') return 'blocked';
  if (!profile.fullName) return 'needsProfile';
  return 'ready';
}

export const useSession = create<SessionState>()(set => ({
  status: 'loading',
  profile: null,
  demoOtp: false,
  loadAuthOptions: async () => {
    try {
      const options = await apiFetch<{ demoOtp?: boolean }>('/v1/auth/options');
      set({ demoOtp: Boolean(options?.demoOtp) });
    } catch {
      set({ demoOtp: false });
    }
  },
  demoLogin: async (phone, code) => {
    const result = await apiFetch<DemoLoginResponse>('/v1/auth/demo-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, code }),
    });
    setDemoToken(result.accessToken);
    set({ profile: result.profile, status: statusFor(result.profile) });
  },
  refreshProfile: async () => {
    try {
      const profile = await apiFetch<ProfileDto>('/v1/me');
      set({ profile, status: statusFor(profile) });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearDemoToken();
        set({ profile: null, status: 'signedOut' });
        await supabase.auth.signOut().catch(() => {});
        return;
      }
      set({ status: 'unavailable' });
    }
  },
  setProfile: profile => set({ profile, status: statusFor(profile) }),
  signOut: async () => {
    clearDemoToken();
    await supabase.auth.signOut().catch(() => {});
    set({ profile: null, status: 'signedOut' });
  },
}));

// Follows the stored login (Supabase session or demo token) on app start and on sign-out, and
// retries a failed profile load when the app returns to the foreground.
// Sign-in is handled by the OTP screen, which loads the profile itself.
export function startSessionListener(): () => void {
  useSession.getState().loadAuthOptions();

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event !== 'INITIAL_SESSION' && event !== 'SIGNED_OUT') return;
    // supabase-js can deadlock if another auth call runs inside this callback, so defer it.
    setTimeout(() => {
      if (!session && !hasDemoToken()) {
        useSession.setState({ status: 'signedOut', profile: null });
        return;
      }
      useSession.getState().refreshProfile();
    }, 0);
  });

  const appState = AppState.addEventListener('change', state => {
    if (state === 'active' && useSession.getState().status === 'unavailable') {
      useSession.getState().refreshProfile();
    }
  });

  return () => {
    data.subscription.unsubscribe();
    appState.remove();
  };
}
