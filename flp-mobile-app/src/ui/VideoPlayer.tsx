import { AlertCircle, Lock, Maximize, Minimize, Pause, Play, RotateCcw, RotateCw } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Video, { type VideoRef } from 'react-native-video';
import { useScreenSecure } from '../lib/screen-secure';
import { Gradient } from './Gradient';
import { colors } from './theme';

// 2x is the fastest a student may watch.
export const SPEEDS = [1, 1.25, 1.5, 2] as const;
const HIDE_AFTER_MS = 3000;
const HINT_MS = 2500;

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

const speedLabel = (rate: number) => `${rate}x`;

// The class player: our own controls over react-native-video (play/pause, 10-second jumps, a
// seek bar, speed and full screen), styled for FLP rather than the platform default.
//
// With `watchedSeconds` set, the student can't skip ahead: seeking stops at the furthest point
// they have watched, which grows only as the video plays. The platform's own full-screen player
// is not used, since its controls would allow skipping. While the player is on screen, Android
// blocks screenshots and screen recording, and nothing is saved for offline viewing.
export function VideoPlayer({
  uri,
  headers,
  title,
  startAt = 0,
  watchedSeconds,
  onProgress,
  onEnd,
  onError,
}: {
  uri: string;
  headers?: Record<string, string>;
  title?: string;
  startAt?: number;
  // How far the student has watched; leave unset to allow free seeking (a finished lesson).
  watchedSeconds?: number;
  onProgress?: (seconds: number, duration: number) => void;
  onEnd?: (duration: number) => void;
  onError?: () => void;
}) {
  useScreenSecure();
  const player = useRef<VideoRef>(null);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState<(typeof SPEEDS)[number]>(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  // The address that failed to play (a new address from the parent clears the error).
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const failed = failedUri === uri;
  const window = useWindowDimensions();

  const restricted = watchedSeconds !== undefined;
  // The furthest point reached in this session; never less than what the server has credited.
  const [furthest, setFurthest] = useState(watchedSeconds ?? 0);
  const allowedUntil = restricted ? Math.max(furthest, watchedSeconds) : Infinity;
  // Where to continue after the player is re-created (switching full screen on or off).
  const resumeAt = useRef(startAt);

  // Controls fade away while the video plays, and come back on a tap.
  useEffect(() => {
    if (paused || !controlsVisible) return;
    const timer = setTimeout(() => setControlsVisible(false), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [paused, controlsVisible, time]);

  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(null), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  const seekTo = (seconds: number) => {
    let target = Math.min(Math.max(0, seconds), duration || seconds);
    if (target > allowedUntil) {
      target = allowedUntil;
      setHint("You can't skip ahead. Keep watching to unlock the rest.");
    }
    player.current?.seek(target);
    setTime(target);
  };

  const toggleFullscreen = () => {
    resumeAt.current = time;
    setFullscreen((f) => !f);
    setControlsVisible(true);
  };

  const progress = duration ? Math.min(1, time / duration) : 0;
  const watchedPart = !restricted ? 1 : duration ? Math.min(1, allowedUntil / duration) : 0;
  const atLimit = restricted && time >= allowedUntil - 1;

  const surface = (
    <>
      <Video
        key={attempt}
        ref={player}
        source={{ uri, headers }}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        paused={paused}
        rate={rate}
        controls={false}
        playInBackground={false}
        onLoad={({ duration: d }) => {
          setDuration(d);
          setBuffering(false);
          // Resume where the student left off, unless they were at the very end.
          const at = Math.min(resumeAt.current, allowedUntil);
          if (at > 5 && at < d - 10) {
            player.current?.seek(at);
            setTime(at);
          }
        }}
        onBuffer={({ isBuffering }) => setBuffering(isBuffering)}
        onProgress={({ currentTime, seekableDuration }) => {
          setTime(currentTime);
          // Playing (seeks are held back above), so this point has been watched.
          if (currentTime > furthest) setFurthest(currentTime);
          onProgress?.(currentTime, duration || seekableDuration);
        }}
        onEnd={() => {
          setPaused(true);
          setControlsVisible(true);
          setFurthest(duration);
          onEnd?.(duration);
        }}
        onError={() => {
          setFailedUri(uri);
          onError?.();
        }}
      />

      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel={controlsVisible ? 'Hide player controls' : 'Show player controls'}
        onPress={() => setControlsVisible((v) => !v)}
      />

      {controlsVisible ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Gradient from="rgba(0,0,0,0.55)" to="rgba(0,0,0,0)" direction="vertical" style={styles.topScrim}>
            {title ? (
              <Text style={styles.title} numberOfLines={1}>
                {title}
              </Text>
            ) : null}
          </Gradient>

          <View style={styles.center} pointerEvents="box-none">
            <Pressable accessibilityRole="button" accessibilityLabel="Back 10 seconds" onPress={() => seekTo(time - 10)} style={styles.jump} hitSlop={8}>
              <RotateCcw size={22} color="#FFFFFF" />
              <Text style={styles.jumpText}>10</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Play' : 'Pause'}
              onPress={() => setPaused((p) => !p)}
              style={styles.play}
            >
              {paused ? <Play size={30} color="#FFFFFF" fill="#FFFFFF" /> : <Pause size={30} color="#FFFFFF" fill="#FFFFFF" />}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={atLimit ? 'Forward 10 seconds, locked until you watch further' : 'Forward 10 seconds'}
              accessibilityState={{ disabled: atLimit }}
              onPress={() => seekTo(time + 10)}
              style={[styles.jump, atLimit && styles.jumpLocked]}
              hitSlop={8}
            >
              <RotateCw size={22} color="#FFFFFF" />
              {atLimit ? <Lock size={10} color="#FFFFFF" style={styles.jumpLock} /> : <Text style={styles.jumpText}>10</Text>}
            </Pressable>
          </View>

          <Gradient from="rgba(0,0,0,0)" to="rgba(0,0,0,0.7)" direction="vertical" style={styles.bottomScrim}>
            <Pressable
              accessibilityRole="adjustable"
              accessibilityLabel="Seek"
              accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(time) }}
              onLayout={(e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width)}
              onPress={(e) => trackWidth && seekTo((e.nativeEvent.locationX / trackWidth) * duration)}
              style={styles.trackHit}
            >
              <View style={styles.track}>
                {/* The part the student may move around in. */}
                <View style={[styles.trackWatched, { width: `${watchedPart * 100}%` }]} />
                <View style={[styles.trackFill, { width: `${progress * 100}%` }]} />
                <View style={[styles.thumb, { left: `${progress * 100}%` }]} />
              </View>
            </Pressable>
            <View style={styles.bar}>
              <Text style={styles.time}>
                {clock(time)} / {duration ? clock(duration) : '--:--'}
              </Text>
              <View style={styles.barRight}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Playback speed ${speedLabel(rate)}. Tap to change.`}
                  onPress={() => setRate(SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length]!)}
                  style={styles.speed}
                  hitSlop={8}
                >
                  <Text style={styles.speedText}>{speedLabel(rate)}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={fullscreen ? 'Exit full screen' : 'Full screen'}
                  onPress={toggleFullscreen}
                  hitSlop={8}
                >
                  {fullscreen ? <Minimize size={18} color="#FFFFFF" /> : <Maximize size={18} color="#FFFFFF" />}
                </Pressable>
              </View>
            </View>
          </Gradient>
        </View>
      ) : null}

      {hint ? (
        <View style={styles.hint} pointerEvents="none">
          <Lock size={14} color="#FFFFFF" />
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}

      {failed ? (
        <View style={styles.failed}>
          <AlertCircle size={26} color="#FFFFFF" />
          <Text style={styles.failedText}>This video couldn't be played. Check your connection and try again.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              resumeAt.current = time;
              setFailedUri(null);
              setAttempt((a) => a + 1);
            }}
            style={styles.retry}
            hitSlop={8}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {buffering && !paused && !failed ? (
        <View style={styles.buffering} pointerEvents="none">
          <Text style={styles.bufferingText}>Loading…</Text>
        </View>
      ) : null}
    </>
  );

  if (fullscreen) {
    // Full screen turns the picture sideways to fill a phone held upright.
    const long = Math.max(window.width, window.height);
    const short = Math.min(window.width, window.height);
    const sideways = window.height > window.width;
    return (
      <>
        <View style={styles.box} />
        <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={toggleFullscreen}>
          <StatusBar hidden />
          <View style={styles.fullscreen}>
            <View
              style={
                sideways
                  ? [styles.sideways, { width: long, height: short, left: (short - long) / 2, top: (long - short) / 2 }]
                  : StyleSheet.absoluteFill
              }
            >
              {surface}
            </View>
          </View>
        </Modal>
      </>
    );
  }

  return <View style={styles.box}>{surface}</View>;
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000000', overflow: 'hidden' },
  fullscreen: { flex: 1, backgroundColor: '#000000' },
  sideways: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  topScrim: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },
  title: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  center: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 40 },
  play: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(54, 103, 172, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jump: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
  jumpLocked: { opacity: 0.45 },
  jumpText: { position: 'absolute', color: '#FFFFFF', fontSize: 9, fontWeight: '700', top: 16 },
  jumpLock: { position: 'absolute', top: 17 },
  bottomScrim: { paddingHorizontal: 14, paddingTop: 18, paddingBottom: 10 },
  trackHit: { paddingVertical: 8 },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)' },
  trackWatched: { position: 'absolute', height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.4)' },
  trackFill: { position: 'absolute', height: 4, borderRadius: 2, backgroundColor: colors.brandGreen },
  thumb: {
    position: 'absolute',
    top: -5,
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
  },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { color: '#FFFFFF', fontSize: 12, fontVariant: ['tabular-nums'] },
  barRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  speed: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  speedText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  hint: {
    position: 'absolute',
    alignSelf: 'center',
    top: '38%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    maxWidth: '90%',
  },
  hintText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  failed: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
    backgroundColor: 'rgba(0,0,0,0.82)',
  },
  failedText: { color: '#FFFFFF', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retry: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.primary },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  buffering: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  bufferingText: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
});
