import { BookOpen, CheckCircle2, Clock, PlayCircle, Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMyCourses } from '../../api/hooks';
import type { MyCourse } from '../../api/types';
import { formatIstFullDate, plural } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { CourseCover } from '../../ui/CourseCover';
import { PageHeader } from '../../ui/PageHeader';
import { ProgressBar } from '../../ui/ProgressBar';
import { Screen } from '../../ui/Screen';
import { Segmented } from '../../ui/Segmented';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

type Filter = 'all' | 'active' | 'done';
const DAY_MS = 24 * 60 * 60 * 1000;

function percent(m: MyCourse) {
  return m.progress.totalLessons ? m.progress.completedLessons / m.progress.totalLessons : 0;
}
const isDone = (m: MyCourse) => m.progress.totalLessons > 0 && m.progress.completedLessons >= m.progress.totalLessons;

function Access({ expiresAt }: { expiresAt: string | null }) {
  if (!expiresAt) return <Text style={styles.access}>Lifetime access</Text>;
  const daysLeft = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / DAY_MS);
  if (daysLeft <= 0) return <Text style={[styles.access, styles.accessWarn]}>Access ended</Text>;
  if (daysLeft <= 14) {
    return <Text style={[styles.access, styles.accessWarn]}>Access ends in {plural(daysLeft, 'day')}</Text>;
  }
  return <Text style={styles.access}>Access till {formatIstFullDate(expiresAt)}</Text>;
}

function MyCourseCard({
  item,
  onOpen,
  onResume,
}: {
  item: MyCourse;
  onOpen: () => void;
  onResume: (() => void) | null;
}) {
  const p = percent(item);
  const done = isDone(item);
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.course.title}
        onPress={onOpen}
        style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}
      >
        <CourseCover
          slug={item.course.slug}
          categorySlug={item.course.category?.slug}
          thumbnailUrl={item.course.thumbnailUrl}
          height={84}
          style={styles.cover}
        />
        <View style={styles.body}>
          <Text numberOfLines={2} style={styles.title}>
            {item.course.title}
          </Text>
          <Text style={styles.instructor} numberOfLines={1}>
            {item.course.instructorName}
          </Text>
          <ProgressBar value={p} />
          <View style={styles.progressRow}>
            <Text style={[styles.progressText, done && styles.doneText]}>
              {done ? 'Completed' : `${Math.round(p * 100)}% complete`}
            </Text>
            <Text style={styles.progressText}>
              {item.progress.completedLessons}/{item.progress.totalLessons} lessons
            </Text>
          </View>
        </View>
      </Pressable>
      <View style={styles.cardFooter}>
        <Clock size={13} color={colors.muted} />
        <Access expiresAt={item.expiresAt} />
        {done ? (
          <View style={styles.donePill}>
            <Trophy size={13} color={colors.success} />
            <Text style={styles.donePillText}>Finished</Text>
          </View>
        ) : onResume ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Resume ${item.course.title}`}
            onPress={onResume}
            hitSlop={6}
            style={({ pressed }) => [styles.resume, pressed && styles.pressed]}
          >
            <PlayCircle size={14} color="#FFFFFF" />
            <Text style={styles.resumeText}>{item.progress.completedLessons ? 'Resume' : 'Start'}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function MyCoursesScreen({ navigation }: TabScreenProps<'MyCourses'>) {
  const myCourses = useMyCourses();
  const [filter, setFilter] = useState<Filter>('all');

  const all = myCourses.data ?? [];
  const done = all.filter(isDone);
  const active = all.filter(m => !isDone(m));
  const shown = filter === 'done' ? done : filter === 'active' ? active : all;

  return (
    <Screen padded={false} background={colors.background}>
      <View style={styles.header}>
        <PageHeader title="My Courses" subtitle="Pick up right where you left off." />
        {all.length ? (
          <View style={styles.tabs}>
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All', count: all.length },
                { value: 'active', label: 'In progress', count: active.length },
                { value: 'done', label: 'Completed', count: done.length },
              ]}
            />
          </View>
        ) : null}
      </View>
      {myCourses.isPending ? (
        <View style={styles.list}>
          <ListSkeleton rows={3} />
        </View>
      ) : myCourses.isError ? (
        <ErrorView onRetry={() => myCourses.refetch()} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={m => m.course.id}
          contentContainerStyle={styles.list}
          refreshing={myCourses.isRefetching}
          onRefresh={() => {
            myCourses.refetch();
          }}
          renderItem={({ item }) => (
            <MyCourseCard
              item={item}
              onOpen={() => navigation.navigate('CoursePlayer', { slug: item.course.slug })}
              onResume={
                item.nextLessonId
                  ? () => navigation.navigate('Lesson', { lessonId: item.nextLessonId! })
                  : () => navigation.navigate('CoursePlayer', { slug: item.course.slug })
              }
            />
          )}
          ListEmptyComponent={
            all.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="No courses yet"
                message="Courses you buy or enroll in will appear here."
                action="Browse courses"
                onAction={() => navigation.navigate('Courses', undefined)}
              />
            ) : filter === 'done' ? (
              <EmptyState
                icon={CheckCircle2}
                title="Nothing finished yet"
                message="Finish every lesson in a course and it shows up here."
              />
            ) : (
              <EmptyState
                icon={Trophy}
                title="All caught up"
                message="You've finished every course you have. Well done!"
              />
            )
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 },
  tabs: { marginTop: 16 },
  list: { padding: 20, paddingTop: 12, flexGrow: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
    overflow: 'hidden',
    ...shadow.card,
  },
  cardMain: { flexDirection: 'row', padding: 12, gap: 12 },
  pressed: { opacity: 0.85 },
  cover: { width: 92 },
  body: { flex: 1, gap: 6 },
  title: { fontSize: 15, fontWeight: '800', color: colors.text, lineHeight: 20 },
  instructor: { fontSize: 13, color: colors.textSecondary },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  doneText: { color: colors.success },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: '#FBFCFE',
  },
  access: { flex: 1, fontSize: 12, color: colors.muted },
  accessWarn: { color: '#B45309', fontWeight: '700' },
  resume: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  resumeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.successSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  donePillText: { color: colors.success, fontSize: 12, fontWeight: '800' },
});
