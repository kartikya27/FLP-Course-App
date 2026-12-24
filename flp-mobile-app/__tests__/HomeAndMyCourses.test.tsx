import { fireEvent, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { HomeScreen } from '../src/screens/home/HomeScreen';
import { MyCoursesScreen } from '../src/screens/learning/MyCoursesScreen';
import { useSession } from '../src/state/session';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { batch, courseCard, liveClass, myCourse } from './helpers/data';
import { makeProfile } from './helpers/profile';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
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
      '/v1/batches': [batch()],
    });
    await renderWithQuery(<HomeScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('Hi, Asha')).toBeOnTheScreen();
    expect(screen.getByLabelText('FLP Worldwides')).toBeOnTheScreen();
    expect(await screen.findByText('Reels workshop')).toBeOnTheScreen();
    expect(screen.getByText('Continue learning')).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Nutrition Basics' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CourseDetail', { slug: 'nutrition-basics' });
  });

  it('puts the batch class that is live now at the top, with a Join button', async () => {
    useSession.setState({ profile: makeProfile({ fullName: 'Asha Verma' }) });
    const navigation = navigationStub();
    routeApi(api, {
      '/v1/categories': [],
      '/v1/my/courses': [],
      '/v1/live-classes?scope=upcoming': [],
      '/v1/courses?page=1': { items: [], page: 1, pageSize: 20, total: 0 },
      '/v1/batches': [batch()],
    });
    await renderWithQuery(<HomeScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('Class 2: Pricing your product')).toBeOnTheScreen();
    expect(screen.getByText('2 new messages from Meera Kapoor')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Join class' }));

    expect(navigation.navigate).toHaveBeenCalledWith('LiveClass', { id: 'live-2' });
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

  it('filters to completed courses', async () => {
    const navigation = navigationStub();
    routeApi(api, {
      '/v1/my/courses': [
        myCourse(),
        myCourse({
          course: courseCard({ id: 'course-2', slug: 'nutrition', title: 'Nutrition Basics', isEnrolled: true }),
          progress: { completedLessons: 4, totalLessons: 4 },
          nextLessonId: null,
        }),
      ],
    });
    await renderWithQuery(<MyCoursesScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('Nutrition Basics')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('tab', { name: 'Completed' }));

    expect(screen.queryByText('Start Your Home Business')).toBeNull();
    expect(screen.getByText('Nutrition Basics')).toBeOnTheScreen();
  });

  it('resumes the next lesson straight from the card', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/my/courses': [myCourse()] });
    await renderWithQuery(<MyCoursesScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Resume Start Your Home Business' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Lesson', { lessonId: 'l2' });
  });
});
