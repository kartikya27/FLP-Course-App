import { ChevronRight, MessageCircleQuestion } from 'lucide-react-native';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMyCourses } from '../../api/hooks';
import type { AppScreenProps } from '../../navigation/types';
import { CourseCover } from '../../ui/CourseCover';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
import { colors, radius, shadow } from '../../ui/theme';

// Doubts live inside each course (public Q&A), so this page starts from the student's courses.
export function DoubtsHomeScreen({ navigation }: AppScreenProps<'DoubtsHome'>) {
  const myCourses = useMyCourses();

  const intro = (
    <View style={styles.intro}>
      <View style={styles.introIcon}>
        <MessageCircleQuestion size={22} color={colors.primary} />
      </View>
      <View style={styles.introText}>
        <Text style={styles.introTitle}>Stuck on a lesson?</Text>
        <Text style={styles.introSub}>Pick a course to ask a doubt. Teachers and classmates answer.</Text>
      </View>
    </View>
  );

  if (myCourses.isPending) {
    return (
      <View style={styles.fill}>
        <View style={styles.list}>
          {intro}
          <ListSkeleton rows={3} />
        </View>
      </View>
    );
  }
  if (myCourses.isError) return <ErrorView onRetry={() => myCourses.refetch()} />;

  return (
    <FlatList
      style={styles.fill}
      data={myCourses.data}
      keyExtractor={m => m.course.id}
      contentContainerStyle={styles.list}
      refreshing={myCourses.isRefetching}
      onRefresh={() => {
        myCourses.refetch();
      }}
      ListHeaderComponent={myCourses.data.length ? intro : undefined}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.course.title} Q&A`}
          onPress={() =>
            navigation.navigate('CourseDoubts', { courseId: item.course.id, courseTitle: item.course.title })
          }
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        >
          <CourseCover
            slug={item.course.slug}
            categorySlug={item.course.category?.slug}
            thumbnailUrl={item.course.thumbnailUrl}
            height={56}
            style={styles.cover}
          />
          <View style={styles.body}>
            <Text numberOfLines={2} style={styles.title}>
              {item.course.title}
            </Text>
            <Text style={styles.meta}>Open course Q&A</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>
      )}
      ListEmptyComponent={
        <EmptyState
          icon={MessageCircleQuestion}
          title="No courses yet"
          message="Each course has its own Q&A. Enroll in a course to ask your first doubt."
          action="Browse courses"
          onAction={() => navigation.navigate('Courses', undefined)}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  list: { padding: 20, flexGrow: 1 },
  intro: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    marginBottom: 16,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  introIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introText: { flex: 1 },
  introTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  introSub: { fontSize: 13, color: colors.textSecondary, marginTop: 2, lineHeight: 18 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
    marginBottom: 12,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  pressed: { opacity: 0.85 },
  cover: { width: 72 },
  body: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.primary, fontWeight: '600', marginTop: 3 },
});
