import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlpLogo } from '../brand/FlpLogo';
import { Screen } from '../ui/Screen';
import { colors, radius } from '../ui/theme';

// A full-page message (blocked account, no connection) with the FLP logo and actions below it.
export function StatusLayout({
  icon: Icon,
  tone = 'primary',
  title,
  message,
  children,
}: {
  icon: LucideIcon;
  tone?: 'primary' | 'danger';
  title: string;
  message: string;
  children: ReactNode;
}) {
  const danger = tone === 'danger';
  return (
    <Screen edges={['top', 'bottom']}>
      <FlpLogo height={30} style={styles.logo} />
      <View style={styles.center}>
        <View style={[styles.halo, danger && styles.haloDanger]}>
          <View style={[styles.icon, danger && styles.iconDanger]}>
            <Icon size={30} color={danger ? colors.danger : colors.primary} />
          </View>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.message}>{message}</Text>
      </View>
      <View style={styles.actions}>{children}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { alignSelf: 'center', marginTop: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  halo: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#F1F5FB',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  haloDanger: { backgroundColor: '#FFF5F5' },
  icon: {
    width: 76,
    height: 76,
    borderRadius: radius.xl,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDanger: { backgroundColor: colors.dangerSoft },
  title: { fontSize: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  message: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 8,
    maxWidth: 320,
  },
  actions: { gap: 4 },
});
