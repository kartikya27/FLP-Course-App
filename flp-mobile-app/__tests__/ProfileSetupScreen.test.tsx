import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { ProfileSetupScreen } from '../src/screens/auth/ProfileSetupScreen';
import { useSession } from '../src/state/session';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));

const apiFetchMock = apiFetch as jest.Mock;

describe('ProfileSetupScreen', () => {
  beforeEach(() => {
    apiFetchMock.mockReset();
    useSession.setState({
      status: 'needsProfile',
      profile: makeProfile({ fullName: null }),
    });
  });

  it('requires a name of at least 2 characters', async () => {
    await render(<ProfileSetupScreen />);

    await fireEvent.changeText(screen.getByLabelText('Full name'), ' A ');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByText('Enter your full name')).toBeOnTheScreen();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', async () => {
    await render(<ProfileSetupScreen />);

    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Asha Verma');
    await fireEvent.changeText(screen.getByLabelText('Email (optional)'), 'asha@');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    expect(screen.getByText('Enter a valid email or leave it empty')).toBeOnTheScreen();
    expect(apiFetchMock).not.toHaveBeenCalled();
  });

  it('saves the trimmed name and moves to ready', async () => {
    apiFetchMock.mockResolvedValue(makeProfile({ fullName: 'Asha Verma' }));
    await render(<ProfileSetupScreen />);

    await fireEvent.changeText(screen.getByLabelText('Full name'), '  Asha Verma  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(useSession.getState().status).toBe('ready'));
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/me', {
      method: 'PATCH',
      body: JSON.stringify({ fullName: 'Asha Verma', email: null }),
    });
  });

  it('lets the student go back and use another number', async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    useSession.setState({ signOut });
    await render(<ProfileSetupScreen />);

    expect(screen.getByText(/\+91 98765 43210/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Use another number' }));

    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('saves from the keyboard on the last field', async () => {
    apiFetchMock.mockResolvedValue(makeProfile({ fullName: 'Asha Verma', email: 'asha@example.com' }));
    await render(<ProfileSetupScreen />);

    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Asha Verma');
    await fireEvent.changeText(screen.getByLabelText('Email (optional)'), 'asha@example.com');
    await fireEvent(screen.getByLabelText('Email (optional)'), 'submitEditing');

    await waitFor(() => expect(useSession.getState().status).toBe('ready'));
  });
});
