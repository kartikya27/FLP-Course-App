import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { DoubtScreen } from '../src/screens/doubts/DoubtScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { doubtDetail } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

describe('DoubtScreen', () => {
  it('shows the question, replies, and the FLP team badge', async () => {
    routeApi(api, { '/v1/doubts/d1': doubtDetail() });
    await renderWithQuery(<DoubtScreen {...screenProps({ id: 'd1', courseId: 'course-1' }, navigationStub())} />);

    expect(await screen.findByText('How do I start?')).toBeOnTheScreen();
    expect(screen.getByText('Start with lesson two.')).toBeOnTheScreen();
    expect(screen.getByText('FLP TEAM')).toBeOnTheScreen();
    expect(screen.getByText('ANSWERED')).toBeOnTheScreen();
  });

  it('posts a reply', async () => {
    let body = '';
    routeApi(api, {
      '/v1/doubts/d1': doubtDetail(),
      'POST /v1/doubts/d1/replies': (init?: RequestInit) => {
        body = init!.body as string;
        return { id: 'r3', body: 'Thanks!', author: { displayName: 'Asha V.', isStaff: false }, isMine: true, createdAt: '2026-10-29T11:00:00.000Z' };
      },
    });
    await renderWithQuery(<DoubtScreen {...screenProps({ id: 'd1', courseId: 'course-1' }, navigationStub())} />);

    await fireEvent.changeText(await screen.findByLabelText('Write a reply'), 'Thanks!');
    await fireEvent.press(screen.getByRole('button', { name: 'Send reply' }));

    await waitFor(() => expect(JSON.parse(body)).toEqual({ body: 'Thanks!' }));
  });
});
