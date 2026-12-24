import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from './theme';

interface StepperProps {
  label: string;
  // "day" or "month", for screen readers
  unit: string;
  onBack: () => void;
  // Missing when there is nothing later
  onNext?: () => void;
  onPressLabel?: () => void;
}

/** ‹ December 2026 › */
export function Stepper({ label, unit, onBack, onNext, onPressLabel }: StepperProps) {
  return (
    <View style={styles.row}>
      <Arrow icon={ChevronLeft} label={`Previous ${unit}`} onPress={onBack} />
      <Text
        onPress={onPressLabel}
        accessibilityRole={onPressLabel ? 'button' : undefined}
        style={[styles.label, onPressLabel && styles.link]}
      >
        {label}
      </Text>
      <Arrow icon={ChevronRight} label={`Next ${unit}`} onPress={onNext} />
    </View>
  );
}

function Arrow({ icon: Icon, label, onPress }: { icon: LucideIcon; label: string; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed, !onPress && styles.disabled]}
    >
      <Icon size={22} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: colors.text, paddingVertical: 10 },
  link: { color: colors.primary },
  arrow: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.border },
  disabled: { opacity: 0.25 },
});
