import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  BRAND,
  LETTERS,
  LOCKUP,
  MARK,
  QUADRANTS,
  QUARTER,
  SQUARE,
  SQUARES,
  WORLDWIDE,
  place,
} from './geometry';

const worldwide = require('./worldwides.png');

// Timeline (ms). The intro plays in full (about 2.3 s), the finished logo then stays on screen for
// SPLASH_HOLD_MS, and the splash waits for the session before fading out.
export const SPLASH_HOLD_MS = 2000;
export const SPLASH_EXIT_MS = 350;

const native = { useNativeDriver: true };
const out = Easing.out(Easing.cubic);

function useValues(count: number) {
  return useRef(Array.from({ length: count }, () => new Animated.Value(0))).current;
}

// Motion graphic: the four corners of the FLP mark fly together, the green squares pop in,
// the mark slides left as F, L, P slide in, then WORLDWIDE rises into place.
export function AnimatedSplash({ ready, onFinish }: { ready: boolean; onFinish: () => void }) {
  const { width: screenWidth } = useWindowDimensions();
  const quads = useValues(QUADRANTS.length);
  const squares = useValues(SQUARES.length);
  const letters = useValues(LETTERS.length);
  const shift = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(1)).current;
  const [introDone, setIntroDone] = useState(false);
  const finished = useRef(false);
  const finish = useRef(onFinish);
  finish.current = onFinish;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let intro: Animated.CompositeAnimation | undefined;

    const start = (reduceMotion: boolean) => {
      if (cancelled) return;
      if (reduceMotion) {
        [...quads, ...squares, ...letters, shift, word].forEach(v => v.setValue(1));
        timer = setTimeout(() => setIntroDone(true), SPLASH_HOLD_MS);
        return;
      }
      intro = Animated.sequence([
        Animated.stagger(
          80,
          quads.map(v => Animated.timing(v, { toValue: 1, duration: 480, easing: out, ...native })),
        ),
        Animated.stagger(
          60,
          squares.map(v =>
            Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(2.4)), ...native }),
          ),
        ),
        Animated.delay(80),
        Animated.parallel([
          Animated.timing(shift, { toValue: 1, duration: 560, easing: Easing.inOut(Easing.cubic), ...native }),
          Animated.stagger(
            90,
            letters.map(v => Animated.timing(v, { toValue: 1, duration: 420, delay: 120, easing: out, ...native })),
          ),
        ]),
        Animated.timing(word, { toValue: 1, duration: 360, easing: out, ...native }),
      ]);
      // Once the logo is fully revealed, hold it before moving on.
      intro.start(({ finished: done }) => {
        if (done && !cancelled) timer = setTimeout(() => setIntroDone(true), SPLASH_HOLD_MS);
      });
    };

    AccessibilityInfo.isReduceMotionEnabled().then(start, () => start(false));
    return () => {
      cancelled = true;
      intro?.stop();
      if (timer) clearTimeout(timer);
    };
  }, [quads, squares, letters, shift, word]);

  useEffect(() => {
    if (!introDone || !ready || finished.current) return;
    finished.current = true;
    const fade = Animated.timing(exit, { toValue: 0, duration: SPLASH_EXIT_MS, easing: Easing.in(Easing.quad), ...native });
    fade.start();
    const timer = setTimeout(() => finish.current(), SPLASH_EXIT_MS);
    return () => {
      fade.stop();
      clearTimeout(timer);
    };
  }, [introDone, ready, exit]);

  // Lockup width: most of a phone's width, capped for tablets.
  const scale = Math.min(screenWidth * 0.78, 340) / LOCKUP.width;
  const lockupWidth = LOCKUP.width * scale;
  const markSize = MARK.size * scale;
  // While alone, the mark sits in the middle of the screen; then it slides to its lockup place.
  const centreOffset = (lockupWidth - markSize) / 2;
  // How far the corners and letters travel in from.
  const travel = markSize * 0.45;
  const slide = lockupWidth * 0.12;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.overlay,
        {
          opacity: exit,
          transform: [{ scale: exit.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }) }],
        },
      ]}
    >
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel="FLP Worldwides"
        style={{ width: lockupWidth, height: LOCKUP.height * scale }}
      >
        <Animated.View
          style={[
            place(MARK, MARK.size, MARK.size, scale),
            { transform: [{ translateX: shift.interpolate({ inputRange: [0, 1], outputRange: [centreOffset, 0] }) }] },
          ]}
        >
          {QUADRANTS.map((q, i) => {
            const v = quads[i]!;
            return (
              <Animated.View
                key={q.key}
                style={[
                  styles.piece,
                  {
                    left: (q.x - MARK.x) * scale,
                    top: (q.y - MARK.y) * scale,
                    width: QUARTER * scale,
                    height: QUARTER * scale,
                  },
                  {
                    opacity: v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
                    transform: [
                      { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [q.from.x * travel, 0] }) },
                      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [q.from.y * travel, 0] }) },
                      { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [`${q.from.x * q.from.y * -45}deg`, '0deg'] }) },
                      { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
                    ],
                  },
                ]}
              >
                <Svg width="100%" height="100%" viewBox={`${q.x} ${q.y} ${QUARTER} ${QUARTER}`}>
                  {q.paths.map(d => (
                    <Path key={d} d={d} fill="none" stroke={BRAND.blue} strokeWidth={MARK.stroke} />
                  ))}
                </Svg>
              </Animated.View>
            );
          })}
          {SQUARES.map((s, i) => {
            const v = squares[i]!;
            return (
              <Animated.View
                key={`${s.x}-${s.y}`}
                style={[
                  styles.square,
                  {
                    left: (s.x - MARK.x) * scale,
                    top: (s.y - MARK.y) * scale,
                    width: SQUARE * scale,
                    height: SQUARE * scale,
                    opacity: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
                    transform: [
                      { scale: v },
                      { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['90deg', '0deg'] }) },
                    ],
                  },
                ]}
              />
            );
          })}
        </Animated.View>

        {LETTERS.map((l, i) => {
          const v = letters[i]!;
          return (
            <Animated.View
              key={l.key}
              style={[
                place(l, l.width, l.height, scale),
                {
                  opacity: v,
                  transform: [
                    { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [slide, 0] }) },
                    { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
                  ],
                },
              ]}
            >
              <Svg width="100%" height="100%" viewBox={`${l.x} ${l.y} ${l.width} ${l.height}`}>
                <Path d={l.path} fill={BRAND.blue} fillRule="evenodd" />
              </Svg>
            </Animated.View>
          );
        })}

        <Animated.View
          style={[
            place(WORLDWIDE, WORLDWIDE.width, WORLDWIDE.height, scale),
            {
              opacity: word,
              transform: [{ translateY: word.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
            },
          ]}
        >
          <Image source={worldwide} resizeMode="contain" style={styles.fill} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: { width: '100%', height: '100%' },
  piece: { position: 'absolute' },
  square: { position: 'absolute', backgroundColor: BRAND.green },
});
