import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { VideoPlayer } from '../src/ui/VideoPlayer';

// Seeks the player asked for (recorded by the react-native-video mock in jest.setup.js).
const seeks: number[] = jest.requireMock('react-native-video').seeks;
const video = () => screen.getByLabelText('Video player');
const load = (duration: number) => act(() => video().props.onLoad({ duration }));
const playTo = (currentTime: number) => act(() => video().props.onProgress({ currentTime, seekableDuration: 0 }));

describe('VideoPlayer', () => {
  beforeEach(() => {
    seeks.length = 0;
  });

  it('plays and pauses, and changes speed up to 2x at most', async () => {
    await render(<VideoPlayer uri="https://stream/x.m3u8" title="Pricing basics" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeOnTheScreen();

    const speed = (rate: string) => screen.getByRole('button', { name: `Playback speed ${rate}. Tap to change.` });
    await fireEvent.press(speed('1x'));
    await fireEvent.press(speed('1.25x'));
    await fireEvent.press(speed('1.5x'));
    expect(video().props.rate).toBe(2);
    // After 2x it goes back to normal speed: nothing faster is offered.
    await fireEvent.press(speed('2x'));
    expect(speed('1x')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back 10 seconds' })).toBeOnTheScreen();
  });

  it('does not let the student skip past what they have watched', async () => {
    await render(<VideoPlayer uri="https://stream/x.m3u8" watchedSeconds={30} />);
    await load(600);
    await playTo(25);

    await fireEvent.press(screen.getByRole('button', { name: 'Forward 10 seconds' }));

    expect(seeks).toEqual([30]);
    expect(screen.getByText("You can't skip ahead. Keep watching to unlock the rest.")).toBeOnTheScreen();
  });

  it('lets the student go back and replay', async () => {
    await render(<VideoPlayer uri="https://stream/x.m3u8" watchedSeconds={30} />);
    await load(600);
    await playTo(25);

    await fireEvent.press(screen.getByRole('button', { name: 'Back 10 seconds' }));

    expect(seeks).toEqual([15]);
  });

  it('opens ahead as the video plays', async () => {
    await render(<VideoPlayer uri="https://stream/x.m3u8" watchedSeconds={0} />);
    await load(600);
    await playTo(120);
    await playTo(60); // went back to rewatch

    await fireEvent.press(screen.getByRole('button', { name: 'Forward 10 seconds' }));

    expect(seeks).toEqual([70]);
  });

  it('seeks freely in a finished lesson', async () => {
    await render(<VideoPlayer uri="https://stream/x.m3u8" />);
    await load(600);

    await fireEvent.press(screen.getByRole('button', { name: 'Forward 10 seconds' }));

    expect(seeks).toEqual([10]);
  });

  it('reports the end of the video', async () => {
    const onEnd = jest.fn();
    await render(<VideoPlayer uri="https://stream/x.m3u8" watchedSeconds={0} onEnd={onEnd} />);
    await load(600);

    await act(() => video().props.onEnd());

    expect(onEnd).toHaveBeenCalledWith(600);
  });

  it('says so when a video cannot be played, and retries', async () => {
    const onError = jest.fn();
    await render(<VideoPlayer uri="https://stream/x.m3u8" onError={onError} />);

    await act(() => video().props.onError());

    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByText("This video couldn't be played. Check your connection and try again.")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.queryByText("This video couldn't be played. Check your connection and try again.")).toBeNull();
  });
});
