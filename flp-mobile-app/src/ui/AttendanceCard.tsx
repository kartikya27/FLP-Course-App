import { CheckCircle2, MonitorSmartphone, School, XCircle } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSetAttendanceMode } from '../api/hooks';
import type { AttendanceMode, ClassAttendance } from '../api/types';
import { ApiError } from '../lib/api-error';
import { colors, radius } from './theme';

const options: Array<{ value: AttendanceMode; label: string; icon: typeof School }> = [
  { value: 'online', label: 'Online', icon: MonitorSmartphone },
  { value: 'offline', label: 'Offline', icon: School },
];

// "How will you attend?" for a batch class: online (join from the app) or offline (classroom).
// Once the teacher has marked the student, it shows the result instead.
export function AttendanceCard({ classId, attendance }: { classId: string; attendance: ClassAttendance }) {
  const setMode = useSetAttendanceMode(classId);
  const error = setMode.error instanceof ApiError ? setMode.error.message : setMode.isError ? 'Could not save. Try again.' : null;

  if (attendance.status) {
    const present = attendance.status === 'present';
    const Icon = present ? CheckCircle2 : XCircle;
    return (
      <View style={[styles.card, present ? styles.present : styles.absent]}>
        <Icon size={22} color={present ? colors.success : colors.danger} />
        <View style={styles.flex}>
          <Text style={styles.title}>{present ? 'You were marked present' : 'You were marked absent'}</Text>
          <Text style={styles.note}>
            {attendance.mode === 'offline' ? 'Offline (in the classroom)' : 'Online'}
            {present ? '' : '. Think this is wrong? Message your teacher in the batch chat.'}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.flex}>
        <Text style={styles.title}>How will you attend?</Text>
        <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel="How will you attend?">
          {options.map(({ value, label, icon: Icon }) => {
            const on = attendance.mode === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ selected: on, disabled: !attendance.canChangeMode || setMode.isPending }}
                disabled={!attendance.canChangeMode || setMode.isPending || on}
                onPress={() => setMode.mutate(value)}
                style={[styles.option, on && styles.optionOn]}
              >
                <Icon size={16} color={on ? colors.primary : colors.textSecondary} />
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.note}>
          {attendance.mode === 'offline'
            ? 'Come to the classroom. Your teacher marks your attendance there.'
            : "Join from the app when the class opens. You're marked present when you join."}
          {attendance.canChangeMode ? '' : ' This can no longer be changed.'}
        </Text>
        {error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
  },
  present: { backgroundColor: colors.successSoft, alignItems: 'center' },
  absent: { backgroundColor: colors.dangerSoft, alignItems: 'center' },
  flex: { flex: 1, gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  note: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 3, gap: 3 },
  option: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: radius.sm,
  },
  optionOn: { backgroundColor: colors.primarySoft },
  optionText: { fontSize: 14, fontWeight: '600', color: colors.textSecondary },
  optionTextOn: { color: colors.primary },
  error: { fontSize: 13, fontWeight: '600', color: colors.danger },
});
