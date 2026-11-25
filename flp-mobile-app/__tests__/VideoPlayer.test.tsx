import { fireEvent, render, screen } from '@testing-library/react-native';
import { VideoPlayer } from '../src/ui/VideoPlayer';

describe('VideoPlayer', () => {
  it('plays and pauses, and changes speed', async () => {
    await render(<VideoPlayer uri="https://stream/x.m3u8" title="Pricing basics" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Playback speed 1x' }));
    expect(screen.getByRole('button', { name: 'Playback speed 1.25x' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back 10 seconds' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Forward 10 seconds' })).toBeOnTheScreen();
  });
});
