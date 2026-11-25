import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { RootNavigator } from '../src/navigation/RootNavigator';
import { useSession, type SessionStatus } from '../src/state/session';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(async (path: string) => {
    if (path.startsWith('/v1/courses')) return { items: [], page: 1, pageSize: 20, total: 0 };
    return [];
  }),
}));

function renderWithStatus(status: SessionStatus) {
  useSession.setState({
    status,
    profile: status === 'loading' || status === 'signedOut' || status === 'unavailable' ? null : makeProfile(),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <NavigationContainer>
        <RootNavigator />
      </NavigationContainer>
    </QueryClientProvider>,
  );
}

describe('RootNavigator', () => {
  it('shows a loading indicator while the session loads', async () => {
    await renderWithStatus('loading');

    expect(screen.getByLabelText('Loading')).toBeOnTheScreen();
  });

  it('shows the phone screen when signed out', async () => {
    await renderWithStatus('signedOut');

    expect(await screen.findByText('Enter your mobile number')).toBeOnTheScreen();
  });

  it('asks for a name when the profile is incomplete', async () => {
    await renderWithStatus('needsProfile');

    expect(await screen.findByText('Tell us your name')).toBeOnTheScreen();
  });

  it('shows the blocked screen for a blocked account', async () => {
    await renderWithStatus('blocked');

    expect(await screen.findByText('Your account is blocked')).toBeOnTheScreen();
  });

  it('shows Home with the five tabs when ready', async () => {
    await renderWithStatus('ready');

    expect(await screen.findByText('Hi, Asha')).toBeOnTheScreen();
    for (const tab of ['Home', 'My Courses', 'Live', 'Batches', 'Account']) {
      expect(screen.getByRole('button', { name: new RegExp(tab) })).toBeOnTheScreen();
    }
  });

  it('shows a retry screen when FLP cannot be reached', async () => {
    const refreshProfile = jest.fn().mockResolvedValue(undefined);
    useSession.setState({ refreshProfile });
    await renderWithStatus('unavailable');

    expect(await screen.findByText("Can't reach FLP right now")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(refreshProfile).toHaveBeenCalledTimes(1);
  });
});
