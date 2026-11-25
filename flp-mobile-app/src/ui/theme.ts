import { StyleSheet } from 'react-native';

// FLP Worldwide brand: blue accent with the logo's green, soft surfaces, clear hierarchy.
export const colors = {
  primary: '#3667AC',
  primaryDark: '#2A5290',
  primarySoft: '#EBF1F9',
  primaryDeep: '#1D365C',
  onPrimaryMuted: '#C9D8EE',
  brandGreen: '#5DB995',
  brandGreenSoft: '#E5F4EE',
  ink: '#292928',
  accent: '#F59E0B',
  accentSoft: '#FEF3C7',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  live: '#E11D48',
  liveSoft: '#FFE4E6',
  text: '#0F172A',
  textSecondary: '#475569',
  muted: '#94A3B8',
  border: '#E2E8F0',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  overlay: 'rgba(15, 23, 42, 0.55)',
};

export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const typography = StyleSheet.create({
  display: { fontSize: 28, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginBottom: 8 },
  heading: { fontSize: 17, fontWeight: '700', color: colors.text },
  subheading: { fontSize: 15, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, color: colors.textSecondary, marginBottom: 24, lineHeight: 21 },
  text: { fontSize: 15, color: colors.textSecondary, lineHeight: 22 },
  caption: { fontSize: 13, color: colors.muted },
  label: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, letterSpacing: 0.4 },
});

export const shadow = {
  card: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
};
