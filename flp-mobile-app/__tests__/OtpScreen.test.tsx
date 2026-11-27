import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { supabase } from '../src/lib/supabase';
import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { getAccessToken } from '../src/lib/auth-token';
import { OtpScreen } from '../src/screens/auth/OtpScreen';
import { useSession } from '../src/state/session';

jest.mock('../src/lib/supabase', () => ({
  supabase: { auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn() } },
}));
jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const apiFetchMock = apiFetch as jest.Mock;

const auth = supabase.auth as unknown as { signInWithOtp: jest.Mock; verifyOtp: jest.Mock };
const PHONE = '+919876543210';

function renderOtp() {
  const props = {
    navigation: { navigate: jest.fn(), goBack: jest.fn() },
    route: { key: 'Otp', name: 'Otp', params: { phone: PHONE } },
  } as unknown as React.ComponentProps<typeof OtpScreen>;
  return render(<OtpScreen {...props} />);
}

describe('OtpScreen', () => {
  const refreshProfile = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    auth.signInWithOtp.mockReset().mockResolvedValue({ data: {}, error: null });
    auth.verifyOtp.mockReset();
    refreshProfile.mockReset().mockResolvedValue(undefined);
    useSession.setState({ refreshProfile, demoOtp: false });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps Resend OTP disabled for 30 seconds, then enables it', async () => {
    await renderOtp();

    expect(screen.getByRole('button', { name: 'Resend OTP' })).toBeDisabled();
    await act(async () => {
      jest.advanceTimersByTime(29_000);
    });
    expect(screen.getByRole('button', { name: 'Resend OTP' })).toBeDisabled();
    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(screen.getByRole('button', { name: 'Resend OTP' })).toBeEnabled();
  });

  it('resending sends a new OTP and restarts the wait', async () => {
    await renderOtp();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Resend OTP' }));

    await waitFor(() => expect(auth.signInWithOtp).toHaveBeenCalledWith({ phone: PHONE }));
    expect(screen.getByRole('button', { name: 'Resend OTP' })).toBeDisabled();
  });

  it('verifies the 6-digit code and then loads the profile', async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: null });
    await renderOtp();

    await fireEvent.changeText(screen.getByLabelText('OTP code'), '123456');
    await fireEvent.press(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() => expect(refreshProfile).toHaveBeenCalledTimes(1));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ phone: PHONE, token: '123456', type: 'sms' });
  });

  it('keeps Verify disabled until 6 digits are entered', async () => {
    await renderOtp();

    await fireEvent.changeText(screen.getByLabelText('OTP code'), '12345');

    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled();
  });

  it('shows an error for a wrong or expired code', async () => {
    auth.verifyOtp.mockResolvedValue({
      data: {},
      error: { message: 'Token has expired or is invalid' },
    });
    await renderOtp();

    await fireEvent.changeText(screen.getByLabelText('OTP code'), '000000');
    await fireEvent.press(screen.getByRole('button', { name: 'Verify' }));

    expect(await screen.findByText('Wrong or expired code. Please try again.')).toBeOnTheScreen();
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it('verifies by itself as soon as a pasted code fills the boxes', async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: null });
    await renderOtp();

    await fireEvent.changeText(screen.getByLabelText('OTP code'), 'Your FLP code is 654321');

    await waitFor(() => expect(refreshProfile).toHaveBeenCalledTimes(1));
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(auth.verifyOtp).toHaveBeenCalledWith({ phone: PHONE, token: '654321', type: 'sms' });
  });

  it('shows the number the code was sent to, formatted', async () => {
    await renderOtp();

    expect(screen.getByText(/\+91 98765 43210/)).toBeOnTheScreen();
  });

  describe('demo OTP login', () => {
    beforeEach(() => {
      apiFetchMock.mockReset();
      useSession.setState({ status: 'signedOut', profile: null, demoOtp: true });
    });

    it('logs in through the API with the code, stores the token, and asks for a name next', async () => {
      apiFetchMock.mockResolvedValue({
        accessToken: 'demo-token-1',
        tokenType: 'bearer',
        expiresIn: 2592000,
        profile: { id: 'u1', role: 'student', fullName: null, phone: PHONE, email: null, status: 'active' },
      });
      await renderOtp();
      expect(screen.getByText('Demo mode: no SMS is sent.')).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByLabelText('OTP code'), '123456');
      await fireEvent.press(screen.getByRole('button', { name: 'Verify' }));

      await waitFor(() => expect(useSession.getState().status).toBe('needsProfile'));
      expect(apiFetchMock).toHaveBeenCalledWith('/v1/auth/demo-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: PHONE, code: '123456' }),
      });
      expect(auth.verifyOtp).not.toHaveBeenCalled();
      expect(await getAccessToken()).toBe('demo-token-1');
    });

    it('shows the API message for a wrong code', async () => {
      apiFetchMock.mockRejectedValue(new ApiError(401, 'INVALID_OTP', 'Wrong code. Please try again.'));
      await renderOtp();

      await fireEvent.changeText(screen.getByLabelText('OTP code'), '000000');
      await fireEvent.press(screen.getByRole('button', { name: 'Verify' }));

      expect(await screen.findByText('Wrong code. Please try again.')).toBeOnTheScreen();
      expect(useSession.getState().status).toBe('signedOut');
    });

    it('resending does not send an SMS', async () => {
      await renderOtp();
      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });

      await fireEvent.press(screen.getByRole('button', { name: 'Resend OTP' }));

      expect(auth.signInWithOtp).not.toHaveBeenCalled();
    });
  });
});
