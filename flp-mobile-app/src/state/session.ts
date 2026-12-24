import { create } from 'zustand';
import { AppState, Platform } from 'react-native';
import { apiFetch, onSessionReplaced, type ProfileDto } from '../lib/api';
import { ApiError } from '../lib/api-error';
import { clearDemoToken, hasDemoToken, setDemoToken } from '../lib/auth-token';
import { clearDeviceSession, deviceId, hasDeviceSessionFor, saveDeviceSession } from '../lib/device-session';
import { currentPushToken } from '../lib/push';
import { supabase } from '../lib/supabase';

// unavailable: signed in, but the FLP API could not be reached. The session is kept.
export type SessionStatus =
  | 'loading'
  | 'signedOut'
  | 'needsProfile'
  | 'blocked'
  | 'ready'
  | 'unavailable';

interface TokenLoginResponse {
  accessToken: string;
  profile: ProfileDto;
}

export type OtpChannel = 'whatsapp' | 'sms';

// Where a login code went. demo: nowhere; the demo code works.
export interface CodeSent {
  channel: OtpChannel | 'demo';
  resendInSeconds: number;
}

interface AuthOptions {
  demoOtp?: boolean;
  // Newer APIs: phone login goes through /v1/auth/otp/send and /verify.
  otpLogin?: boolean;
  otpChannels?: OtpChannel[];
}

interface SessionState {
  status: SessionStatus;
  profile: ProfileDto | null;
  // The API offers demo OTP login (spec FR-A8): no SMS, a fixed code.
  demoOtp: boolean;
  // The API sends and checks login codes itself (WhatsApp or SMS, or the demo code). Older APIs
  // only offer the demo code through /v1/auth/demo-otp; without either, Supabase sends the SMS.
  apiOtp: boolean;
  // How the API sends codes, first choice first. Empty when only the demo code works.
  otpChannels: OtpChannel[];
  // Why the student was signed out, shown on the login screen (e.g. signed in on another phone).
  signOutReason: string | null;
  // Makes this phone the account's current one (a student's other phones are signed out).
  claimDevice(): Promise<void>;
  // Signs out locally because the account was signed in on another phone.
  sessionReplaced(message: string): Promise<void>;
  loadAuthOptions(): Promise<void>;
  // Throws ApiError (e.g. INVALID_OTP) so the OTP screen can show the API's message.
  demoLogin(phone: string, code: string): Promise<void>;
  // Asks the API to send a login code (apiOtp). Throws ApiError, e.g. CODE_COOLDOWN.
  sendLoginCode(phone: string, channel?: OtpChannel): Promise<CodeSent>;
  // Logs in with a code the API sent (or the demo code). Throws ApiError like demoLogin.
  codeLogin(phone: string, code: string): Promise<void>;
  // Deletes the student's account on the server, then signs out here. Throws ApiError.
  deleteAccount(): Promise<void>;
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

// Keeps a token the API issued (demo code or a code it sent), then makes this phone the
// student's one phone before anything else loads.
async function tokenLogin(path: string, phone: string, code: string) {
  const result = await apiFetch<TokenLoginResponse>(path, {
    method: 'POST',
    body: JSON.stringify({ phone, code }),
  });
  setDemoToken(result.accessToken);
  useSession.setState({ profile: result.profile, signOutReason: null });
  await useSession.getState().claimDevice();
  useSession.setState({ status: statusFor(result.profile) });
}

async function clearLocalLogin() {
  clearDemoToken();
  clearDeviceSession();
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
}

export const useSession = create<SessionState>()((set, get) => ({
  status: 'loading',
  profile: null,
  demoOtp: false,
  apiOtp: false,
  otpChannels: [],
  signOutReason: null,
  claimDevice: async () => {
    const result = await apiFetch<{ sessionId: string; userId: string }>('/v1/me/device-session', {
      method: 'POST',
      body: JSON.stringify({
        deviceId: deviceId(),
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        deviceName: `${Platform.OS === 'ios' ? 'iPhone' : 'Android'} ${String(Platform.Version)}`,
        ...(await currentPushToken().then(token => (token ? { pushToken: token } : {}))),
      }),
    });
    saveDeviceSession(result.userId, result.sessionId);
  },
  sessionReplaced: async message => {
    if (get().status === 'signedOut') return;
    await clearLocalLogin();
    set({ profile: null, status: 'signedOut', signOutReason: message });
  },
  loadAuthOptions: async () => {
    try {
      const options = await apiFetch<AuthOptions>('/v1/auth/options');
      set({
        demoOtp: Boolean(options?.demoOtp),
        apiOtp: Boolean(options?.otpLogin),
        otpChannels: Array.isArray(options?.otpChannels) ? options.otpChannels : [],
      });
    } catch {
      set({ demoOtp: false, apiOtp: false, otpChannels: [] });
    }
  },
  demoLogin: (phone, code) => tokenLogin('/v1/auth/demo-otp', phone, code),
  sendLoginCode: async (phone, channel) => {
    const sent = await apiFetch<CodeSent>('/v1/auth/otp/send', {
      method: 'POST',
      body: JSON.stringify(channel ? { phone, channel } : { phone }),
    });
    return { channel: sent.channel, resendInSeconds: sent.resendInSeconds ?? 30 };
  },
  codeLogin: (phone, code) => tokenLogin('/v1/auth/otp/verify', phone, code),
  deleteAccount: async () => {
    await apiFetch('/v1/me', { method: 'DELETE' });
    await clearLocalLogin();
    set({ profile: null, status: 'signedOut', signOutReason: 'Your account was deleted.' });
  },
  refreshProfile: async () => {
    try {
      const profile = await apiFetch<ProfileDto>('/v1/me');
      set({ profile });
      // Signed in before phones were tracked: register this one now.
      if (!hasDeviceSessionFor(profile.id)) {
        try {
          await get().claimDevice();
        } catch {
          // Tried again on the next start; the API still answers without it.
        }
      }
      set({ status: statusFor(profile) });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        const replaced = err.code === 'SESSION_REPLACED';
        await clearLocalLogin();
        set({ profile: null, status: 'signedOut', signOutReason: replaced ? err.message : null });
        return;
      }
      set({ status: 'unavailable' });
    }
  },
  setProfile: profile => set({ profile, status: statusFor(profile) }),
  signOut: async () => {
    // This phone stops getting the student's notifications.
    try {
      await apiFetch('/v1/me/device-session', { method: 'DELETE' });
    } catch {
      // Signing out works offline too.
    }
    await clearLocalLogin();
    set({ profile: null, status: 'signedOut', signOutReason: null });
  },
}));

// Follows the stored login (Supabase session or demo token) on app start and on sign-out, and
// retries a failed profile load when the app returns to the foreground.
// Sign-in is handled by the OTP screen, which loads the profile itself.
export function startSessionListener(): () => void {
  useSession.getState().loadAuthOptions();
  const stopReplaced = onSessionReplaced(message => {
    useSession.getState().sessionReplaced(message).catch(() => {});
  });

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

  // Coming back to the app: retry a failed load, and check this phone is still the signed-in one.
  const appState = AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    const status = useSession.getState().status;
    if (status === 'unavailable' || status === 'ready') useSession.getState().refreshProfile();
  });

  return () => {
    data.subscription.unsubscribe();
    appState.remove();
    stopReplaced();
  };
}
