import {
  BookOpen,
  Briefcase,
  HeartPulse,
  Megaphone,
  MessagesSquare,
  Radio,
  Search,
  Sparkles,
  Video as VideoIcon,
  type LucideIcon,
} from 'lucide-react-native';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCategories, useCourses, useLiveClasses, useMyBatches, useMyCourses } from '../../api/hooks';
import type { Batch } from '../../api/types';
import { FlpLogo, FlpMark } from '../../brand/FlpLogo';
import { NotificationBell } from '../../ui/NotificationBell';
import { firstName, formatWhen } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Avatar } from '../../ui/Avatar';
import { Gradient } from '../../ui/Gradient';
import { CourseCard } from '../../ui/CourseCard';
import { LiveClassCard } from '../../ui/LiveClassCard';
import { Screen } from '../../ui/Screen';
import { SectionHeader } from '../../ui/SectionHeader';
import { colors, radius, shadow, typography } from '../../ui/theme';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  business: Briefcase,
  wellness: HeartPulse,
  marketing: Megaphone,
  growth: Sparkles,
};

// The top card: the batch class that is live now, else the next one, else an invitation to explore.
function HeroCard({ batches, onOpenClass, onOpenBatch, onExplore }: {
  batches: Batch[];
  onOpenClass: (id: string) => void;
  onOpenBatch: (b: Batch) => void;
  onExplore: () => void;
}) {
  const live = batches.find(b => b.nextClass?.canJoin);
  const next = live ?? batches.find(b => b.nextClass);
  const cls = next?.nextClass;

  return (
    <Gradient from={colors.primaryDeep} to={colors.primary} style={styles.hero}>
      <View style={styles.heroMark} pointerEvents="none">
        <FlpMark size={150} />
      </View>
      {cls && next ? (
        <>
          <View style={styles.heroTag}>
            {live ? <View style={styles.liveDot} /> : <Radio size={13} color="#FFFFFF" />}
            <Text style={styles.heroTagText}>{live ? 'Live now' : `Next class, ${formatWhen(cls.startsAt)}`}</Text>
          </View>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {cls.title}
          </Text>
          <Text style={styles.heroSub} numberOfLines={1}>
            {next.name} with {next.teacher.fullName}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={live ? 'Join class' : 'Open batch'}
            onPress={() => (live ? onOpenClass(cls.id) : onOpenBatch(next))}
            style={styles.heroButton}
          >
            {live ? <VideoIcon size={16} color={colors.primaryDeep} /> : null}
            <Text style={styles.heroButtonText}>{live ? 'Join class' : 'Open batch'}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.heroTitle}>Learn a skill that pays.</Text>
          <Text style={styles.heroSub}>Courses and live classes from FLP's coaches.</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Explore courses" onPress={onExplore} style={styles.heroButton}>
            <BookOpen size={16} color={colors.primaryDeep} />
            <Text style={styles.heroButtonText}>Explore courses</Text>
          </Pressable>
        </>
      )}
    </Gradient>
  );
}

export function HomeScreen({ navigation }: TabScreenProps<'Home'>) {
  const profile = useSession(s => s.profile);
  const categories = useCategories();
  const myCourses = useMyCourses();
  const live = useLiveClasses('upcoming');
  const courses = useCourses();
  const batches = useMyBatches();

  const refreshing = [categories, myCourses, live, courses, batches].some(q => q.isRefetching);
  const refresh = () => {
    categories.refetch();
    myCourses.refetch();
    live.refetch();
    courses.refetch();
    batches.refetch();
  };
  const myBatches = batches.data ?? [];
  const unreadBatch = myBatches.find(b => b.unreadCount > 0);

  const inProgress = (myCourses.data ?? []).filter(m => m.progress.completedLessons < m.progress.totalLessons);
  const upcoming = (live.data ?? []).filter(c => c.status !== 'cancelled').slice(0, 5);
  const explore = courses.data?.pages[0]?.items.slice(0, 6) ?? [];

  return (
    <Screen scroll background={colors.background} refreshing={refreshing} onRefresh={refresh}>
      <View style={styles.brandBar}>
        <FlpLogo height={34} />
        <View style={styles.brandActions}>
          <NotificationBell onPress={() => navigation.navigate('Notifications')} />
          <Avatar name={profile?.fullName ?? null} size={40} />
        </View>
      </View>
      <View style={styles.header}>
        <Text style={typography.display}>Hi, {firstName(profile?.fullName)}</Text>
        <Text style={styles.subtitle}>What will you learn today?</Text>
      </View>

      <Pressable
        accessibilityRole="search"
        accessibilityLabel="Search courses"
        onPress={() => navigation.navigate('Courses', undefined)}
        style={styles.search}
      >
        <Search size={18} color={colors.muted} />
        <Text style={styles.searchText}>Search courses</Text>
      </Pressable>

      <HeroCard
        batches={myBatches}
        onOpenClass={id => navigation.navigate('LiveClass', { id })}
        onOpenBatch={b => navigation.navigate('Batch', { id: b.id, name: b.name })}
        onExplore={() => navigation.navigate('Courses', undefined)}
      />

      {unreadBatch ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${unreadBatch.unreadCount} new messages from ${unreadBatch.teacher.fullName}`}
          onPress={() => navigation.navigate('Batch', { id: unreadBatch.id, name: unreadBatch.name })}
          style={styles.inbox}
        >
          <View style={styles.inboxIcon}>
            <MessagesSquare size={18} color={colors.brandGreen} />
          </View>
          <View style={styles.inboxText}>
            <Text style={styles.inboxTitle}>
              {unreadBatch.unreadCount} new {unreadBatch.unreadCount === 1 ? 'message' : 'messages'} from {unreadBatch.teacher.fullName}
            </Text>
            <Text style={styles.inboxSub} numberOfLines={1}>
              {unreadBatch.lastMessage?.body ?? unreadBatch.name}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {categories.data?.length ? (
        <>
          <SectionHeader title="Browse by topic" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
            {categories.data.map(c => {
              const Icon = CATEGORY_ICONS[c.slug] ?? BookOpen;
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="button"
                  accessibilityLabel={c.name}
                  onPress={() => navigation.navigate('Courses', { category: c.slug })}
                  style={styles.tile}
                >
                  <View style={styles.tileIcon}>
                    <Icon size={22} color={colors.primary} />
                  </View>
                  <Text style={styles.tileText} numberOfLines={2}>
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      {inProgress.length ? (
        <>
          <SectionHeader title="Continue learning" action="See all" onAction={() => navigation.navigate('MyCourses')} />
          <FlatList
            horizontal
            data={inProgress}
            keyExtractor={m => m.course.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
            renderItem={({ item }) => (
              <CourseCard
                layout="tile"
                course={item.course}
                progress={item.progress.totalLessons ? item.progress.completedLessons / item.progress.totalLessons : 0}
                onPress={() => navigation.navigate('CoursePlayer', { slug: item.course.slug })}
              />
            )}
          />
        </>
      ) : null}

      {upcoming.length ? (
        <>
          <SectionHeader title="Live classes" action="See all" onAction={() => navigation.navigate('Live')} />
          <FlatList
            horizontal
            data={upcoming}
            keyExtractor={c => c.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.rail}
            renderItem={({ item }) => (
              <LiveClassCard compact liveClass={item} onPress={() => navigation.navigate('LiveClass', { id: item.id })} />
            )}
          />
        </>
      ) : null}

      <SectionHeader title="Explore courses" action="See all" onAction={() => navigation.navigate('Courses', undefined)} />
      {explore.map(course => (
        <CourseCard
          key={course.id}
          course={course}
          onPress={() => navigation.navigate('CourseDetail', { slug: course.slug })}
        />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  header: { marginBottom: 16 },
  subtitle: { fontSize: 15, color: colors.textSecondary, marginTop: 4 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchText: { fontSize: 15, color: colors.muted },
  hero: { marginTop: 18, borderRadius: radius.xl, padding: 20, minHeight: 168, overflow: 'hidden', gap: 6 },
  heroMark: { position: 'absolute', right: -34, bottom: -34, opacity: 0.13 },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandGreen },
  heroTagText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', opacity: 0.9 },
  heroTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', lineHeight: 28, maxWidth: '88%' },
  heroSub: { color: colors.onPrimaryMuted, fontSize: 14 },
  heroButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  heroButtonText: { color: colors.primaryDeep, fontSize: 14, fontWeight: '800' },
  inbox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#BFE3D3',
  },
  inboxIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inboxText: { flex: 1 },
  inboxTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  inboxSub: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  tiles: { gap: 10, paddingRight: 20 },
  tile: {
    width: 96,
    padding: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    alignItems: 'flex-start',
    gap: 10,
    ...shadow.card,
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileText: { fontSize: 13, fontWeight: '700', color: colors.text },
  rail: { gap: 12, paddingRight: 20 },
});
