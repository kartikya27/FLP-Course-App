import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import {
  AnimatedSplash,
  SPLASH_EXIT_MS,
  SPLASH_INTRO_MS,
  SPLASH_REDUCED_MS,
} from '../src/brand/AnimatedSplash';

const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('shows the FLP Worldwide logo', async () => {
  await render(<AnimatedSplash ready={false} onFinish={jest.fn()} />);

  expect(screen.getByLabelText('FLP Worldwide')).toBeOnTheScreen();
});

test('plays the whole intro before handing over, even when the app is ready at once', async () => {
  const onFinish = jest.fn();
  await render(<AnimatedSplash ready onFinish={onFinish} />);

  await advance(SPLASH_INTRO_MS - 100);
  expect(onFinish).not.toHaveBeenCalled();

  await advance(100);
  await advance(SPLASH_EXIT_MS);
  expect(onFinish).toHaveBeenCalledTimes(1);
});

test('stays up after the intro until the session is known', async () => {
  const onFinish = jest.fn();
  const view = await render(<AnimatedSplash ready={false} onFinish={onFinish} />);

  await advance(SPLASH_INTRO_MS + SPLASH_EXIT_MS + 5000);
  expect(onFinish).not.toHaveBeenCalled();

  await view.rerender(<AnimatedSplash ready onFinish={onFinish} />);
  await advance(SPLASH_EXIT_MS);
  expect(onFinish).toHaveBeenCalledTimes(1);
});

test('shows the still logo briefly when the phone asks for reduced motion', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const onFinish = jest.fn();
  await render(<AnimatedSplash ready onFinish={onFinish} />);

  await advance(SPLASH_REDUCED_MS);
  await advance(SPLASH_EXIT_MS);
  expect(onFinish).toHaveBeenCalledTimes(1);
});
