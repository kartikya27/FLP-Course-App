import {
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  Infinity as InfinityIcon,
  Lock,
  MessageCircleQuestion,
  PlayCircle,
  User,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCourse } from '../../api/hooks';
import type { LessonSummary } from '../../api/types';
import { formatDuration, formatPrice, formatWhen } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { CourseCover } from '../../ui/CourseCover';
import { ListRow } from '../../ui/ListRow';
import { ProgressBar } from '../../ui/ProgressBar';
import { ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius, typography } from '../../ui/theme';

function LessonIcon({ lesson }: { lesson: LessonSummary }) {
  if (lesson.isCompleted) return <CheckCircle2 size={20} color={colors.success} />;
  if (lesson.isLocked) return <Lock size={18} color={colors.muted} />;
  if (lesson.type === 'video') return <PlayCircle size={20} color={colors.primary} />;
  return <FileText size={19} color={colors.primary} />;
}

export function CourseDetailScreen({ navigation, route }: AppScreenProps<'CourseDetail'>) {
  const { slug } = route.params;
  const course = useCourse(slug);
  const [notice, setNotice] = useState<string | null>(null);

  if (course.isPending) return <LoadingView />;
  if (course.isError) return <ErrorView onRetry={() => course.refetch()} />;
  const c = course.data;

  const openLesson = (lesson: LessonSummary) => {
    if (lesson.isLocked) {
      setNotice('Buy the course to unlock this lesson.');
      return;
    }
    navigation.navigate('Lesson', { lessonId: lesson.id });
  };

  const buy = () =>
    navigation.navigate('Checkout', {
      kind: 'course',
      courseId: c.id,
      slug: c.slug,
      title: c.title,
      pricePaise: c.pricePaise,
    });

  return (
    <SafeAreaView style={styles.fill} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <CourseCover slug={c.slug} categorySlug={c.category?.slug} thumbnailUrl={c.thumbnailUrl} height={190} />
        {c.category ? <Text style={styles.category}>{c.category.name.toUpperCase()}</Text> : null}
        <Text style={[typography.title, styles.title]}>{c.title}</Text>
        <Text style={typography.text}>{c.shortDescription}</Text>

        <View style={styles.metaGrid}>
          <View style={styles.meta}>
            <User size={15} color={colors.muted} />
            <Text style={styles.metaText}>{c.instructorName}</Text>
          </View>
          <View style={styles.meta}>
            <PlayCircle size={15} color={colors.muted} />
            <Text style={styles.metaText}>{c.lessonCount} lessons</Text>
          </View>
          {c.totalDurationSeconds ? (
            <View style={styles.meta}>
              <Clock size={15} color={colors.muted} />
              <Text style={styles.metaText}>{formatDuration(c.totalDurationSeconds)}</Text>
            </View>
          ) : null}
          <View style={styles.meta}>
            <InfinityIcon size={15} color={colors.muted} />
            <Text style={styles.metaText}>
              {c.validityDays ? `Access for ${c.validityDays} days` : 'Lifetime access'}
            </Text>
          </View>
        </View>

        {c.isEnrolled && c.progress ? (
          <Card style={styles.progressCard}>
            <Text style={styles.progressTitle}>Your progress</Text>
            <ProgressBar value={c.progress.totalLessons ? c.progress.completedLessons / c.progress.totalLessons : 0} height={8} />
            <Text style={styles.progressText}>
              {c.progress.completedLessons} of {c.progress.totalLessons} lessons completed
            </Text>
          </Card>
        ) : null}

        <Text style={[typography.heading, styles.section]}>About this course</Text>
        <Text style={typography.text}>{c.description}</Text>

        <Text style={[typography.heading, styles.section]}>Course content</Text>
        {notice ? (
          <View accessibilityRole="alert" style={styles.notice}>
            <Lock size={16} color="#B45309" />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {c.sections.map(section => (
          <View key={section.id} style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.lessons.map(lesson => (
              <Pressable
                key={lesson.id}
                accessibilityRole="button"
                accessibilityLabel={`${lesson.title}${lesson.isLocked ? ', locked' : ''}`}
                onPress={() => openLesson(lesson)}
                style={({ pressed }) => [styles.lesson, pressed && styles.pressed]}
              >
                <LessonIcon lesson={lesson} />
                <View style={styles.lessonBody}>
                  <Text style={[styles.lessonTitle, lesson.isLocked && styles.lockedTitle]}>{lesson.title}</Text>
                  <Text style={styles.lessonMeta}>
                    {lesson.type === 'video' ? 'Video' : lesson.type === 'pdf' ? 'PDF' : 'Reading'}
                    {lesson.durationSeconds ? ` · ${formatDuration(lesson.durationSeconds)}` : ''}
                  </Text>
                </View>
                {lesson.isFreePreview && !c.isEnrolled ? <Badge label="PREVIEW" tone="primary" /> : null}
              </Pressable>
            ))}
          </View>
        ))}

        {c.liveClasses.length ? (
          <>
            <Text style={[typography.heading, styles.section]}>Live classes included</Text>
            {c.liveClasses.map(lc => (
              <ListRow
                key={lc.id}
                icon={CalendarClock}
                title={lc.title}
                subtitle={formatWhen(lc.startsAt)}
                onPress={() => navigation.navigate('LiveClass', { id: lc.id })}
              />
            ))}
          </>
        ) : null}

        {c.isEnrolled ? (
          <>
            <Text style={[typography.heading, styles.section]}>Questions?</Text>
            <ListRow
              icon={MessageCircleQuestion}
              title="Course Q&A"
              subtitle="Ask a doubt or read answers from other students"
              onPress={() => navigation.navigate('CourseDoubts', { courseId: c.id, courseTitle: c.title })}
            />
          </>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {c.isEnrolled ? (
          <Button
            title="Continue learning"
            onPress={() => navigation.navigate('CoursePlayer', { slug: c.slug })}
            style={styles.footerButton}
          />
        ) : (
          <>
            <View>
              <Text style={styles.priceLabel}>{c.pricePaise === 0 ? 'Price' : 'One-time price'}</Text>
              <Text style={styles.price}>{formatPrice(c.pricePaise)}</Text>
            </View>
            <Button
              title={c.pricePaise === 0 ? 'Enroll for free' : 'Buy now'}
              onPress={buy}
              style={styles.footerButton}
            />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { padding: 20, paddingBottom: 40 },
  category: { fontSize: 12, fontWeight: '700', color: colors.primary, letterSpacing: 0.5, marginTop: 16 },
  title: { marginTop: 4 },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 13, color: colors.textSecondary },
  progressCard: { padding: 16, gap: 10, marginTop: 20 },
  progressTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  progressText: { fontSize: 13, color: colors.textSecondary },
  section: { marginTop: 28, marginBottom: 10 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.accentSoft,
    padding: 12,
    borderRadius: radius.md,
    marginBottom: 12,
  },
  noticeText: { flex: 1, fontSize: 14, color: '#92400E', fontWeight: '600' },
  sectionBlock: { marginBottom: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.muted, marginBottom: 4, letterSpacing: 0.3 },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { opacity: 0.7 },
  lessonBody: { flex: 1 },
  lessonTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  lockedTitle: { color: colors.textSecondary },
  lessonMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  footerButton: { flex: 1, marginTop: 0 },
  priceLabel: { fontSize: 12, color: colors.muted },
  price: { fontSize: 22, fontWeight: '800', color: colors.text },
});
