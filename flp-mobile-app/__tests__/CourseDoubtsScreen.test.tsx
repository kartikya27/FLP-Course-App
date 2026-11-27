import { fireEvent, screen } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { CourseDoubtsScreen } from '../src/screens/doubts/CourseDoubtsScreen';
import { DoubtsHomeScreen } from '../src/screens/doubts/DoubtsHomeScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { doubtDetail, myCourse } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;
const params = { courseId: 'course-1', courseTitle: 'Start Your Home Business' };

describe('CourseDoubtsScreen', () => {
  it('lists doubts, filters to mine, and opens one', async () => {
    const navigation = navigationStub();
    routeApi(api, {
      '/v1/courses/course-1/doubts?filter=all': {
        items: [doubtDetail({ isMine: false, author: { displayName: 'Ravi', isStaff: false } })],
      },
      '/v1/courses/course-1/doubts?filter=mine': { items: [] },
    });
    await renderWithQuery(<CourseDoubtsScreen {...screenProps(params, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: /How do I start\?/ }));
    expect(navigation.navigate).toHaveBeenCalledWith('Doubt', { id: 'd1', courseId: 'course-1' });

    await fireEvent.press(screen.getByRole('tab', { name: 'My doubts' }));
    expect(await screen.findByText("You haven't asked anything yet")).toBeOnTheScreen();
  });

  it('opens the ask form for this course', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/courses/course-1/doubts?filter=all': { items: [] } });
    await renderWithQuery(<CourseDoubtsScreen {...screenProps(params, navigation)} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Ask a doubt' }));

    expect(navigation.navigate).toHaveBeenCalledWith('AskDoubt', params);
  });
});

describe('DoubtsHomeScreen', () => {
  it('starts from the student’s courses', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/my/courses': [myCourse()] });
    await renderWithQuery(<DoubtsHomeScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Start Your Home Business Q&A' }));

    expect(navigation.navigate).toHaveBeenCalledWith('CourseDoubts', params);
  });
});
