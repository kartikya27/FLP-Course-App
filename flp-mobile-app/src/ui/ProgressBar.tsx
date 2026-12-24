import { StyleSheet, View } from 'react-native';
import { colors, radius } from './theme';

export function ProgressBar({ value, height = 6 }: { value: number; height?: number }) {
  const percent = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
      style={[styles.track, { height }]}
    >
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.brandGreen, borderRadius: radius.pill },
});
