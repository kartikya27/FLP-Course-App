import { BookOpen } from 'lucide-react-native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useMyCourses } from '../../api/hooks';
import type { MyCourse } from '../../api/types';
import type { TabScreenProps } from '../../navigation/types';
import { Card } from '../../ui/Card';
import { CourseCover } from '../../ui/CourseCover';
import { ProgressBar } from '../../ui/ProgressBar';
import { Screen } from '../../ui/Screen';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, typography } from '../../ui/theme';

function percent(m: MyCourse) {
  return m.progress.totalLessons ? m.progress.completedLessons / m.progress.totalLessons : 0;
}

export function MyCoursesScreen({ navigation }: TabScreenProps<'MyCourses'>) {
  const myCourses = useMyCourses();

  return (
    <Screen padded={false} background={colors.background}>
      <View style={styles.header}>
        <Text style={typography.display}>My Courses</Text>
      </View>
      {myCourses.isPending ? (
        <LoadingView />
      ) : myCourses.isError ? (
        <ErrorView onRetry={() => myCourses.refetch()} />
      ) : (
        <FlatList
          data={myCourses.data}
          keyExtractor={m => m.course.id}
          contentContainerStyle={styles.list}
          refreshing={myCourses.isRefetching}
          onRefresh={() => myCourses.refetch()}
          renderItem={({ item }) => {
            const p = percent(item);
            return (
              <Card
                accessibilityLabel={item.course.title}
                onPress={() => navigation.navigate('CoursePlayer', { slug: item.course.slug })}
                style={styles.card}
              >
                <CourseCover
                  slug={item.course.slug}
                  categorySlug={item.course.category?.slug}
                  thumbnailUrl={item.course.thumbnailUrl}
                  height={72}
                  style={styles.cover}
                />
                <View style={styles.body}>
                  <Text numberOfLines={2} style={styles.title}>
                    {item.course.title}
                  </Text>
                  <Text style={styles.instructor}>{item.course.instructorName}</Text>
                  <ProgressBar value={p} />
                  <View style={styles.progressRow}>
                    <Text style={styles.progressText}>{p === 1 ? 'Completed' : `${Math.round(p * 100)}% complete`}</Text>
                    <Text style={styles.progressText}>
                      {item.progress.completedLessons}/{item.progress.totalLessons} lessons
                    </Text>
                  </View>
                </View>
              </Card>
            );
          }}
          ListEmptyComponent={
            <EmptyState
              icon={BookOpen}
              title="No courses yet"
              message="Courses you buy or enroll in will appear here."
              action="Browse courses"
              onAction={() => navigation.navigate('Courses', undefined)}
            />
          }
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  list: { padding: 20, paddingTop: 8, flexGrow: 1 },
  card: { flexDirection: 'row', padding: 12, gap: 12, marginBottom: 12 },
  cover: { width: 84 },
  body: { flex: 1, gap: 6 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  instructor: { fontSize: 13, color: colors.textSecondary },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { fontSize: 12, color: colors.muted },
});
