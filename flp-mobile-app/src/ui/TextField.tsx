import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colors, radius } from './theme';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  prefix?: string;
  hint?: string;
}

export function TextField({ label, error, prefix, hint, style, multiline, ...input }: TextFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputRow, multiline && styles.multilineRow, error ? styles.inputError : null]}>
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          style={[styles.input, multiline && styles.multilineInput, style]}
          {...input}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: 6 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
  },
  multilineRow: { alignItems: 'flex-start', paddingVertical: 8 },
  inputError: { borderColor: colors.danger },
  prefix: { fontSize: 16, color: colors.text, marginRight: 8 },
  input: { flex: 1, height: 48, fontSize: 16, color: colors.text },
  multilineInput: { minHeight: 120, height: undefined },
  error: { color: colors.danger, fontSize: 13, marginTop: 6 },
  hint: { color: colors.muted, fontSize: 13, marginTop: 6 },
});
