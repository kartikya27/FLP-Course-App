import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { CoursesScreen } from '../src/screens/courses/CoursesScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { courseCard } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

const page = (items: ReturnType<typeof courseCard>[]) => ({ items, page: 1, pageSize: 20, total: items.length });

describe('CoursesScreen', () => {
  beforeEach(() => {
    api.mockReset();
    routeApi(api, {
      '/v1/categories': [
        { id: 'c1', name: 'Business Growth', slug: 'business' },
        { id: 'c2', name: 'Wellness', slug: 'wellness' },
      ],
      '/v1/courses?page=1': page([
        courseCard(),
        courseCard({ id: 'course-2', slug: 'nutrition', title: 'Nutrition Basics' }),
      ]),
      '/v1/courses?page=1&category=wellness': page([]),
      '/v1/courses?page=1&search=pricing': page([courseCard({ title: 'Pricing for Profit', slug: 'pricing' })]),
    });
  });

  it('lists courses with a count and opens one', async () => {
    const navigation = navigationStub();
    await renderWithQuery(<CoursesScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('2 courses')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Nutrition Basics' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CourseDetail', { slug: 'nutrition' });
  });

  it('searches as the student types, and clears the search', async () => {
    jest.useFakeTimers();
    try {
      await renderWithQuery(<CoursesScreen {...screenProps(undefined, navigationStub())} />);
      await screen.findByText('2 courses');

      await fireEvent.changeText(screen.getByLabelText('Search courses'), 'pricing');
      await act(async () => {
        jest.advanceTimersByTime(350);
      });
      expect(await screen.findByText('Pricing for Profit')).toBeOnTheScreen();
      expect(api).toHaveBeenCalledWith('/v1/courses?page=1&search=pricing');

      await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByLabelText('Search courses').props.value).toBe('');
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows an empty category with a way back to all courses', async () => {
    await renderWithQuery(<CoursesScreen {...screenProps({ category: 'wellness' }, navigationStub())} />);

    expect(await screen.findByText('No courses found')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Show all courses' }));

    await waitFor(() => expect(screen.getByText('2 courses')).toBeOnTheScreen());
  });

  it('offers a retry when courses fail to load', async () => {
    routeApi(api, { '/v1/categories': [], '/v1/courses?page=1': new Error('offline') });
    await renderWithQuery(<CoursesScreen {...screenProps(undefined, navigationStub())} />);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeOnTheScreen();
  });
});
