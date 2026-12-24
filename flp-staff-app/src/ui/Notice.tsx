import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from './theme';

interface NoticeProps {
  text: string;
  kind?: 'error' | 'info' | 'warning';
  action?: { title: string; open: () => void } | null;
}

/** A message inside the page that stays until the situation changes. */
export function Notice({ text, kind = 'info', action }: NoticeProps) {
  return (
    <View accessibilityRole={kind === 'error' ? 'alert' : undefined} style={[styles.box, styles[kind]]}>
      <Text style={styles.text}>{text}</Text>
      {action ? (
        <Text accessibilityRole="button" onPress={action.open} style={styles.action}>
          {action.title}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, gap: 4 },
  error: { backgroundColor: colors.dangerSoft },
  info: { backgroundColor: colors.primarySoft },
  warning: { backgroundColor: colors.accentSoft },
  text: { fontSize: 14, lineHeight: 20, color: colors.text },
  action: { fontSize: 15, fontWeight: '700', color: colors.primary, paddingVertical: 6 },
});
