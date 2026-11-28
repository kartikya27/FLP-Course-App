import { fireEvent, screen } from '@testing-library/react-native';
import { APP_VERSION } from '../src/config/app';
import { AboutScreen } from '../src/screens/account/AboutScreen';
import { HelpScreen } from '../src/screens/account/HelpScreen';
import { navigationStub, renderWithQuery, screenProps } from './helpers/api';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
jest.mock('../src/lib/supabase', () => ({ supabase: { auth: {} } }));

describe('HelpScreen', () => {
  it('opens an answer when its question is tapped', async () => {
    await renderWithQuery(<HelpScreen {...screenProps(undefined, navigationStub())} />);

    const question = screen.getByRole('button', { name: 'How do I join a live class?' });
    expect(screen.queryByText(/Join button/)).toBeNull();
    await fireEvent.press(question);

    expect(screen.getByText(/Join button/)).toBeOnTheScreen();
  });

  it('sends the student to their teacher or the course Q&A', async () => {
    const navigation = navigationStub();
    await renderWithQuery(<HelpScreen {...screenProps(undefined, navigation)} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Message your teacher' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Ask in Course Q&A' }));

    expect(navigation.navigate).toHaveBeenCalledWith('Tabs', { screen: 'Batches' });
    expect(navigation.navigate).toHaveBeenCalledWith('DoubtsHome');
  });
});

describe('AboutScreen', () => {
  it('shows the brand and the version', async () => {
    await renderWithQuery(<AboutScreen {...screenProps(undefined, navigationStub())} />);

    expect(screen.getByLabelText('FLP Worldwides')).toBeOnTheScreen();
    expect(screen.getByText(`Version ${APP_VERSION}`)).toBeOnTheScreen();
  });
});
