import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from './theme';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'live' | 'neutral';

const tones: Record<Tone, { bg: string; fg: string }> = {
  primary: { bg: colors.primarySoft, fg: colors.primary },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.accentSoft, fg: '#B45309' },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  live: { bg: colors.live, fg: '#FFFFFF' },
  neutral: { bg: '#F1F5F9', fg: colors.textSecondary },
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = tones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {tone === 'live' ? <View style={styles.dot} /> : null}
      <Text style={[styles.text, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
  text: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
});
