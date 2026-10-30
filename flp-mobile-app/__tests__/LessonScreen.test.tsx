import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { LessonDetail } from '../src/api/types';
import { apiFetch } from '../src/lib/api';
import { LessonScreen } from '../src/screens/learning/LessonScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';

jest.mock('../src/lib/api', () => ({ apiFetch: jest.fn() }));
const api = apiFetch as jest.Mock;

const base: LessonDetail = {
  id: 'l3',
  title: 'Pricing basics',
  type: 'text',
  body: 'Start from your costs.',
  durationSeconds: null,
  isFreePreview: false,
  courseId: 'course-1',
  courseSlug: 'start-your-home-business',
  courseTitle: 'Start Your Home Business',
  sectionTitle: 'Foundations',
  prevLessonId: 'l2',
  nextLessonId: 'l4',
  positionSeconds: 0,
  isCompleted: false,
};

describe('LessonScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
  });

  it('shows a text lesson and marks it complete', async () => {
    let progressBody = '';
    routeApi(api, {
      '/v1/lessons/l3': base,
      'PUT /v1/lessons/l3/progress': (init?: RequestInit) => {
        progressBody = init!.body as string;
        return { positionSeconds: 0, isCompleted: true };
      },
    });
    await renderWithQuery(<LessonScreen {...screenProps({ lessonId: 'l3' }, navigation)} />);

    expect(await screen.findByText('Start from your costs.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Mark as complete' }));

    await waitFor(() => expect(JSON.parse(progressBody)).toEqual({ positionSeconds: 0, completed: true }));
  });

  it('plays a video lesson from its playback URL', async () => {
    routeApi(api, {
      '/v1/lessons/l2': { ...base, id: 'l2', type: 'video', title: 'Choosing what to sell', body: null, durationSeconds: 720 },
      '/v1/lessons/l2/playback': { url: 'https://example.test/v.m3u8', expiresAt: '2026-10-29T20:00:00.000Z' },
    });
    await renderWithQuery(<LessonScreen {...screenProps({ lessonId: 'l2' }, navigation)} />);

    expect(await screen.findByLabelText('Video player')).toBeOnTheScreen();
    expect(screen.getByText('Choosing what to sell')).toBeOnTheScreen();
  });

  it('moves to the next lesson', async () => {
    routeApi(api, { '/v1/lessons/l3': base });
    await renderWithQuery(<LessonScreen {...screenProps({ lessonId: 'l3' }, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Next lesson' }));

    expect(navigation.replace).toHaveBeenCalledWith('Lesson', { lessonId: 'l4' });
  });

  it('opens Ask a doubt about this lesson', async () => {
    routeApi(api, { '/v1/lessons/l3': base });
    await renderWithQuery(<LessonScreen {...screenProps({ lessonId: 'l3' }, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Ask a doubt' }));

    expect(navigation.navigate).toHaveBeenCalledWith('AskDoubt', {
      courseId: 'course-1',
      courseTitle: 'Start Your Home Business',
      lessonId: 'l3',
      lessonTitle: 'Pricing basics',
    });
  });
});
