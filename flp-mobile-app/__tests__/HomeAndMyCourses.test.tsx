import { fireEvent, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { HomeScreen } from '../src/screens/home/HomeScreen';
import { MyCoursesScreen } from '../src/screens/learning/MyCoursesScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { courseCard, liveClass, myCourse } from './helpers/data';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({ apiFetch: jest.fn() }));
const api = apiFetch as jest.Mock;

describe('HomeScreen', () => {
  it('greets the student and shows learning, live classes and courses', async () => {
    useSession.setState({ profile: makeProfile({ fullName: 'Asha Verma' }) });
    const navigation = navigationStub();
    routeApi(api, {
      '/v1/categories': [{ id: 'c1', name: 'Business Growth', slug: 'business' }],
      '/v1/my/courses': [myCourse()],
      '/v1/live-classes?scope=upcoming': [liveClass({ title: 'Reels workshop' })],
      '/v1/courses?page=1': { items: [courseCard({ title: 'Nutrition Basics', slug: 'nutrition-basics' })], page: 1, pageSize: 20, total: 1 },
    });
    await renderWithQuery(<HomeScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('Hi, Asha')).toBeOnTheScreen();
    expect(await screen.findByText('Reels workshop')).toBeOnTheScreen();
    expect(screen.getByText('Continue learning')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Nutrition Basics' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CourseDetail', { slug: 'nutrition-basics' });
  });
});

describe('MyCoursesScreen', () => {
  it('invites a student without courses to browse', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/my/courses': [] });
    await renderWithQuery(<MyCoursesScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Browse courses' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Courses', undefined);
  });

  it('lists purchased courses with progress and opens the player', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/my/courses': [myCourse()] });
    await renderWithQuery(<MyCoursesScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('25% complete')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Start Your Home Business' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CoursePlayer', { slug: 'start-your-home-business' });
  });
});
