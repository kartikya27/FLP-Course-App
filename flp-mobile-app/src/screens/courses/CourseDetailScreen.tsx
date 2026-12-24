import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Infinity as InfinityIcon,
  Lock,
  MessageCircleQuestion,
  PlayCircle,
  Share2,
  Smartphone,
  Video as VideoIcon,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useCourse } from '../../api/hooks';
import type { CourseDetail, LessonSummary } from '../../api/types';
import { formatDuration, formatPrice, formatWhen, plural } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { BottomBar } from '../../ui/BottomBar';
import { Button } from '../../ui/Button';
import { CourseCover } from '../../ui/CourseCover';
import { ProgressBar } from '../../ui/ProgressBar';
import { SkeletonBlock } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

const LONG_DESCRIPTION = 260;

function LessonIcon({ lesson }: { lesson: LessonSummary }) {
  if (lesson.isCompleted) return <CheckCircle2 size={20} color={colors.success} />;
  if (lesson.isLocked) return <Lock size={18} color={colors.muted} />;
  if (lesson.type === 'video') return <PlayCircle size={20} color={colors.primary} />;
  return <FileText size={19} color={colors.primary} />;
}

const lessonKind = (l: LessonSummary) => (l.type === 'video' ? 'Video' : l.type === 'pdf' ? 'PDF' : 'Reading');

function accessText(c: CourseDetail) {
  if (!c.validityDays) return 'Lifetime';
  if (c.validityDays % 365 === 0) return plural(c.validityDays / 365, 'year');
  return plural(c.validityDays, 'day');
}

function Stat({ icon: Icon, value, label }: { icon: LucideIcon; value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Icon size={18} color={colors.primary} />
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Included({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <View style={styles.included}>
      <Icon size={17} color={colors.brandGreen} />
      <Text style={styles.includedText}>{text}</Text>
    </View>
  );
}

function ShareButton({ title }: { title: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Share course"
      hitSlop={10}
      onPress={() => Share.share({ message: `Check out “${title}” on the FLP Worldwide app.` }).catch(() => undefined)}
    >
      <Share2 size={20} color={colors.text} />
    </Pressable>
  );
}

const shareButton = (title: string) => () => <ShareButton title={title} />;

function DetailSkeleton() {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.fill}>
      <SkeletonBlock height={210} rounded={0} />
      <View style={styles.skeletonBody}>
        <SkeletonBlock width={110} height={12} />
        <SkeletonBlock width="90%" height={24} />
        <SkeletonBlock width="70%" />
        <SkeletonBlock height={74} rounded={radius.lg} />
        <SkeletonBlock height={64} rounded={radius.lg} />
      </View>
    </View>
  );
}

export function CourseDetailScreen({ navigation, route }: AppScreenProps<'CourseDetail'>) {
  const { slug } = route.params;
  const course = useCourse(slug);
  const [notice, setNotice] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showFullAbout, setShowFullAbout] = useState(false);
  const [teacherBioOpen, setTeacherBioOpen] = useState(false);
  const title = course.data?.title;

  useEffect(() => {
    if (!title) return;
    navigation.setOptions({ headerRight: shareButton(title) });
  }, [title, navigation]);

  if (course.isPending) return <DetailSkeleton />;
  if (course.isError) return <ErrorView onRetry={() => course.refetch()} />;
  const c = course.data;

  const lessons = c.sections.flatMap(s => s.lessons);
  const videos = lessons.filter(l => l.type === 'video').length;
  const readings = lessons.length - videos;
  const previews = lessons.filter(l => l.isFreePreview).length;
  const progress = c.progress?.totalLessons ? c.progress.completedLessons / c.progress.totalLessons : 0;
  const longAbout = c.description.length > LONG_DESCRIPTION;

  const toggleSection = (id: string) =>
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openLesson = (lesson: LessonSummary) => {
    if (lesson.isLocked) {
      setNotice(
        lesson.lockReason === 'finish_previous'
          ? 'Lessons open in order. Finish the lesson before this one to unlock it.'
          : 'Buy the course to unlock this lesson.',
      );
      return;
    }
    setNotice(null);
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
    <View style={styles.fill}>
      <ScrollView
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
        <CourseCover
          slug={c.slug}
          categorySlug={c.category?.slug}
          thumbnailUrl={c.thumbnailUrl}
          height={210}
          style={styles.cover}
        />

        <View style={styles.body}>
          <View style={styles.tags}>
            {c.category ? <Badge label={c.category.name.toUpperCase()} tone="primary" /> : null}
            {c.isEnrolled ? <Badge label="ENROLLED" tone="success" /> : null}
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {c.title}
          </Text>
          <Text style={styles.short}>{c.shortDescription}</Text>

          <View style={styles.stats}>
            <Stat icon={PlayCircle} value={plural(c.lessonCount, 'lesson')} label="Lessons" />
            <View style={styles.statDivider} />
            <Stat icon={Clock} value={formatDuration(c.totalDurationSeconds) || '—'} label="Duration" />
            <View style={styles.statDivider} />
            <Stat icon={InfinityIcon} value={accessText(c)} label="Access" />
          </View>

          {c.isEnrolled && c.progress ? (
            <View style={styles.progressCard}>
              <View style={styles.progressTop}>
                <Text style={styles.progressTitle}>Your progress</Text>
                <Text style={styles.progressPercent}>{Math.round(progress * 100)}%</Text>
              </View>
              <ProgressBar value={progress} height={8} />
              <Text style={styles.progressText}>
                {c.progress.completedLessons} of {c.progress.totalLessons} lessons completed
              </Text>
            </View>
          ) : null}

          <View style={styles.teacher}>
            <View style={styles.teacherTop}>
              <Avatar name={c.teacher?.name ?? c.instructorName} size={48} staff photoUrl={c.teacher?.photoUrl} />
              <View style={styles.teacherText}>
                <Text style={styles.teacherLabel}>Your teacher</Text>
                <Text style={styles.teacherName}>{c.teacher?.name ?? c.instructorName}</Text>
                {c.teacher?.headline ? <Text style={styles.teacherHeadline}>{c.teacher.headline}</Text> : null}
              </View>
            </View>
            {c.teacher?.bio ? (
              <Text style={styles.teacherBio} numberOfLines={teacherBioOpen ? undefined : 3}>
                {c.teacher.bio}
              </Text>
            ) : null}
            {c.teacher?.bio && c.teacher.bio.length > 140 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setTeacherBioOpen(open => !open)}
                hitSlop={8}
                style={styles.teacherMore}
              >
                <Text style={styles.teacherMoreText}>{teacherBioOpen ? 'Show less' : 'Read more'}</Text>
              </Pressable>
            ) : null}
          </View>

          <Text accessibilityRole="header" style={styles.heading}>
            This course includes
          </Text>
          <View style={styles.includes}>
            {videos ? <Included icon={VideoIcon} text={`${plural(videos, 'video lesson')} to watch any time`} /> : null}
            {readings ? <Included icon={FileText} text={`${plural(readings, 'reading')} and notes`} /> : null}
            {c.liveClasses.length ? (
              <Included icon={CalendarClock} text={plural(c.liveClasses.length, 'live class', 'live classes')} />
            ) : null}
            <Included icon={MessageCircleQuestion} text="Doubt support in the course Q&A" />
            <Included
              icon={Smartphone}
              text={c.validityDays ? `Access for ${plural(c.validityDays, 'day')}` : 'Lifetime access on your phone'}
            />
          </View>

          <Text accessibilityRole="header" style={styles.heading}>
            About this course
          </Text>
          <Text style={styles.about} numberOfLines={longAbout && !showFullAbout ? 5 : undefined}>
            {c.description}
          </Text>
          {longAbout ? (
            <Pressable accessibilityRole="button" onPress={() => setShowFullAbout(v => !v)} hitSlop={8}>
              <Text style={styles.link}>{showFullAbout ? 'Show less' : 'Read more'}</Text>
            </Pressable>
          ) : null}

          <View style={styles.contentHeader}>
            <Text accessibilityRole="header" style={styles.heading}>
              Course content
            </Text>
            <Text style={styles.contentMeta}>
              {plural(c.sections.length, 'section')} · {plural(lessons.length, 'lesson')}
              {c.totalDurationSeconds ? ` · ${formatDuration(c.totalDurationSeconds)}` : ''}
            </Text>
            {!c.isEnrolled && previews ? (
              <Text style={styles.previewHint}>Lessons marked Free preview can be watched before you buy.</Text>
            ) : null}
          </View>

          {c.sections.map((section, index) => {
            const open = !collapsed.has(section.id);
            const seconds = section.lessons.reduce((sum, l) => sum + (l.durationSeconds ?? 0), 0);
            return (
              <View key={section.id} style={styles.section}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${section.title}, ${plural(section.lessons.length, 'lesson')}`}
                  accessibilityState={{ expanded: open }}
                  onPress={() => toggleSection(section.id)}
                  style={styles.sectionHeader}
                >
                  <View style={styles.sectionNumber}>
                    <Text style={styles.sectionNumberText}>{index + 1}</Text>
                  </View>
                  <View style={styles.sectionText}>
                    <Text style={styles.sectionTitle}>{section.title}</Text>
                    <Text style={styles.sectionMeta}>
                      {plural(section.lessons.length, 'lesson')}
                      {seconds ? ` · ${formatDuration(seconds)}` : ''}
                    </Text>
                  </View>
                  {open ? (
                    <ChevronDown size={18} color={colors.muted} />
                  ) : (
                    <ChevronRight size={18} color={colors.muted} />
                  )}
                </Pressable>
                {open
                  ? section.lessons.map(lesson => (
                      <Pressable
                        key={lesson.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${lesson.title}${lesson.isLocked ? ', locked' : ''}`}
                        onPress={() => openLesson(lesson)}
                        style={({ pressed }) => [styles.lesson, pressed && styles.pressed]}
                      >
                        <LessonIcon lesson={lesson} />
                        <View style={styles.lessonBody}>
                          <Text style={[styles.lessonTitle, lesson.isLocked && styles.lockedTitle]}>
                            {lesson.title}
                          </Text>
                          <Text style={styles.lessonMeta}>
                            {lessonKind(lesson)}
                            {lesson.durationSeconds ? ` · ${formatDuration(lesson.durationSeconds)}` : ''}
                          </Text>
                        </View>
                        {lesson.isFreePreview && !c.isEnrolled ? <Badge label="FREE PREVIEW" tone="success" /> : null}
                      </Pressable>
                    ))
                  : null}
              </View>
            );
          })}

          {c.liveClasses.length ? (
            <>
              <Text accessibilityRole="header" style={styles.heading}>
                Live classes in this course
              </Text>
              {c.liveClasses.map(lc => (
                <Pressable
                  key={lc.id}
                  accessibilityRole="button"
                  accessibilityLabel={lc.title}
                  onPress={() => navigation.navigate('LiveClass', { id: lc.id })}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                >
                  <View style={[styles.rowIcon, lc.status === 'live' && styles.rowIconLive]}>
                    <CalendarClock size={18} color={lc.status === 'live' ? colors.live : colors.primary} />
                  </View>
                  <View style={styles.lessonBody}>
                    <Text style={styles.lessonTitle}>{lc.title}</Text>
                    <Text style={styles.lessonMeta}>
                      {lc.status === 'live' ? 'Live now' : formatWhen(lc.startsAt)} · {lc.durationMinutes} min
                    </Text>
                  </View>
                  <ChevronRight size={18} color={colors.muted} />
                </Pressable>
              ))}
            </>
          ) : null}

          {c.isEnrolled ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Course Q&A"
              onPress={() => navigation.navigate('CourseDoubts', { courseId: c.id, courseTitle: c.title })}
              style={({ pressed }) => [styles.qa, pressed && styles.pressed]}
            >
              <View style={styles.rowIcon}>
                <MessageCircleQuestion size={18} color={colors.primary} />
              </View>
              <View style={styles.lessonBody}>
                <Text style={styles.lessonTitle}>Course Q&A</Text>
                <Text style={styles.lessonMeta}>Ask a doubt or read answers from other students</Text>
              </View>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <BottomBar>
        {notice ? (
          <View accessibilityRole="alert" style={styles.notice}>
            <Lock size={15} color="#B45309" />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}
        {c.isEnrolled ? (
          <Button
            title="Continue learning"
            icon={PlayCircle}
            onPress={() => navigation.navigate('CoursePlayer', { slug: c.slug })}
            style={styles.footerButton}
          />
        ) : (
          <View style={styles.buyRow}>
            <View>
              <Text style={styles.priceLabel}>{c.pricePaise === 0 ? 'Price' : 'One-time price'}</Text>
              <Text style={styles.price}>{formatPrice(c.pricePaise)}</Text>
            </View>
            <Button title={c.pricePaise === 0 ? 'Enroll for free' : 'Buy now'} onPress={buy} style={styles.buyButton} />
          </View>
        )}
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface },
  content: { paddingBottom: 32 },
  cover: { borderRadius: 0 },
  skeletonBody: { padding: 20, gap: 12 },
  body: {
    marginTop: -22,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  tags: { flexDirection: 'row', gap: 6 },
  title: { fontSize: 24, fontWeight: '800', color: colors.text, marginTop: 10, lineHeight: 30, letterSpacing: -0.3 },
  short: { fontSize: 15, color: colors.textSecondary, lineHeight: 22, marginTop: 6 },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    paddingVertical: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stat: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 4 },
  statValue: { fontSize: 14, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 11, fontWeight: '600', color: colors.muted },
  statDivider: { width: 1, height: 34, backgroundColor: colors.border },
  progressCard: {
    marginTop: 16,
    padding: 16,
    gap: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.brandGreenSoft,
  },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between' },
  progressTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  progressPercent: { fontSize: 14, fontWeight: '800', color: colors.success },
  progressText: { fontSize: 13, color: colors.textSecondary },
  teacher: {
    gap: 10,
    marginTop: 16,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  teacherTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  teacherText: { flex: 1 },
  teacherHeadline: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  teacherBio: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  teacherMore: { alignSelf: 'flex-start' },
  teacherMoreText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  teacherLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.3 },
  teacherName: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 2 },
  heading: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 26, marginBottom: 10 },
  includes: { gap: 10 },
  included: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  includedText: { flex: 1, fontSize: 15, color: colors.text },
  about: { fontSize: 15, color: colors.textSecondary, lineHeight: 23 },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary, marginTop: 6 },
  contentHeader: { marginBottom: 4 },
  contentMeta: { fontSize: 13, color: colors.muted, marginTop: -6 },
  previewHint: { fontSize: 13, color: colors.success, marginTop: 6, fontWeight: '600' },
  section: {
    marginTop: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: colors.background,
  },
  sectionNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionNumberText: { fontSize: 13, fontWeight: '800', color: colors.primary },
  sectionText: { flex: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  sectionMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  pressed: { opacity: 0.7 },
  lessonBody: { flex: 1 },
  lessonTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  lockedTitle: { color: colors.textSecondary },
  lessonMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconLive: { backgroundColor: colors.liveSoft },
  qa: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 22,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    marginBottom: 10,
  },
  noticeText: { flex: 1, fontSize: 13, color: '#92400E', fontWeight: '700' },
  buyRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  priceLabel: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  price: { fontSize: 24, fontWeight: '800', color: colors.text },
  buyButton: { flex: 1, marginTop: 0 },
  footerButton: { marginTop: 0 },
});
