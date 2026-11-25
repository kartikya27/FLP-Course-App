import { CalendarClock, CheckCircle2, FileText, Lock, MessageCircleQuestion, PlayCircle } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCourse } from '../../api/hooks';
import { formatDuration, formatWhen } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { ListRow } from '../../ui/ListRow';
import { ProgressBar } from '../../ui/ProgressBar';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, typography } from '../../ui/theme';

// "Course running" page: progress, what's next, and the full curriculum.
export function CoursePlayerScreen({ navigation, route }: AppScreenProps<'CoursePlayer'>) {
  const { slug } = route.params;
  const course = useCourse(slug);

  useEffect(() => {
    if (course.data) navigation.setOptions({ title: course.data.title });
  }, [course.data, navigation]);

  if (course.isPending) return <LoadingView />;
  if (course.isError) return <ErrorView onRetry={() => course.refetch()} />;
  const c = course.data;

  if (!c.isEnrolled) {
    return (
      <View style={styles.locked}>
        <Lock size={32} color={colors.muted} />
        <Text style={[typography.heading, styles.lockedTitle]}>You don't have this course yet</Text>
        <Button title="View course" onPress={() => navigation.replace('CourseDetail', { slug })} />
      </View>
    );
  }

  const lessons = c.sections.flatMap(s => s.lessons);
  const next = lessons.find(l => !l.isCompleted);
  const done = c.progress?.completedLessons ?? 0;
  const total = c.progress?.totalLessons ?? lessons.length;

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content}>
      <Card style={styles.hero}>
        <Text style={styles.heroLabel}>YOUR PROGRESS</Text>
        <Text style={styles.heroPercent}>{total ? Math.round((done / total) * 100) : 0}%</Text>
        <ProgressBar value={total ? done / total : 0} height={8} />
        <Text style={styles.heroText}>
          {done} of {total} lessons completed
        </Text>
      </Card>

      {next ? (
        <Card style={styles.next}>
          <Text style={styles.nextLabel}>{done === 0 ? 'START HERE' : 'UP NEXT'}</Text>
          <Text style={styles.nextTitle}>{next.title}</Text>
          <Text style={styles.nextMeta}>
            {next.type === 'video' ? 'Video' : 'Reading'}
            {next.durationSeconds ? ` · ${formatDuration(next.durationSeconds)}` : ''}
          </Text>
          <Button
            title={done === 0 ? 'Start course' : 'Resume'}
            icon={PlayCircle}
            onPress={() => navigation.navigate('Lesson', { lessonId: next.id })}
          />
        </Card>
      ) : (
        <Card style={styles.next}>
          <Text style={styles.nextLabel}>ALL DONE</Text>
          <Text style={styles.nextTitle}>You finished every lesson. Well done!</Text>
        </Card>
      )}

      <ListRow
        icon={MessageCircleQuestion}
        title="Course Q&A"
        subtitle="Ask a doubt or help another student"
        onPress={() => navigation.navigate('CourseDoubts', { courseId: c.id, courseTitle: c.title })}
      />
      {c.liveClasses.map(lc => (
        <ListRow
          key={lc.id}
          icon={CalendarClock}
          title={lc.title}
          subtitle={`Live · ${formatWhen(lc.startsAt)}`}
          onPress={() => navigation.navigate('LiveClass', { id: lc.id })}
        />
      ))}

      <Text style={[typography.heading, styles.heading]}>Curriculum</Text>
      {c.sections.map((section, index) => (
        <View key={section.id} style={styles.section}>
          <Text style={styles.sectionTitle}>
            {index + 1}. {section.title}
          </Text>
          {section.lessons.map(lesson => (
            <Pressable
              key={lesson.id}
              accessibilityRole="button"
              accessibilityLabel={lesson.title}
              onPress={() => navigation.navigate('Lesson', { lessonId: lesson.id })}
              style={({ pressed }) => [styles.lesson, lesson.id === next?.id && styles.current, pressed && styles.pressed]}
            >
              {lesson.isCompleted ? (
                <CheckCircle2 size={20} color={colors.success} />
              ) : lesson.type === 'video' ? (
                <PlayCircle size={20} color={colors.primary} />
              ) : (
                <FileText size={19} color={colors.primary} />
              )}
              <View style={styles.lessonBody}>
                <Text style={styles.lessonTitle}>{lesson.title}</Text>
                {lesson.durationSeconds ? (
                  <Text style={styles.lessonMeta}>{formatDuration(lesson.durationSeconds)}</Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 40 },
  locked: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  lockedTitle: { textAlign: 'center' },
  hero: { padding: 18, gap: 8, backgroundColor: colors.primary, borderColor: colors.primary },
  heroLabel: { fontSize: 11, fontWeight: '700', color: colors.onPrimaryMuted, letterSpacing: 0.6 },
  heroPercent: { fontSize: 34, fontWeight: '800', color: '#FFFFFF' },
  heroText: { fontSize: 13, color: colors.onPrimaryMuted },
  next: { padding: 16, gap: 4, marginTop: 14, marginBottom: 8 },
  nextLabel: { fontSize: 11, fontWeight: '700', color: colors.primary, letterSpacing: 0.6 },
  nextTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  nextMeta: { fontSize: 13, color: colors.muted },
  heading: { marginTop: 20, marginBottom: 6 },
  section: { marginTop: 10 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginBottom: 4 },
  lesson: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8, borderRadius: radius.md },
  current: { backgroundColor: colors.primarySoft },
  pressed: { opacity: 0.7 },
  lessonBody: { flex: 1 },
  lessonTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  lessonMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
});
