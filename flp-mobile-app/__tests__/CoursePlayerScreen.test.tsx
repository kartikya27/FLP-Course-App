import { fireEvent, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { CoursePlayerScreen } from '../src/screens/learning/CoursePlayerScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { courseDetail, enrolledDetail } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;
const SLUG = 'start-your-home-business';

describe('CoursePlayerScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
  });

  async function show(detail = enrolledDetail()) {
    routeApi(api, { [`/v1/courses/${SLUG}`]: detail });
    await renderWithQuery(<CoursePlayerScreen {...screenProps({ slug: SLUG }, navigation)} />);
  }

  it('shows progress and resumes at the next unfinished lesson', async () => {
    await show();

    expect(await screen.findByText('25%')).toBeOnTheScreen();
    expect(screen.getByText('1 of 4 lessons done')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Resume' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Lesson', { lessonId: 'l2' });
  });

  it('shows how far each section has got', async () => {
    await show();

    expect(await screen.findByText('1/2')).toBeOnTheScreen();
    expect(screen.getByText('0/2')).toBeOnTheScreen();
  });

  it('opens the course Q&A', async () => {
    await show();

    await fireEvent.press(await screen.findByRole('button', { name: 'Course Q&A' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CourseDoubts', {
      courseId: 'course-1',
      courseTitle: 'Start Your Home Business',
    });
  });

  it('celebrates a finished course', async () => {
    const done = enrolledDetail();
    done.progress = { completedLessons: 4, totalLessons: 4 };
    done.sections = done.sections.map(s => ({ ...s, lessons: s.lessons.map(l => ({ ...l, isCompleted: true })) }));
    await show(done);

    expect(await screen.findByText('Course completed')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Watch again' }));
    expect(navigation.navigate).toHaveBeenCalledWith('Lesson', { lessonId: 'l1' });
  });

  it('sends a student without the course to its page', async () => {
    await show(courseDetail());

    await fireEvent.press(await screen.findByRole('button', { name: 'View course' }));

    expect(navigation.replace).toHaveBeenCalledWith('CourseDetail', { slug: SLUG });
  });
});
