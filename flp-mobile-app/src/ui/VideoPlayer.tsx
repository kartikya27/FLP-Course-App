import { Maximize, Pause, Play, RotateCcw, RotateCw } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Video, { type VideoRef } from 'react-native-video';
import { Gradient } from './Gradient';
import { colors } from './theme';

const SPEEDS = [1, 1.25, 1.5, 2] as const;
const HIDE_AFTER_MS = 3000;

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

const speedLabel = (rate: number) => `${rate}x`;

// The class player: our own controls over react-native-video (play/pause, 10-second jumps,
// a seek bar, speed and full screen), styled for FLP rather than the platform default.
export function VideoPlayer({
  uri,
  title,
  startAt = 0,
  onProgress,
  onError,
}: {
  uri: string;
  title?: string;
  startAt?: number;
  onProgress?: (seconds: number) => void;
  onError?: () => void;
}) {
  const player = useRef<VideoRef>(null);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState<(typeof SPEEDS)[number]>(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(true);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);

  // Controls fade away while the video plays, and come back on a tap.
  useEffect(() => {
    if (paused || !controlsVisible) return;
    const timer = setTimeout(() => setControlsVisible(false), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [paused, controlsVisible, time]);

  const seekTo = (seconds: number) => {
    const target = Math.min(Math.max(0, seconds), duration || seconds);
    player.current?.seek(target);
    setTime(target);
  };

  const progress = duration ? Math.min(1, time / duration) : 0;

  return (
    <View style={styles.box}>
      <Video
        ref={player}
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        paused={paused}
        rate={rate}
        controls={false}
        onLoad={({ duration: d }) => {
          setDuration(d);
          setBuffering(false);
          // Resume where the student left off, unless they were at the very end.
          if (startAt > 5 && startAt < d - 10) seekTo(startAt);
        }}
        onBuffer={({ isBuffering }) => setBuffering(isBuffering)}
        onProgress={({ currentTime }) => {
          setTime(currentTime);
          onProgress?.(currentTime);
        }}
        onEnd={() => {
          setPaused(true);
          setControlsVisible(true);
        }}
        onError={() => onError?.()}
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
            <Pressable accessibilityRole="button" accessibilityLabel="Forward 10 seconds" onPress={() => seekTo(time + 10)} style={styles.jump} hitSlop={8}>
              <RotateCw size={22} color="#FFFFFF" />
              <Text style={styles.jumpText}>10</Text>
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
                  accessibilityLabel={`Playback speed ${speedLabel(rate)}`}
                  onPress={() => setRate(SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length]!)}
                  style={styles.speed}
                  hitSlop={8}
                >
                  <Text style={styles.speedText}>{speedLabel(rate)}</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Full screen"
                  onPress={() => player.current?.presentFullscreenPlayer?.()}
                  hitSlop={8}
                >
                  <Maximize size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          </Gradient>
        </View>
      ) : null}

      {buffering && !paused ? (
        <View style={styles.buffering} pointerEvents="none">
          <Text style={styles.bufferingText}>Loading…</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000000', overflow: 'hidden' },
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
  jumpText: { position: 'absolute', color: '#FFFFFF', fontSize: 9, fontWeight: '700', top: 16 },
  bottomScrim: { paddingHorizontal: 14, paddingTop: 18, paddingBottom: 10 },
  trackHit: { paddingVertical: 8 },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)' },
  trackFill: { height: 4, borderRadius: 2, backgroundColor: colors.brandGreen },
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
  buffering: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  bufferingText: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
});
