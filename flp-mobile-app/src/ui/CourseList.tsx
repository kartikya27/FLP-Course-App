import type { UseQueryResult } from '@tanstack/react-query';
import { ActivityIndicator, FlatList, Image, StyleSheet, Text, View } from 'react-native';
import type { CourseCard } from '../lib/courses';
import { Button } from './Button';
import { colors, typography } from './theme';

interface CourseListProps<T extends CourseCard> {
  query: UseQueryResult<T[]>;
  emptyText: string;
  // Small line under the title, e.g. "24 students".
  detail: (course: T) => string | null;
}

export function CourseList<T extends CourseCard>({ query, emptyText, detail }: CourseListProps<T>) {
  if (query.isPending) {
    return <ActivityIndicator accessibilityLabel="Loading courses" color={colors.primary} />;
  }
  // With courses already on screen, a failed refresh keeps showing them.
  if (!query.data) {
    return (
      <View>
        <Text style={typography.body}>Your courses could not be loaded. Check your connection.</Text>
        <Button title="Try again" onPress={() => query.refetch()} loading={query.isFetching} />
      </View>
    );
  }

  return (
    <FlatList
      data={query.data}
      keyExtractor={course => course.id}
      refreshing={query.isRefetching}
      onRefresh={() => query.refetch()}
      ListEmptyComponent={<Text style={typography.body}>{emptyText}</Text>}
      renderItem={({ item }) => {
        const line = detail(item);
        return (
          <View style={styles.card}>
            {item.thumbnailUrl && (
              <Image source={{ uri: item.thumbnailUrl }} style={styles.thumbnail} accessible={false} />
            )}
            <Text style={styles.title}>{item.title}</Text>
            {item.shortDescription && <Text style={styles.text}>{item.shortDescription}</Text>}
            {item.instructorName && <Text style={styles.text}>By {item.instructorName}</Text>}
            {line && <Text style={styles.detail}>{line}</Text>}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  thumbnail: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 14, color: colors.muted, marginTop: 4 },
  detail: { fontSize: 13, color: colors.text, marginTop: 8 },
});
