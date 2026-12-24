import { NavigationContainer } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { MainTabs } from '../src/navigation/MainTabs';
import { MyLearningScreen } from '../src/screens/learning/MyLearningScreen';
import { TeachingScreen } from '../src/screens/teaching/TeachingScreen';
import { useSession } from '../src/state/session';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/supabase', () => ({ supabase: { auth: {} } }));
jest.mock('../src/lib/api', () => ({ apiFetch: jest.fn() }));

const mockFetch = apiFetch as jest.Mock;
const course = {
  id: 'c1',
  title: 'NEET Biology',
  slug: 'neet-biology',
  shortDescription: null,
  thumbnailUrl: null,
  instructorName: 'Dr. Rao',
};

let client: QueryClient;

function renderScreen(ui: React.ReactElement) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NavigationContainer>{ui}</NavigationContainer>
    </QueryClientProvider>,
  );
}

describe('course lists', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    useSession.setState({ status: 'ready', profile: makeProfile() });
  });

  afterEach(() => client.clear());

  it('shows the courses a student has', async () => {
    mockFetch.mockResolvedValue({ items: [{ ...course, expiresAt: null }] });

    await renderScreen(<MyLearningScreen />);

    expect(await screen.findByText('NEET Biology')).toBeOnTheScreen();
    expect(screen.getByText('By Dr. Rao')).toBeOnTheScreen();
    expect(mockFetch).toHaveBeenCalledWith('/v1/my/courses');
  });

  it('says so when there are none', async () => {
    mockFetch.mockResolvedValue({ items: [] });

    await renderScreen(<MyLearningScreen />);

    expect(await screen.findByText(/will appear here/)).toBeOnTheScreen();
  });

  it('offers a retry when loading fails', async () => {
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    await renderScreen(<MyLearningScreen />);
    const retry = await screen.findByRole('button', { name: 'Try again' });

    mockFetch.mockResolvedValue({ items: [{ ...course, expiresAt: null }] });
    await fireEvent.press(retry);

    expect(await screen.findByText('NEET Biology')).toBeOnTheScreen();
  });

  it('shows a teacher their courses with the number of students', async () => {
    useSession.setState({ profile: makeProfile({ role: 'teacher' }) });
    mockFetch.mockResolvedValue({ items: [{ ...course, status: 'draft', studentsCount: 1 }] });

    await renderScreen(<TeachingScreen />);

    expect(await screen.findByText('1 student · Not published yet')).toBeOnTheScreen();
    expect(mockFetch).toHaveBeenCalledWith('/v1/teaching/courses');
  });

  it('has the Teaching tab for teachers only', async () => {
    mockFetch.mockResolvedValue({ items: [] });
    const student = await renderScreen(<MainTabs />);
    expect(screen.queryByRole('button', { name: /Teaching/ })).toBeNull();
    await student.unmount();

    useSession.setState({ profile: makeProfile({ role: 'teacher' }) });
    await renderScreen(<MainTabs />);
    expect(screen.getByRole('button', { name: /Teaching/ })).toBeOnTheScreen();
  });
});
