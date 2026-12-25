import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Calendar, Clock } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { clock, fullDay, toDate, toDay, toTime } from '../lib/dates';
import { Card } from './Card';
import { colors, radius } from './theme';

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Card style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <View style={styles.body}>{children}</View>
    </Card>
  );
}

interface SwitchRowProps {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}

export function SwitchRow({ label, hint, value, onChange }: SwitchRowProps) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.fill}>
        <Text style={styles.switchLabel}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: '#CBD5E1' }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

export function openDatePicker(day: string, onChange: (day: string) => void, latest?: string) {
  DateTimePickerAndroid.open({
    mode: 'date',
    value: toDate(day),
    maximumDate: latest ? toDate(latest) : undefined,
    onValueChange: (_, date) => onChange(toDay(date)),
  });
}

function openTimePicker(time: string, onChange: (time: string) => void) {
  const value = new Date();
  const [hours, minutes] = time.split(':').map(Number);
  value.setHours(hours, minutes, 0, 0);
  DateTimePickerAndroid.open({ mode: 'time', value, onValueChange: (_, date) => onChange(toTime(date)) });
}

interface PickerFieldProps {
  label: string;
  mode: 'date' | 'time';
  value: string;
  onChange: (value: string) => void;
}

export function PickerField({ label, mode, value, onChange }: PickerFieldProps) {
  const Icon = mode === 'date' ? Calendar : Clock;
  const shown = mode === 'date' ? fullDay(value) : clock(value);

  return (
    <View style={[styles.field, styles.fill]}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}`}
        onPress={() => (mode === 'date' ? openDatePicker : openTimePicker)(value, onChange)}
        style={({ pressed }) => [styles.picker, pressed && styles.pressed]}
      >
        <Text style={styles.pickerText}>{shown}</Text>
        <Icon size={18} color={colors.muted} />
      </Pressable>
    </View>
  );
}

interface ChipsProps<T> {
  label: string;
  options: readonly { value: T; label: string }[];
  selected: readonly T[];
  onPress: (value: T) => void;
}

/** One or several of a few choices. */
export function Chips<T extends string | number>({ label, options, selected, onPress }: ChipsProps<T>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips}>
        {options.map(option => {
          const on = selected.includes(option.value);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onPress(option.value)}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Fields next to each other */
export const Columns = ({ children }: { children: ReactNode }) => <View style={styles.columns}>{children}</View>;

export const Fill = ({ children }: { children: ReactNode }) => <View style={styles.fill}>{children}</View>;

/** One entry of a list inside a section, with a way to remove it */
export function Entry({ children, onRemove, name }: { children: ReactNode; onRemove: () => void; name: string }) {
  return (
    <View style={styles.entry}>
      {children}
      <Text accessibilityRole="button" accessibilityLabel={`Remove ${name}`} onPress={onRemove} style={styles.remove}>
        Remove
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  section: { padding: 16 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: 2 },
  body: { marginTop: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, minHeight: 40 },
  switchLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  // Same measures as TextField
  field: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginBottom: 6, letterSpacing: 0.2 },
  picker: {
    height: 53,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
  },
  pressed: { borderColor: colors.primary },
  pickerText: { fontSize: 16, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  chipTextOn: { color: colors.primary },
  columns: { flexDirection: 'row', gap: 12 },
  entry: { borderBottomWidth: 1, borderBottomColor: colors.border, marginBottom: 16 },
  remove: {
    alignSelf: 'flex-end',
    color: colors.danger,
    fontWeight: '700',
    fontSize: 14,
    paddingVertical: 10,
    marginTop: -10,
  },
});
