import { ArrowLeft, ArrowRight, CheckCircle2, FileText, Lock, MessageCircleQuestion, Video as VideoIcon } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLesson, usePlayback, useSaveProgress } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import type { AppScreenProps } from '../../navigation/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { VideoPlayer } from '../../ui/VideoPlayer';
import { colors, radius, typography } from '../../ui/theme';

// Progress is saved every few seconds of playback; the server credits watching against the clock.
const SAVE_EVERY_S = 10;

export function LessonScreen({ navigation, route }: AppScreenProps<'Lesson'>) {
  const { lessonId } = route.params;
  const lesson = useLesson(lessonId);
  const isVideo = lesson.data?.type === 'video';
  const playback = usePlayback(lessonId, isVideo);
  const save = useSaveProgress(lessonId);
  const position = useRef(0);
  const length = useRef(0);
  const lastSaved = useRef(0);
  const retriedPlayback = useRef(false);

  useEffect(() => {
    if (lesson.data) navigation.setOptions({ title: lesson.data.courseTitle });
  }, [lesson.data, navigation]);

  // Save where the student stopped when they leave the lesson.
  const saveRef = useRef(save.mutate);
  useEffect(() => {
    saveRef.current = save.mutate;
  });
  useEffect(
    () => () => {
      if (position.current > 0) {
        saveRef.current({
          positionSeconds: Math.floor(position.current),
          ...(length.current ? { durationSeconds: Math.floor(length.current) } : {}),
        });
      }
    },
    [],
  );

  if (lesson.isPending) return <LoadingView />;
  if (lesson.isError) {
    const message = lesson.error instanceof ApiError ? lesson.error.message : undefined;
    return <ErrorView message={message} onRetry={() => lesson.refetch()} />;
  }
  const l = lesson.data;
  const completed = l.isCompleted || Boolean(save.data?.isCompleted);

  const report = (seconds: number) =>
    save.mutate({
      positionSeconds: Math.floor(seconds),
      ...(length.current ? { durationSeconds: Math.floor(length.current) } : {}),
    });

  const onProgress = (currentTime: number, duration: number) => {
    position.current = currentTime;
    if (duration) length.current = duration;
    if (Math.abs(currentTime - lastSaved.current) >= SAVE_EVERY_S) {
      lastSaved.current = currentTime;
      report(currentTime);
    }
  };

  // How far through the video the server has counted (the next lesson opens at the end).
  const watched = Math.max(l.watchedSeconds, save.data?.watchedSeconds ?? 0);
  const videoLength = length.current || l.durationSeconds || 0;
  const watchedPercent = videoLength ? Math.min(100, Math.round((watched / videoLength) * 100)) : 0;
  const nextOpen = l.isNextUnlocked || completed;

  const playbackError = playback.error instanceof ApiError ? playback.error.message : null;

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      {isVideo ? (
        <View style={styles.videoBox}>
          {playback.data ? (
            <VideoPlayer
              uri={playback.data.url}
              headers={playback.data.headers}
              title={l.title}
              startAt={l.positionSeconds}
              // A finished lesson can be rewatched freely; otherwise no skipping ahead.
              watchedSeconds={completed ? undefined : l.watchedSeconds}
              onProgress={onProgress}
              onEnd={duration => {
                position.current = duration;
                length.current = duration;
                lastSaved.current = duration;
                report(duration);
              }}
              onError={() => {
                // A signed URL may have expired; fetch a fresh one once.
                if (!retriedPlayback.current) {
                  retriedPlayback.current = true;
                  playback.refetch();
                }
              }}
            />
          ) : (
            <View style={styles.videoPlaceholder}>
              <VideoIcon size={32} color="#FFFFFF" />
              <Text style={styles.videoPlaceholderText}>
                {playbackError ?? (playback.isError ? 'This video could not be loaded.' : 'Loading video…')}
              </Text>
            </View>
          )}
        </View>
      ) : null}

      <View style={styles.body}>
        <Text style={styles.section}>{l.sectionTitle.toUpperCase()}</Text>
        <Text style={[typography.title, styles.title]}>{l.title}</Text>
        {completed ? <Badge label="COMPLETED" tone="success" /> : null}

        {l.type === 'text' && l.body ? (
          <View style={styles.reading}>
            {l.body.split('\n\n').map((paragraph, i) => (
              <Text key={i} style={styles.paragraph}>
                {paragraph}
              </Text>
            ))}
          </View>
        ) : null}
        {l.type === 'pdf' ? (
          <View style={styles.pdfCard}>
            <View style={styles.pdfIcon}>
              <FileText size={26} color={colors.primary} />
            </View>
            <View style={styles.pdfText}>
              <Text style={styles.pdfTitle}>Read this lesson's PDF</Text>
              <Text style={styles.pdfHint}>Opens inside the app. Pinch to zoom.</Text>
            </View>
            <Button
              title="Read PDF"
              size="sm"
              onPress={() => navigation.navigate('PdfReader', { lessonId: l.id, title: l.title })}
            />
          </View>
        ) : null}

        {isVideo && !completed ? (
          <View style={styles.watchNote} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: watchedPercent }}>
            <View style={styles.watchNoteRow}>
              <Lock size={14} color={colors.primary} />
              <Text style={styles.watchNoteText}>
                Watch the full video to complete it{l.nextLessonId ? ' and unlock the next lesson' : ''}.
              </Text>
            </View>
            <View style={styles.watchTrack}>
              <View style={[styles.watchFill, { width: `${watchedPercent}%` }]} />
            </View>
            <Text style={styles.watchPercent}>{watchedPercent}% watched</Text>
          </View>
        ) : null}

        {!isVideo && !completed ? (
          <Button
            title="Mark as complete"
            icon={CheckCircle2}
            variant="secondary"
            loading={save.isPending}
            onPress={() => save.mutate({ positionSeconds: 0, completed: true })}
          />
        ) : null}

        <Button
          title="Ask a doubt"
          icon={MessageCircleQuestion}
          variant="ghost"
          onPress={() =>
            navigation.navigate('AskDoubt', {
              courseId: l.courseId,
              courseTitle: l.courseTitle,
              lessonId: l.id,
              lessonTitle: l.title,
            })
          }
        />

        <View style={styles.navRow}>
          {l.prevLessonId ? (
            <Button
              title="Previous lesson"
              icon={ArrowLeft}
              variant="secondary"
              size="sm"
              onPress={() => navigation.replace('Lesson', { lessonId: l.prevLessonId! })}
              style={styles.navButton}
            />
          ) : (
            <View style={styles.navButton} />
          )}
          {l.nextLessonId ? (
            <Button
              title={nextOpen ? 'Next lesson' : 'Next lesson locked'}
              icon={nextOpen ? ArrowRight : Lock}
              size="sm"
              disabled={!nextOpen}
              onPress={() => navigation.replace('Lesson', { lessonId: l.nextLessonId! })}
              style={styles.navButton}
            />
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { paddingBottom: 40 },
  videoBox: { backgroundColor: '#000000' },
  videoPlaceholder: { width: '100%', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  videoPlaceholderText: { color: '#E2E8F0', fontSize: 14, textAlign: 'center' },
  body: { padding: 20, gap: 8 },
  section: { fontSize: 12, fontWeight: '700', color: colors.primary, letterSpacing: 0.5 },
  title: { marginBottom: 0 },
  reading: { marginTop: 12, padding: 16, borderRadius: radius.md, backgroundColor: colors.background, gap: 12 },
  paragraph: { fontSize: 16, lineHeight: 25, color: colors.text },
  pdfCard: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  pdfIcon: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  pdfText: { flex: 1, gap: 2 },
  pdfTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  pdfHint: { fontSize: 13, color: colors.textSecondary },
  watchNote: { marginTop: 8, padding: 14, borderRadius: radius.md, backgroundColor: colors.background, gap: 8 },
  watchNoteRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  watchNoteText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },
  watchTrack: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  watchFill: { height: 6, borderRadius: 3, backgroundColor: colors.brandGreen },
  watchPercent: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
  navRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 16 },
  navButton: { flex: 1 },
});
