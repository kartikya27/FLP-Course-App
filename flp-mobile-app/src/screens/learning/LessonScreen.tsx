import { ArrowLeft, ArrowRight, CheckCircle2, MessageCircleQuestion, Video as VideoIcon } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Video, { type VideoRef } from 'react-native-video';
import { useLesson, usePlayback, useSaveProgress } from '../../api/hooks';
import { ApiError } from '../../lib/api-error';
import type { AppScreenProps } from '../../navigation/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, typography } from '../../ui/theme';

const SAVE_EVERY_S = 15;

export function LessonScreen({ navigation, route }: AppScreenProps<'Lesson'>) {
  const { lessonId } = route.params;
  const lesson = useLesson(lessonId);
  const isVideo = lesson.data?.type === 'video';
  const playback = usePlayback(lessonId, isVideo);
  const save = useSaveProgress(lessonId);
  const player = useRef<VideoRef>(null);
  const position = useRef(0);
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
      if (position.current > 0) saveRef.current({ positionSeconds: Math.floor(position.current) });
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

  const onProgress = ({ currentTime }: { currentTime: number }) => {
    position.current = currentTime;
    if (currentTime - lastSaved.current >= SAVE_EVERY_S) {
      lastSaved.current = currentTime;
      save.mutate({ positionSeconds: Math.floor(currentTime) });
    }
  };

  const playbackError = playback.error instanceof ApiError ? playback.error.message : null;

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      {isVideo ? (
        <View style={styles.videoBox}>
          {playback.data ? (
            <Video
              ref={player}
              source={{ uri: playback.data.url }}
              style={styles.video}
              controls
              resizeMode="contain"
              onLoad={({ duration }) => {
                // Resume where the student left off, unless they were at the very end.
                if (l.positionSeconds > 5 && l.positionSeconds < duration - 10) {
                  player.current?.seek(l.positionSeconds);
                }
              }}
              onProgress={onProgress}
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
          <Text style={[typography.text, styles.reading]}>PDF lessons will open here once file storage is connected.</Text>
        ) : null}

        {!completed ? (
          <Button
            title="Mark as complete"
            icon={CheckCircle2}
            variant="secondary"
            loading={save.isPending && !isVideo}
            onPress={() => save.mutate({ positionSeconds: Math.floor(position.current), completed: true })}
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
              title="Next lesson"
              icon={ArrowRight}
              size="sm"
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
  video: { width: '100%', aspectRatio: 16 / 9 },
  videoPlaceholder: { width: '100%', aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  videoPlaceholderText: { color: '#E2E8F0', fontSize: 14, textAlign: 'center' },
  body: { padding: 20, gap: 8 },
  section: { fontSize: 12, fontWeight: '700', color: colors.primary, letterSpacing: 0.5 },
  title: { marginBottom: 0 },
  reading: { marginTop: 12, padding: 16, borderRadius: radius.md, backgroundColor: colors.background, gap: 12 },
  paragraph: { fontSize: 16, lineHeight: 25, color: colors.text },
  navRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginTop: 16 },
  navButton: { flex: 1 },
});
