import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, shadow } from './theme';

// A two-to-four option switch (Upcoming / Past, All / Mine…).
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.track}>
      {options.map(o => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.option, selected && styles.selected]}
          >
            <Text style={[styles.label, selected && styles.selectedLabel]} numberOfLines={1}>
              {o.label}
              {o.count !== undefined ? <Text style={styles.count}>{`  ${o.count}`}</Text> : null}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: '#E9EEF5',
    borderRadius: radius.pill,
    padding: 4,
  },
  option: { flex: 1, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: colors.surface, ...shadow.card },
  label: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  selectedLabel: { color: colors.primary },
  count: { fontSize: 12, fontWeight: '700', color: colors.muted },
});
