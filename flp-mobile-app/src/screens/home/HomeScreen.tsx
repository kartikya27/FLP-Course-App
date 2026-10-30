import { Search } from 'lucide-react-native';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useCategories, useCourses, useLiveClasses, useMyCourses } from '../../api/hooks';
import { firstName } from '../../lib/format';
import type { TabScreenProps } from '../../navigation/types';
import { useSession } from '../../state/session';
import { Avatar } from '../../ui/Avatar';
import { Chip } from '../../ui/Chip';
import { CourseCard } from '../../ui/CourseCard';
import { LiveClassCard } from '../../ui/LiveClassCard';
import { Screen } from '../../ui/Screen';
import { SectionHeader } from '../../ui/SectionHeader';
import { colors, radius, typography } from '../../ui/theme';

export function HomeScreen({ navigation }: TabScreenProps<'Home'>) {
  const profile = useSession(s => s.profile);
  const categories = useCategories();
  const myCourses = useMyCourses();
  const live = useLiveClasses('upcoming');
  const courses = useCourses();

  const refreshing = [categories, myCourses, live, courses].some(q => q.isRefetching);
  const refresh = () => {
    categories.refetch();
    myCourses.refetch();
    live.refetch();
    courses.refetch();
  };

  const inProgress = (myCourses.data ?? []).filter(m => m.progress.completedLessons < m.progress.totalLessons);
  const upcoming = (live.data ?? []).filter(c => c.status !== 'cancelled').slice(0, 5);
  const explore = courses.data?.pages[0]?.items.slice(0, 6) ?? [];

  return (
    <Screen scroll background={colors.background} refreshing={refreshing} onRefresh={refresh}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={typography.display}>Hi, {firstName(profile?.fullName)}</Text>
          <Text style={styles.subtitle}>What will you learn today?</Text>
        </View>
        <Avatar name={profile?.fullName ?? null} size={44} />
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

      {categories.data?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {categories.data.map(c => (
            <Chip key={c.id} label={c.name} onPress={() => navigation.navigate('Courses', { category: c.slug })} />
          ))}
        </ScrollView>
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
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  headerText: { flex: 1 },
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
  chips: { gap: 8, paddingTop: 14 },
  rail: { gap: 12, paddingRight: 20 },
});
