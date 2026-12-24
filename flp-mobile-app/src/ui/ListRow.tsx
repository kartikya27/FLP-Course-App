import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from './theme';

interface ListRowProps {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  // Shown before the chevron: a count, a badge, a value.
  right?: ReactNode;
  // Icon tile colours, to tell groups apart.
  iconColor?: string;
  iconBackground?: string;
}

export function ListRow({
  icon: Icon,
  title,
  subtitle,
  onPress,
  tone = 'default',
  right,
  iconColor,
  iconBackground,
}: ListRowProps) {
  const danger = tone === 'danger';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={subtitle}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View
        style={[styles.icon, { backgroundColor: danger ? colors.dangerSoft : iconBackground ?? colors.primarySoft }]}
      >
        <Icon size={18} color={danger ? colors.danger : iconColor ?? colors.primary} />
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, danger && styles.dangerText]}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
      {danger ? null : <ChevronRight size={18} color={colors.muted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, gap: 12 },
  pressed: { opacity: 0.7 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  title: { fontSize: 16, fontWeight: '600', color: colors.text },
  dangerText: { color: colors.danger },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2 },
});
