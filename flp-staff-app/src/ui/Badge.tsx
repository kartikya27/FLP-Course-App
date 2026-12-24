import { StyleSheet, Text, View } from 'react-native';
import { radius } from './theme';

export function Badge({
  look,
  large,
}: {
  look: { label: string; color: string; background: string };
  large?: boolean;
}) {
  return (
    <View style={[styles.badge, large && styles.large, { backgroundColor: look.background }]}>
      <Text style={[styles.text, large && styles.largeText, { color: look.color }]}>{look.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  large: { paddingHorizontal: 18, paddingVertical: 8, alignSelf: 'center' },
  text: { fontSize: 13, fontWeight: '700' },
  largeText: { fontSize: 18 },
});
