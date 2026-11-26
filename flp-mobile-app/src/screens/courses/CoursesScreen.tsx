import { Search, SearchX, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useCategories, useCourses } from '../../api/hooks';
import { plural } from '../../lib/format';
import type { AppScreenProps } from '../../navigation/types';
import { Chip } from '../../ui/Chip';
import { CourseCard } from '../../ui/CourseCard';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorView } from '../../ui/StateViews';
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
  const total = courses.data?.pages[0]?.total ?? 0;
  const filtered = Boolean(category || search);

  const clearSearch = () => {
    setText('');
    setSearch('');
  };
  const showAll = () => {
    clearSearch();
    setCategory(undefined);
  };

  return (
    <View style={styles.fill}>
      <View style={styles.top}>
        <View style={styles.search}>
          <Search size={18} color={colors.muted} />
          <TextInput
            accessibilityLabel="Search courses"
            placeholder="Search courses, topics or teachers"
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            returnKeyType="search"
            autoCorrect={false}
            onSubmitEditing={() => setSearch(text.trim())}
            style={styles.input}
          />
          {text ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={clearSearch}
              hitSlop={10}
              style={styles.clear}
            >
              <X size={14} color="#FFFFFF" />
            </Pressable>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="All" selected={!category} onPress={() => setCategory(undefined)} />
          {(categories.data ?? []).map(c => (
            <Chip key={c.id} label={c.name} selected={category === c.slug} onPress={() => setCategory(c.slug)} />
          ))}
        </ScrollView>
      </View>

      {courses.isPending ? (
        <View style={styles.list}>
          <ListSkeleton rows={5} />
        </View>
      ) : courses.isError ? (
        <ErrorView onRetry={() => courses.refetch()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={c => c.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshing={courses.isRefetching && !courses.isFetchingNextPage}
          onRefresh={() => {
            courses.refetch();
          }}
          ListHeaderComponent={
            items.length ? (
              <View style={styles.countRow}>
                <Text style={styles.count}>{plural(total, 'course')}</Text>
                {search ? <Text style={styles.countFor} numberOfLines={1}>{`for “${search}”`}</Text> : null}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => (
            <CourseCard course={item} onPress={() => navigation.navigate('CourseDetail', { slug: item.slug })} />
          )}
          onEndReached={() => courses.hasNextPage && !courses.isFetchingNextPage && courses.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            courses.isFetchingNextPage ? (
              <ActivityIndicator accessibilityLabel="Loading more" color={colors.primary} />
            ) : undefined
          }
          ListEmptyComponent={
            <EmptyState
              icon={SearchX}
              title="No courses found"
              message={filtered ? 'Try another word or topic.' : 'New courses are on the way. Check back soon.'}
              action={filtered ? 'Show all courses' : undefined}
              onAction={filtered ? showAll : undefined}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
  top: {
    paddingHorizontal: 20,
    paddingTop: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { flex: 1, height: 46, fontSize: 15, color: colors.text },
  clear: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: { gap: 8, paddingVertical: 12, paddingRight: 20 },
  list: { padding: 20, paddingTop: 14, flexGrow: 1 },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  count: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  countFor: { flex: 1, fontSize: 13, color: colors.muted },
});
