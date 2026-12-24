import { Eye, EyeOff, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { colors, radius } from './theme';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  prefix?: string;
  hint?: string;
  icon?: LucideIcon;
  // Shown at the right edge of the field (a clear button, a counter…).
  right?: ReactNode;
  inputRef?: Ref<TextInputInstance>;
}

export function TextField({
  label,
  error,
  prefix,
  hint,
  icon: Icon,
  right,
  inputRef,
  style,
  multiline,
  secureTextEntry,
  editable = true,
  onFocus,
  onBlur,
  ...input
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const tint = error ? colors.danger : focused ? colors.primary : colors.muted;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          multiline && styles.multilineRow,
          focused && styles.focused,
          error ? styles.inputError : null,
          !editable && styles.readOnly,
        ]}
      >
        {Icon ? <Icon size={18} color={tint} /> : null}
        {prefix ? <Text style={styles.prefix}>{prefix}</Text> : null}
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          placeholderTextColor={colors.muted}
          multiline={multiline}
          editable={editable}
          secureTextEntry={secureTextEntry && !revealed}
          textAlignVertical={multiline ? 'top' : 'center'}
          onFocus={e => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, multiline && styles.multilineInput, !editable && styles.readOnlyText, style]}
          {...input}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            onPress={() => setRevealed(r => !r)}
            hitSlop={10}
          >
            {revealed ? <EyeOff size={18} color={colors.muted} /> : <Eye size={18} color={colors.muted} />}
          </Pressable>
        ) : null}
        {right}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginBottom: 6, letterSpacing: 0.2 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
  },
  focused: { borderColor: colors.primary, backgroundColor: '#FBFDFF' },
  multilineRow: { alignItems: 'flex-start', paddingVertical: 8 },
  inputError: { borderColor: colors.danger },
  readOnly: { backgroundColor: colors.background },
  prefix: { fontSize: 16, fontWeight: '600', color: colors.text },
  input: { flex: 1, height: 50, fontSize: 16, color: colors.text },
  readOnlyText: { color: colors.textSecondary },
  multilineInput: { minHeight: 130, height: undefined },
  error: { color: colors.danger, fontSize: 13, marginTop: 6, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 13, marginTop: 6 },
});
