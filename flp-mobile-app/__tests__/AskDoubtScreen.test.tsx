import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { apiFetch } from '../src/lib/api';
import { AskDoubtScreen } from '../src/screens/doubts/AskDoubtScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;
const params = { courseId: 'course-1', courseTitle: 'Start Your Home Business', lessonId: 'l2', lessonTitle: 'Choosing what to sell' };

describe('AskDoubtScreen', () => {
  let navigation: ReturnType<typeof navigationStub>;

  beforeEach(() => {
    navigation = navigationStub();
    api.mockReset();
  });

  it('checks the title and details before posting', async () => {
    await renderWithQuery(<AskDoubtScreen {...screenProps(params, navigation)} />);

    await fireEvent.changeText(screen.getByLabelText('Title'), 'Hi');
    await fireEvent.changeText(screen.getByLabelText('Details'), 'Help');
    await fireEvent.press(screen.getByRole('button', { name: 'Post doubt' }));

    expect(screen.getByText('Use at least 5 characters')).toBeOnTheScreen();
    expect(screen.getByText('Use at least 10 characters')).toBeOnTheScreen();
    expect(api).not.toHaveBeenCalled();
  });

  it('posts the doubt about the lesson and goes back', async () => {
    let body = '';
    routeApi(api, {
      'POST /v1/courses/course-1/doubts': (init?: RequestInit) => {
        body = init!.body as string;
        return { id: 'd1' };
      },
    });
    await renderWithQuery(<AskDoubtScreen {...screenProps(params, navigation)} />);
    expect(screen.getByText('About: Choosing what to sell')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Title'), '  How do I price?  ');
    await fireEvent.changeText(screen.getByLabelText('Details'), 'I do not know where to start with pricing.');
    await fireEvent.press(screen.getByRole('button', { name: 'Post doubt' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(JSON.parse(body)).toEqual({
      title: 'How do I price?',
      body: 'I do not know where to start with pricing.',
      lessonId: 'l2',
    });
  });

  it('asks before throwing away a half-written doubt', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithQuery(<AskDoubtScreen {...screenProps(params, navigation)} />);

    expect(navigation.emit('beforeRemove')).toBe(false);
    await fireEvent.changeText(screen.getByLabelText('Details'), 'Half a thought');
    expect(navigation.emit('beforeRemove')).toBe(true);
    expect(alert.mock.calls[0]![0]).toBe('Discard this doubt?');
    alert.mockRestore();
  });

  it('does not ask after the doubt is posted', async () => {
    routeApi(api, { 'POST /v1/courses/course-1/doubts': { id: 'd1' } });
    await renderWithQuery(<AskDoubtScreen {...screenProps(params, navigation)} />);

    await fireEvent.changeText(screen.getByLabelText('Title'), 'How do I price?');
    await fireEvent.changeText(screen.getByLabelText('Details'), 'I do not know where to start with pricing.');
    await fireEvent.press(screen.getByRole('button', { name: 'Post doubt' }));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(navigation.emit('beforeRemove')).toBe(false);
  });
});
