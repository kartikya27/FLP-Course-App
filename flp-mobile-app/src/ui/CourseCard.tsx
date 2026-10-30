import { Clock, PlayCircle } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import type { CourseCard as CourseCardData } from '../api/types';
import { formatDuration, formatPrice } from '../lib/format';
import { Badge } from './Badge';
import { Card } from './Card';
import { CourseCover } from './CourseCover';
import { ProgressBar } from './ProgressBar';
import { colors } from './theme';

interface CourseCardProps {
  course: CourseCardData;
  onPress: () => void;
  layout?: 'list' | 'tile';
  // 0..1 progress for enrolled courses.
  progress?: number;
}

export function CourseCard({ course, onPress, layout = 'list', progress }: CourseCardProps) {
  const meta = [
    `${course.lessonCount} lessons`,
    formatDuration(course.totalDurationSeconds),
  ].filter(Boolean);

  if (layout === 'tile') {
    return (
      <Card onPress={onPress} accessibilityLabel={course.title} style={styles.tile}>
        <CourseCover slug={course.slug} categorySlug={course.category?.slug} thumbnailUrl={course.thumbnailUrl} height={100} />
        <View style={styles.tileBody}>
          <Text numberOfLines={2} style={styles.title}>
            {course.title}
          </Text>
          <Text numberOfLines={1} style={styles.instructor}>
            {course.instructorName}
          </Text>
          {progress !== undefined ? (
            <View style={styles.progress}>
              <ProgressBar value={progress} />
              <Text style={styles.meta}>{Math.round(progress * 100)}% complete</Text>
            </View>
          ) : (
            <Text style={styles.price}>{course.isEnrolled ? 'Enrolled' : formatPrice(course.pricePaise)}</Text>
          )}
        </View>
      </Card>
    );
  }

  return (
    <Card onPress={onPress} accessibilityLabel={course.title} style={styles.row}>
      <CourseCover
        slug={course.slug}
        categorySlug={course.category?.slug}
        thumbnailUrl={course.thumbnailUrl}
        height={84}
        style={styles.rowCover}
      />
      <View style={styles.rowBody}>
        {course.category ? <Text style={styles.category}>{course.category.name.toUpperCase()}</Text> : null}
        <Text numberOfLines={2} style={styles.title}>
          {course.title}
        </Text>
        <View style={styles.metaRow}>
          <PlayCircle size={13} color={colors.muted} />
          <Text style={styles.meta}>{meta[0]}</Text>
          {meta[1] ? (
            <>
              <Clock size={13} color={colors.muted} />
              <Text style={styles.meta}>{meta[1]}</Text>
            </>
          ) : null}
        </View>
        {course.isEnrolled ? (
          <Badge label="ENROLLED" tone="success" />
        ) : (
          <Text style={styles.price}>{formatPrice(course.pricePaise)}</Text>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  tile: { width: 220, padding: 10 },
  tileBody: { paddingTop: 10, paddingHorizontal: 2, gap: 4 },
  row: { flexDirection: 'row', padding: 10, gap: 12, marginBottom: 12 },
  rowCover: { width: 96 },
  rowBody: { flex: 1, gap: 4 },
  category: { fontSize: 11, fontWeight: '700', color: colors.primary, letterSpacing: 0.4 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 20 },
  instructor: { fontSize: 13, color: colors.textSecondary },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { fontSize: 12, color: colors.muted, marginRight: 6 },
  price: { fontSize: 15, fontWeight: '800', color: colors.text, marginTop: 2 },
  progress: { gap: 4, marginTop: 4 },
});
