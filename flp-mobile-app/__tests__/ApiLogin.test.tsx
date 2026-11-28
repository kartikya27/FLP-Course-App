import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { clearDemoToken, getAccessToken } from '../src/lib/auth-token';
import { isOlderVersion } from '../src/lib/version';
import { AccountScreen } from '../src/screens/account/AccountScreen';
import { OtpScreen } from '../src/screens/auth/OtpScreen';
import { PhoneScreen } from '../src/screens/auth/PhoneScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn(), signOut: jest.fn(async () => ({})) } },
}));
jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;
const PHONE = '+919876543210';

const tokenAnswer = {
  accessToken: 'api-token-1',
  tokenType: 'bearer',
  expiresIn: 2592000,
  profile: { id: 'u1', role: 'student', fullName: null, phone: PHONE, email: null, status: 'active' },
};

describe('login codes sent by the API', () => {
  beforeEach(() => {
    api.mockReset();
    clearDemoToken();
    useSession.setState({
      status: 'signedOut',
      profile: null,
      demoOtp: false,
      apiOtp: true,
      otpChannels: ['whatsapp', 'sms'],
      signOutReason: null,
    });
  });

  describe('PhoneScreen', () => {
    it('asks the API to send the code on WhatsApp and opens the code screen', async () => {
      routeApi(api, { 'POST /v1/auth/otp/send': { channel: 'whatsapp', expiresInSeconds: 600, resendInSeconds: 30 } });
      const navigation = navigationStub();
      await render(<PhoneScreen {...screenProps(undefined, navigation)} />);
      expect(screen.getByText("We'll send a 6-digit OTP on WhatsApp to verify it.")).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByLabelText('Mobile number'), '98765 43210');
      await fireEvent.press(screen.getByRole('button', { name: 'Send OTP' }));

      await waitFor(() =>
        expect(navigation.navigate).toHaveBeenCalledWith('Otp', { phone: PHONE, channel: 'whatsapp', resendInSeconds: 30 }),
      );
      expect(api).toHaveBeenCalledWith('/v1/auth/otp/send', { method: 'POST', body: JSON.stringify({ phone: PHONE }) });
    });

    it("shows the API's reason when it won't send yet", async () => {
      routeApi(api, {
        'POST /v1/auth/otp/send': new ApiError(429, 'CODE_COOLDOWN', 'Please wait 12 seconds before asking for a new code.'),
      });
      const navigation = navigationStub();
      await render(<PhoneScreen {...screenProps(undefined, navigation)} />);

      await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9876543210');
      await fireEvent.press(screen.getByRole('button', { name: 'Send OTP' }));

      expect(await screen.findByText('Please wait 12 seconds before asking for a new code.')).toBeOnTheScreen();
      expect(navigation.navigate).not.toHaveBeenCalled();
    });

    it('tells testers the demo code still works next to real codes', async () => {
      useSession.setState({ demoOtp: true });
      await render(<PhoneScreen {...screenProps(undefined)} />);

      expect(screen.getByText('Test mode: the demo code also works.')).toBeOnTheScreen();
    });
  });

  describe('OtpScreen', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const renderOtp = (channel: 'whatsapp' | 'sms' | 'demo' = 'whatsapp') =>
      render(<OtpScreen {...screenProps({ phone: PHONE, channel, resendInSeconds: 30 })} />);

    it('says the code went to WhatsApp and logs in with it', async () => {
      routeApi(api, {
        'POST /v1/auth/otp/verify': tokenAnswer,
        'POST /v1/me/device-session': { sessionId: 's1', userId: 'u1' },
      });
      await renderOtp();
      expect(screen.getByText(/Sent on WhatsApp to/)).toBeOnTheScreen();
      expect(screen.getByText('Check WhatsApp for the code.')).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByLabelText('OTP code'), '482913');

      await waitFor(() => expect(useSession.getState().status).toBe('needsProfile'));
      expect(api).toHaveBeenCalledWith('/v1/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone: PHONE, code: '482913' }),
      });
      expect(await getAccessToken()).toBe('api-token-1');
    });

    it('shows the API message for a wrong code', async () => {
      routeApi(api, { 'POST /v1/auth/otp/verify': new ApiError(401, 'INVALID_OTP', 'Wrong code. Please try again.') });
      await renderOtp();

      await fireEvent.changeText(screen.getByLabelText('OTP code'), '000000');

      expect(await screen.findByText('Wrong code. Please try again.')).toBeOnTheScreen();
    });

    it('sends the code by SMS instead when asked, after the wait', async () => {
      routeApi(api, { 'POST /v1/auth/otp/send': { channel: 'sms', expiresInSeconds: 600, resendInSeconds: 30 } });
      await renderOtp();
      const smsButton = screen.getByRole('button', { name: 'Get the code by SMS instead' });
      expect(smsButton).toBeDisabled();

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });
      await fireEvent.press(screen.getByRole('button', { name: 'Get the code by SMS instead' }));

      await waitFor(() => expect(screen.getByText(/Sent by SMS to/)).toBeOnTheScreen());
      expect(api).toHaveBeenCalledWith('/v1/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone: PHONE, channel: 'sms' }),
      });
      expect(screen.queryByRole('button', { name: 'Get the code by SMS instead' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Resend OTP' })).toBeDisabled();
    });

    it('offers no SMS when the API only sends on WhatsApp', async () => {
      useSession.setState({ otpChannels: ['whatsapp'] });
      await renderOtp();

      expect(screen.queryByRole('button', { name: 'Get the code by SMS instead' })).toBeNull();
    });

    it('marks demo mode when the API sent nothing', async () => {
      useSession.setState({ demoOtp: true, otpChannels: [] });
      await renderOtp('demo');

      expect(screen.getByText('Demo mode: no SMS is sent.')).toBeOnTheScreen();
    });
  });

  it('reads the login options from the API', async () => {
    routeApi(api, { '/v1/auth/options': { demoOtp: true, otpLogin: true, otpChannels: ['sms'], emailLogin: false } });

    await useSession.getState().loadAuthOptions();

    expect(useSession.getState()).toMatchObject({ demoOtp: true, apiOtp: true, otpChannels: ['sms'] });
  });

  it('treats an older API (no otpLogin) as demo-only', async () => {
    routeApi(api, { '/v1/auth/options': { demoOtp: true, demoStaff: true } });

    await useSession.getState().loadAuthOptions();

    expect(useSession.getState()).toMatchObject({ demoOtp: true, apiOtp: false, otpChannels: [] });
  });
});

describe('deleting the account', () => {
  beforeEach(() => {
    api.mockReset();
    useSession.setState({ status: 'ready', profile: makeProfile({ fullName: 'Asha Verma', phone: PHONE }) });
  });

  async function show() {
    await renderWithQuery(<AccountScreen {...screenProps(undefined, navigationStub())} />);
  }

  it('asks twice, then deletes and signs out', async () => {
    routeApi(api, {
      '/v1/my/courses': [],
      '/v1/batches': [],
      'DELETE /v1/me': { ok: true, keptPaymentRecords: false },
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    const first = alert.mock.calls[0]![2]!;
    expect(first.find(b => b.text === 'Cancel')!.style).toBe('cancel');
    first.find(b => b.text === 'Continue')!.onPress!();
    const second = alert.mock.calls[1]![2]!;
    expect(api).not.toHaveBeenCalledWith('/v1/me', { method: 'DELETE' });
    await act(async () => {
      second.find(b => b.text === 'Delete account')!.onPress!();
    });

    await waitFor(() => expect(useSession.getState().status).toBe('signedOut'));
    expect(api).toHaveBeenCalledWith('/v1/me', { method: 'DELETE' });
    expect(useSession.getState().signOutReason).toBe('Your account was deleted.');
    alert.mockRestore();
  });

  it("keeps the student signed in and says why when it fails", async () => {
    routeApi(api, {
      '/v1/my/courses': [],
      '/v1/batches': [],
      'DELETE /v1/me': new ApiError(503, 'ACCOUNTS_NOT_CONFIGURED', 'Accounts cannot be deleted right now.'),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await show();

    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    alert.mock.calls[0]![2]!.find(b => b.text === 'Continue')!.onPress!();
    await act(async () => {
      alert.mock.calls[1]![2]!.find(b => b.text === 'Delete account')!.onPress!();
    });

    await waitFor(() => expect(alert).toHaveBeenCalledTimes(3));
    expect(alert.mock.calls[2]![1]).toBe('Accounts cannot be deleted right now.');
    expect(useSession.getState().status).toBe('ready');
    alert.mockRestore();
  });
});

describe('isOlderVersion', () => {
  it('compares dotted versions as numbers', () => {
    expect(isOlderVersion('1.0', '1.1')).toBe(true);
    expect(isOlderVersion('1.2', '1.10')).toBe(true);
    expect(isOlderVersion('1.10', '1.2')).toBe(false);
    expect(isOlderVersion('1.0', '1')).toBe(false);
    expect(isOlderVersion('2.0', '1.9.9')).toBe(false);
  });
});
