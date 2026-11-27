import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { apiFetch } from '../src/lib/api';
import { BatchScreen } from '../src/screens/batches/BatchScreen';
import { BatchesScreen } from '../src/screens/batches/BatchesScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { batch, batchMessage } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

beforeEach(() => {
  api.mockReset();
});

const bodyOf = (method: string, path: string) => {
  const call = api.mock.calls.find(([p, init]) => p === path && (init?.method ?? 'GET') === method);
  return call ? JSON.parse(call[1].body) : undefined;
};

describe('BatchesScreen', () => {
  it('lists the student’s batches with new messages and the next class', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/batches': [batch()] });
    await renderWithQuery(<BatchesScreen {...screenProps(undefined, navigation)} />);

    expect(await screen.findByText('Home Business — Evening Batch')).toBeOnTheScreen();
    expect(screen.getByText('2 new')).toBeOnTheScreen();
    expect(screen.getByText(/Class 2: Pricing your product/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Home Business — Evening Batch/ }));

    expect(navigation.navigate).toHaveBeenCalledWith('Batch', { id: 'batch-1', name: 'Home Business — Evening Batch' });
  });

  it('keeps course Q&A one tap away', async () => {
    const navigation = navigationStub();
    routeApi(api, { '/v1/batches': [] });
    await renderWithQuery(<BatchesScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(await screen.findByRole('button', { name: /Course Q&A/ }));

    expect(navigation.navigate).toHaveBeenCalledWith('DoubtsHome');
  });
});

describe('BatchScreen chat', () => {
  const routes = {
    '/v1/batches/batch-1': { ...batch(), sessions: [] },
    '/v1/batches/batch-1/messages': [
      batchMessage(),
      batchMessage({ id: 'm2', kind: 'to_teacher', body: 'How do I price?', mine: true, isPrivate: true, sender: { name: 'You', isTeacher: false } }),
      batchMessage({
        id: 'm3',
        kind: 'to_student',
        body: 'Start from your costs',
        isPrivate: true,
        replyTo: { id: 'm2', body: 'How do I price?', senderName: 'You' },
      }),
    ],
    'POST /v1/batches/batch-1/read': { ok: true },
    'POST /v1/batches/batch-1/messages': batchMessage({ id: 'm4', kind: 'to_teacher', mine: true, isPrivate: true }),
  };

  it('shows announcements and the teacher’s private reply, and says who can read what', async () => {
    routeApi(api, routes);
    await renderWithQuery(<BatchScreen {...screenProps({ id: 'batch-1', name: 'Evening Batch' })} />);

    expect(await screen.findByText(/Week 1 notes/)).toBeOnTheScreen();
    expect(screen.getByText('Start from your costs')).toBeOnTheScreen();
    expect(screen.getByText('Only you can see this')).toBeOnTheScreen();
    expect(screen.getByText('Only your teacher sees your messages')).toBeOnTheScreen();
    await waitFor(() => expect(api).toHaveBeenCalledWith('/v1/batches/batch-1/read', { method: 'POST' }));
  });

  it('sends a message to the teacher', async () => {
    routeApi(api, routes);
    await renderWithQuery(<BatchScreen {...screenProps({ id: 'batch-1', name: 'Evening Batch' })} />);

    await fireEvent.changeText(await screen.findByLabelText('Message your teacher'), 'Can you share the slides?');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(bodyOf('POST', '/v1/batches/batch-1/messages')).toEqual({ body: 'Can you share the slides?' }));
  });

  it('replies to a teacher message', async () => {
    routeApi(api, routes);
    await renderWithQuery(<BatchScreen {...screenProps({ id: 'batch-1', name: 'Evening Batch' })} />);

    await fireEvent.press((await screen.findAllByRole('button', { name: 'Reply to Meera Kapoor' }))[0]!);
    await fireEvent.changeText(screen.getByLabelText('Message your teacher'), 'Thank you!');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(bodyOf('POST', '/v1/batches/batch-1/messages')).toEqual({ body: 'Thank you!', replyToId: 'm1' }));
  });
});
