import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { clearDemoToken, getAccessToken, setDemoToken } from '../src/lib/auth-token';
import { AppState } from 'react-native';
import { supabase } from '../src/lib/supabase';
import { startSessionListener, useSession } from '../src/state/session';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: {
      signOut: jest.fn().mockResolvedValue({ error: null }),
      onAuthStateChange: jest.fn(),
      getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
  },
}));
jest.mock('../src/lib/api', () => ({ apiFetch: jest.fn(), onSessionReplaced: jest.fn(() => () => {}) }));

const apiFetchMock = apiFetch as jest.Mock;
const onAuthStateChange = supabase.auth.onAuthStateChange as jest.Mock;

describe('useSession.refreshProfile', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    (supabase.auth.signOut as jest.Mock).mockClear();
    useSession.setState({ status: 'loading', profile: null });
  });

  it('is ready for an active student with a name', async () => {
    apiFetchMock.mockResolvedValue(makeProfile());

    await useSession.getState().refreshProfile();

    expect(apiFetchMock).toHaveBeenCalledWith('/v1/me');
    expect(useSession.getState().status).toBe('ready');
  });

  it('needs a profile when the name is missing', async () => {
    apiFetchMock.mockResolvedValue(makeProfile({ fullName: null }));

    await useSession.getState().refreshProfile();

    expect(useSession.getState().status).toBe('needsProfile');
  });

  it('is blocked for a blocked user, even without a name', async () => {
    apiFetchMock.mockResolvedValue(makeProfile({ fullName: null, status: 'blocked' }));

    await useSession.getState().refreshProfile();

    expect(useSession.getState().status).toBe('blocked');
  });

  it('is unavailable, without throwing, when the API cannot be reached', async () => {
    apiFetchMock.mockRejectedValue(new TypeError('Network request failed'));

    await expect(useSession.getState().refreshProfile()).resolves.toBeUndefined();

    expect(useSession.getState().status).toBe('unavailable');
    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('signs out when the API rejects the session', async () => {
    apiFetchMock.mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Please log in again'));

    await useSession.getState().refreshProfile();

    expect(useSession.getState().status).toBe('signedOut');
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('signing out forgets a demo login token', async () => {
    setDemoToken('demo-token');
    useSession.setState({ status: 'ready', profile: makeProfile() });

    await useSession.getState().signOut();

    expect(await getAccessToken()).toBeNull();
    expect(useSession.getState().status).toBe('signedOut');
  });

    it('signOut clears the profile', async () => {
    useSession.setState({ status: 'ready', profile: makeProfile() });

    await useSession.getState().signOut();

    expect(useSession.getState()).toMatchObject({ status: 'signedOut', profile: null });
  });
});

describe('startSessionListener', () => {
  type Listener = (event: string, session: unknown) => void;
  let emit: Listener;

  beforeEach(() => {
    jest.useFakeTimers();
    apiFetchMock.mockReset();
    useSession.setState({ status: 'loading', profile: null });
    onAuthStateChange.mockImplementation((cb: Listener) => {
      emit = cb;
      return { data: { subscription: { unsubscribe: jest.fn() } } };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function flush() {
    jest.runOnlyPendingTimers();
    // Loading the profile also registers the phone, which takes a few more async steps.
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }

  it('restores a demo login on start-up', async () => {
    setDemoToken('demo-token');
    apiFetchMock.mockImplementation(async (path: string) =>
      path === '/v1/auth/options' ? { demoOtp: true } : makeProfile(),
    );
    startSessionListener();

    emit('INITIAL_SESSION', null);
    await flush();

    expect(useSession.getState().status).toBe('ready');
    clearDemoToken();
  });

  it('forgets a rejected demo token', async () => {
    setDemoToken('expired-token');
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === '/v1/auth/options') return { demoOtp: true };
      throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in again');
    });
    startSessionListener();

    emit('INITIAL_SESSION', null);
    await flush();

    expect(useSession.getState().status).toBe('signedOut');
    expect(await getAccessToken()).toBeNull();
  });

  it('asks the API whether demo OTP login is on', async () => {
    apiFetchMock.mockImplementation(async (path: string) =>
      path === '/v1/auth/options' ? { demoOtp: true } : makeProfile(),
    );
    startSessionListener();
    await flush();

    expect(useSession.getState().demoOtp).toBe(true);
  });

  it('is signedOut when the app starts without a stored session', async () => {
    startSessionListener();

    emit('INITIAL_SESSION', null);
    await flush();

    expect(useSession.getState().status).toBe('signedOut');
    expect(apiFetchMock).not.toHaveBeenCalledWith('/v1/me');
  });

  it('loads the profile when the app starts with a stored session', async () => {
    apiFetchMock.mockResolvedValue(makeProfile());
    startSessionListener();

    emit('INITIAL_SESSION', { access_token: 't' });
    await flush();

    expect(useSession.getState().status).toBe('ready');
  });

  it('keeps the session and shows unavailable when the profile cannot be loaded', async () => {
    apiFetchMock.mockRejectedValue(new TypeError('Network request failed'));
    startSessionListener();

    emit('INITIAL_SESSION', { access_token: 't' });
    await flush();

    expect(useSession.getState().status).toBe('unavailable');
  });

  it('retries when the app comes back to the foreground while unavailable', async () => {
    let onAppState: (state: string) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, cb: (state: string) => void) => {
      onAppState = cb;
      return { remove: jest.fn() };
    }) as never);
    apiFetchMock.mockResolvedValue(makeProfile());
    useSession.setState({ status: 'unavailable', profile: null });
    startSessionListener();

    onAppState('active');
    await flush();

    expect(apiFetchMock).toHaveBeenCalledWith('/v1/me');
    expect(useSession.getState().status).toBe('ready');
  });

  it('ignores token refreshes', async () => {
    useSession.setState({ status: 'ready', profile: makeProfile() });
    startSessionListener();

    emit('TOKEN_REFRESHED', { access_token: 't2' });
    await flush();

    expect(apiFetchMock).not.toHaveBeenCalledWith('/v1/me');
    expect(useSession.getState().status).toBe('ready');
  });
});
