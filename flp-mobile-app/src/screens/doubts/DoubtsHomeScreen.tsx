import { MessageCircleQuestion } from 'lucide-react-native';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useMyCourses } from '../../api/hooks';
import type { TabScreenProps } from '../../navigation/types';
import { Card } from '../../ui/Card';
import { CourseCover } from '../../ui/CourseCover';
import { Screen } from '../../ui/Screen';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, typography } from '../../ui/theme';

// Doubts live inside each course (public Q&A), so this tab starts from the student's courses.
export function DoubtsHomeScreen({ navigation }: TabScreenProps<'Doubts'>) {
  const myCourses = useMyCourses();

  return (
    <Screen padded={false} background={colors.background}>
      <View style={styles.header}>
        <Text style={typography.display}>Doubts</Text>
        <Text style={styles.subtitle}>Ask questions and learn from answers in each course.</Text>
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
          renderItem={({ item }) => (
            <Card
              accessibilityLabel={`${item.course.title} Q&A`}
              onPress={() =>
                navigation.navigate('CourseDoubts', { courseId: item.course.id, courseTitle: item.course.title })
              }
              style={styles.card}
            >
              <CourseCover slug={item.course.slug} categorySlug={item.course.category?.slug} height={48} style={styles.cover} />
              <View style={styles.body}>
                <Text numberOfLines={2} style={styles.title}>
                  {item.course.title}
                </Text>
                <Text style={styles.meta}>Open course Q&A</Text>
              </View>
              <MessageCircleQuestion size={20} color={colors.primary} />
            </Card>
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
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 },
  subtitle: { fontSize: 15, color: colors.textSecondary, marginTop: 6 },
  list: { padding: 20, flexGrow: 1 },
  card: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12, marginBottom: 12 },
  cover: { width: 56 },
  body: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  meta: { fontSize: 13, color: colors.muted, marginTop: 2 },
});
