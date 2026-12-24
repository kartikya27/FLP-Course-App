import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from './theme';

export function SkeletonBlock({
  width = '100%',
  height = 14,
  rounded = radius.sm,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  rounded?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.block, { width, height, borderRadius: rounded }, style]} />;
}

// Grey placeholders shaped like the list that is loading, so the page doesn't jump when it arrives.
export function ListSkeleton({ rows = 4, variant = 'row' }: { rows?: number; variant?: 'row' | 'card' }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.list}>
      {Array.from({ length: rows }, (_, i) =>
        variant === 'card' ? (
          <View key={i} style={styles.card}>
            <SkeletonBlock width={90} height={20} rounded={radius.pill} />
            <SkeletonBlock width="85%" height={18} />
            <SkeletonBlock width="60%" />
            <SkeletonBlock width="40%" />
          </View>
        ) : (
          <View key={i} style={[styles.card, styles.row]}>
            <SkeletonBlock width={88} height={72} rounded={radius.md} />
            <View style={styles.rowText}>
              <SkeletonBlock width="40%" height={10} />
              <SkeletonBlock width="90%" height={16} />
              <SkeletonBlock width="55%" />
            </View>
          </View>
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: '#E8EDF3' },
  list: { gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, gap: 8 },
});
