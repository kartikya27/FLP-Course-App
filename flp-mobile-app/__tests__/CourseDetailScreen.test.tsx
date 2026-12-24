import { fireEvent, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { CourseDetailScreen } from '../src/screens/courses/CourseDetailScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { courseDetail, enrolledDetail } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;
const SLUG = 'start-your-home-business';

describe('CourseDetailScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
  });

  async function show(detail = courseDetail()) {
    routeApi(api, { [`/v1/courses/${SLUG}`]: detail });
    await renderWithQuery(<CourseDetailScreen {...screenProps({ slug: SLUG }, navigation)} />);
    await screen.findByText('Start Your Home Business');
  }

  it('offers to buy a paid course at its price', async () => {
    await show();

    expect(screen.getByText('₹1,999')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Buy now' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Checkout', {
      kind: 'course',
      courseId: 'course-1',
      slug: SLUG,
      title: 'Start Your Home Business',
      pricePaise: 199900,
    });
  });

  it('offers a free course as free enrolment', async () => {
    await show(courseDetail({ pricePaise: 0 }));

    expect(screen.getByRole('button', { name: 'Enroll for free' })).toBeOnTheScreen();
  });

  it('shows the curriculum, and opens a free preview', async () => {
    await show();

    expect(screen.getByText('Foundations')).toBeOnTheScreen();
    expect(screen.getByText('Pricing basics')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Welcome/ }));

    expect(navigation.navigate).toHaveBeenCalledWith('Lesson', { lessonId: 'l1' });
  });

  it('explains a locked lesson instead of opening it', async () => {
    await show();

    await fireEvent.press(screen.getByRole('button', { name: /Choosing what to sell/ }));

    expect(screen.getByText('Buy the course to unlock this lesson.')).toBeOnTheScreen();
    expect(navigation.navigate).not.toHaveBeenCalledWith('Lesson', expect.anything());
  });

  it('lets an enrolled student continue, with progress', async () => {
    await show(enrolledDetail());

    expect(screen.getByText('1 of 4 lessons completed')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Buy now' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue learning' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CoursePlayer', { slug: SLUG });
  });

  it('shows a retry when the course fails to load', async () => {
    routeApi(api, { [`/v1/courses/${SLUG}`]: new Error('offline') });
    await renderWithQuery(<CourseDetailScreen {...screenProps({ slug: SLUG }, navigation)} />);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });

  it('shows the teacher, what is included, and folds a section away', async () => {
    await show();

    expect(screen.getByText('Meera Kapoor')).toBeOnTheScreen();
    expect(screen.getByText('4 lessons')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Daily habits/ }));

    expect(screen.queryByText('Pricing basics')).toBeNull();
    expect(screen.getByText('Welcome')).toBeOnTheScreen();
  });

  it('marks free previews for a student who has not bought the course', async () => {
    await show();

    expect(screen.getByText('FREE PREVIEW')).toBeOnTheScreen();
  });
});
