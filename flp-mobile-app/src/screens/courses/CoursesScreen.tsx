import { Search, SearchX } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useCategories, useCourses } from '../../api/hooks';
import type { AppScreenProps } from '../../navigation/types';
import { Chip } from '../../ui/Chip';
import { CourseCard } from '../../ui/CourseCard';
import { EmptyState, ErrorView, LoadingView } from '../../ui/StateViews';
import { colors, radius } from '../../ui/theme';

export function CoursesScreen({ navigation, route }: AppScreenProps<'Courses'>) {
  const [category, setCategory] = useState(route.params?.category);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const categories = useCategories();
  const courses = useCourses({ category, search: search || undefined });

  // Search as the student types, without a request per keystroke.
  useEffect(() => {
    const id = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text]);

  const items = courses.data?.pages.flatMap(p => p.items) ?? [];

  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <View style={styles.search}>
          <Search size={18} color={colors.muted} />
          <TextInput
            accessibilityLabel="Search courses"
            placeholder="Search courses"
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            returnKeyType="search"
            style={styles.input}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All" selected={!category} onPress={() => setCategory(undefined)} />
          {(categories.data ?? []).map(c => (
            <Chip key={c.id} label={c.name} selected={category === c.slug} onPress={() => setCategory(c.slug)} />
          ))}
        </ScrollView>
      </View>

      {courses.isPending ? (
        <LoadingView />
      ) : courses.isError ? (
        <ErrorView onRetry={() => courses.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={c => c.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <CourseCard course={item} onPress={() => navigation.navigate('CourseDetail', { slug: item.slug })} />
          )}
          onEndReached={() => courses.hasNextPage && courses.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={courses.isFetchingNextPage ? <ActivityIndicator color={colors.primary} /> : undefined}
          ListEmptyComponent={
            <EmptyState icon={SearchX} title="No courses found" message="Try another search or category." />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  top: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4, backgroundColor: colors.background },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, height: 46, fontSize: 15, color: colors.text },
  chips: { gap: 8, paddingVertical: 12 },
  list: { padding: 20, paddingTop: 8, flexGrow: 1 },
});
