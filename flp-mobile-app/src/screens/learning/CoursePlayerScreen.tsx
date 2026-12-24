import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FileText,
  Info,
  Lock,
  MessageCircleQuestion,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Trophy,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCourse } from '../../api/hooks';
import type { ChapterQuiz, LessonSummary } from '../../api/types';
import { formatDuration, formatWhen } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Button } from '../../ui/Button';
import { Gradient } from '../../ui/Gradient';
import { ProgressRing } from '../../ui/ProgressRing';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

const kind = (l: LessonSummary) => (l.type === 'video' ? 'Video' : l.type === 'pdf' ? 'PDF' : 'Reading');

function QuickAction({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <View style={styles.actionIcon}>
        <Icon size={18} color={colors.primary} />
      </View>
      <Text style={styles.actionText} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

// "Course running" page: progress, what's next, and the full curriculum.
// The quiz after a chapter: locked until its lessons are done, then 3 questions the AI marks.
function ChapterQuizRow({ quiz, onOpen }: { quiz: ChapterQuiz; onOpen: () => void }) {
  const last = quiz.last;
  let title = `Chapter quiz · ${quiz.questions} question${quiz.questions === 1 ? '' : 's'}`;
  let meta = 'The AI checks your answers';
  let action: string | null = 'Start';
  if (!quiz.unlocked && !last) {
    meta = "Finish this chapter's lessons to unlock it";
    action = null;
  } else if (last?.status === 'open') {
    meta = 'You started this quiz';
    action = 'Continue';
  } else if (last?.status === 'grading') {
    meta = 'Checking your answers…';
    action = 'View';
  } else if (last?.status === 'needs_review') {
    meta = 'Waiting for your teacher to mark it';
    action = 'View';
  } else if (last?.status === 'graded') {
    title = `Chapter quiz · ${last.correct}/${last.total} correct`;
    meta = quiz.attemptsLeft ? `${quiz.attemptsLeft} more ${quiz.attemptsLeft === 1 ? 'try' : 'tries'} left` : 'No tries left';
    action = 'Result';
  }
  const locked = action === null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${meta}`}
      accessibilityState={{ disabled: locked }}
      disabled={locked}
      onPress={onOpen}
      style={({ pressed }) => [styles.lesson, styles.quizRow, pressed && styles.pressed]}
    >
      {locked ? <Lock size={19} color={colors.muted} /> : <Sparkles size={20} color={colors.brandGreen} />}
      <View style={styles.lessonBody}>
        <Text style={[styles.lessonTitle, locked && styles.lessonLocked]}>{title}</Text>
        <Text style={styles.lessonMeta}>{meta}</Text>
      </View>
      {action ? (
        <View style={styles.nowPill}>
          <Text style={styles.nowPillText}>{action}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function CoursePlayerScreen({ navigation, route }: AppScreenProps<'CoursePlayer'>) {
  const { slug } = route.params;
  const course = useCourse(slug);

  useEffect(() => {
    if (course.data) navigation.setOptions({ title: course.data.title });
  }, [course.data, navigation]);

  if (course.isPending) {
    return (
      <View style={styles.loading}>
        <ListSkeleton rows={4} variant="card" />
      </View>
    );
  }
  if (course.isError) return <ErrorView onRetry={() => course.refetch()} />;
  const c = course.data;

  if (!c.isEnrolled) {
    return (
      <EmptyState
        icon={Lock}
        title="You don't have this course yet"
        message="Buy or enroll to unlock every lesson and track your progress."
        action="View course"
        onAction={() => navigation.replace('CourseDetail', { slug })}
      />
    );
  }

  const lessons = c.sections.flatMap(s => s.lessons);
  const next = lessons.find(l => !l.isCompleted);
  const nextSection = next ? c.sections.find(s => s.lessons.some(l => l.id === next.id)) : undefined;
  const done = c.progress?.completedLessons ?? lessons.filter(l => l.isCompleted).length;
  const total = c.progress?.totalLessons ?? lessons.length;
  const ratio = total ? done / total : 0;
  const openLesson = (id: string) => {
    const lesson = lessons.find(l => l.id === id);
    if (lesson?.isLocked) {
      // Lessons open in order: the first unfinished one has to be finished first.
      Alert.alert('Lesson locked', next ? `Finish "${next.title}" to unlock this lesson.` : 'Finish the earlier lessons first.');
      return;
    }
    navigation.navigate('Lesson', { lessonId: id });
  };
  const upcomingLive = c.liveClasses.filter(lc => lc.status === 'scheduled' || lc.status === 'live');

  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={course.isRefetching}
          onRefresh={() => {
            course.refetch();
          }}
          tintColor={colors.primary}
        />
      }
    >
      <Gradient from={colors.primaryDeep} to={colors.primary} style={styles.hero}>
        <ProgressRing value={ratio} size={92}>
          <Text style={styles.ringPercent}>{Math.round(ratio * 100)}%</Text>
        </ProgressRing>
        <View style={styles.heroText}>
          <Text style={styles.heroLabel}>YOUR PROGRESS</Text>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {c.title}
          </Text>
          <Text style={styles.heroSub}>
            {done} of {total} lessons done
          </Text>
        </View>
      </Gradient>

      {next ? (
        <View style={styles.next}>
          <Text style={styles.nextLabel}>{done === 0 ? 'START HERE' : 'UP NEXT'}</Text>
          <Text style={styles.nextTitle}>{next.title}</Text>
          <Text style={styles.nextMeta}>
            {nextSection ? `${nextSection.title} · ` : ''}
            {kind(next)}
            {next.durationSeconds ? ` · ${formatDuration(next.durationSeconds)}` : ''}
          </Text>
          <Button
            title={done === 0 ? 'Start course' : 'Resume'}
            icon={PlayCircle}
            onPress={() => openLesson(next.id)}
          />
        </View>
      ) : (
        <View style={[styles.next, styles.finished]}>
          <Trophy size={26} color={colors.success} />
          <Text style={styles.finishedTitle}>Course completed</Text>
          <Text style={styles.nextMeta}>You finished every lesson. Well done!</Text>
          {lessons[0] ? (
            <Button
              title="Watch again"
              variant="secondary"
              icon={RotateCcw}
              onPress={() => openLesson(lessons[0]!.id)}
            />
          ) : null}
        </View>
      )}

      <View style={styles.actions}>
        <QuickAction
          icon={MessageCircleQuestion}
          label="Course Q&A"
          onPress={() => navigation.navigate('CourseDoubts', { courseId: c.id, courseTitle: c.title })}
        />
        <QuickAction icon={Info} label="Course details" onPress={() => navigation.navigate('CourseDetail', { slug })} />
        {upcomingLive[0] ? (
          <QuickAction
            icon={CalendarClock}
            label="Next live class"
            onPress={() => navigation.navigate('LiveClass', { id: upcomingLive[0]!.id })}
          />
        ) : null}
      </View>

      {upcomingLive.length ? (
        <>
          <Text accessibilityRole="header" style={styles.heading}>
            Live classes
          </Text>
          {upcomingLive.map(lc => (
            <Pressable
              key={lc.id}
              accessibilityRole="button"
              accessibilityLabel={lc.title}
              onPress={() => navigation.navigate('LiveClass', { id: lc.id })}
              style={({ pressed }) => [styles.liveRow, pressed && styles.pressed]}
            >
              <View style={[styles.liveIcon, lc.status === 'live' && styles.liveIconOn]}>
                <CalendarClock size={18} color={lc.status === 'live' ? colors.live : colors.primary} />
              </View>
              <View style={styles.lessonBody}>
                <Text style={styles.lessonTitle}>{lc.title}</Text>
                <Text style={styles.lessonMeta}>{lc.status === 'live' ? 'Live now' : formatWhen(lc.startsAt)}</Text>
              </View>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          ))}
        </>
      ) : null}

      <Text accessibilityRole="header" style={styles.heading}>
        Curriculum
      </Text>
      {c.sections.map((section, index) => {
        const sectionDone = section.lessons.filter(l => l.isCompleted).length;
        return (
          <View key={section.id} style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                {index + 1}. {section.title}
              </Text>
              <Text style={[styles.sectionCount, sectionDone === section.lessons.length && styles.sectionCountDone]}>
                {sectionDone}/{section.lessons.length}
              </Text>
            </View>
            {section.lessons.map(lesson => {
              const current = lesson.id === next?.id;
              return (
                <Pressable
                  key={lesson.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${lesson.title}${lesson.isCompleted ? ', completed' : lesson.isLocked ? ', locked' : ''}`}
                  onPress={() => openLesson(lesson.id)}
                  style={({ pressed }) => [styles.lesson, current && styles.current, pressed && styles.pressed]}
                >
                  {lesson.isCompleted ? (
                    <CheckCircle2 size={20} color={colors.success} />
                  ) : lesson.isLocked ? (
                    <Lock size={19} color={colors.muted} />
                  ) : lesson.type === 'video' ? (
                    <PlayCircle size={20} color={colors.primary} />
                  ) : (
                    <FileText size={19} color={colors.primary} />
                  )}
                  <View style={styles.lessonBody}>
                    <Text style={[styles.lessonTitle, lesson.isCompleted && styles.lessonDone, lesson.isLocked && styles.lessonLocked]}>
                      {lesson.title}
                    </Text>
                    <Text style={styles.lessonMeta}>
                      {kind(lesson)}
                      {lesson.durationSeconds ? ` · ${formatDuration(lesson.durationSeconds)}` : ''}
                    </Text>
                  </View>
                  {current ? (
                    <View style={styles.nowPill}>
                      <Text style={styles.nowPillText}>Up next</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
            {section.quiz ? (
              <ChapterQuizRow
                quiz={section.quiz}
                onOpen={() =>
                  navigation.navigate('Quiz', {
                    sectionId: section.id,
                    chapterTitle: section.title,
                    ...(section.quiz?.last ? { attemptId: section.quiz.last.id } : {}),
                  })
                }
              />
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  lessonLocked: { color: colors.muted },
  quizRow: { backgroundColor: colors.brandGreenSoft, marginTop: 4 },
  fill: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, padding: 20, backgroundColor: colors.background },
  content: { padding: 20, paddingBottom: 40 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 18,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  ringPercent: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
  heroText: { flex: 1, gap: 4 },
  heroLabel: { fontSize: 11, fontWeight: '800', color: colors.onPrimaryMuted, letterSpacing: 0.8 },
  heroTitle: { fontSize: 17, fontWeight: '800', color: '#FFFFFF', lineHeight: 22 },
  heroSub: { fontSize: 13, color: colors.onPrimaryMuted },
  next: {
    padding: 16,
    gap: 4,
    marginTop: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  nextLabel: { fontSize: 11, fontWeight: '800', color: colors.primary, letterSpacing: 0.8 },
  nextTitle: { fontSize: 18, fontWeight: '800', color: colors.text, lineHeight: 24 },
  nextMeta: { fontSize: 13, color: colors.muted },
  finished: { alignItems: 'flex-start', backgroundColor: colors.successSoft, borderColor: '#BBF7D0' },
  finishedTitle: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  action: {
    flex: 1,
    padding: 12,
    gap: 8,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 13, fontWeight: '700', color: colors.text },
  pressed: { opacity: 0.75 },
  heading: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 24, marginBottom: 8 },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 8,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  liveIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveIconOn: { backgroundColor: colors.liveSoft },
  section: {
    marginTop: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8 },
  sectionTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: colors.text },
  sectionCount: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textSecondary,
    backgroundColor: colors.background,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  sectionCountDone: { color: colors.success, backgroundColor: colors.successSoft },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 8,
    borderRadius: radius.md,
  },
  current: { backgroundColor: colors.primarySoft },
  lessonBody: { flex: 1 },
  lessonTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  lessonDone: { color: colors.textSecondary },
  lessonMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  nowPill: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  nowPillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
});
