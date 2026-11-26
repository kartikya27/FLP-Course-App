import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { colors, radius } from './theme';

// What the field should hold after the student types or pastes `text`. Pasting a whole SMS
// ("Your FLP code is 123 456") keeps just its code; extra typed digits on a full code are ignored.
export function nextOtpValue(previous: string, text: string, length: number): string {
  const digits = text.replace(/\D/g, '');
  if (digits.length <= length) return digits;
  // More digits than fit: a paste over existing digits takes the pasted code, a stray keypress doesn't.
  return digits.length - previous.length >= length ? digits.slice(-length) : previous;
}

// One box per digit, backed by a single real input: the keyboard moves on by itself, SMS autofill
// and paste work, and backspace goes back a box.
export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  error,
  label = 'OTP code',
  autoFocus = true,
  disabled,
}: {
  value: string;
  onChange: (code: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  error?: boolean;
  label?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const input = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);

  const handleChange = (text: string) => {
    const next = nextOtpValue(value, text, length);
    if (next === value) return;
    onChange(next);
    if (next.length === length) onComplete?.(next);
  };

  const active = Math.min(value.length, length - 1);

  return (
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={styles.row}>
      {Array.from({ length }, (_, i) => {
        const digit = value[i] ?? '';
        const isActive = focused && i === active && !disabled;
        return (
          <View
            key={i}
            style={[styles.box, digit ? styles.filled : null, isActive && styles.active, error ? styles.error : null]}
          >
            <Text style={styles.digit}>{digit}</Text>
            {isActive && !digit ? <View style={styles.caret} /> : null}
          </View>
        );
      })}
      <TextInput
        ref={input}
        accessibilityLabel={label}
        value={value}
        onChangeText={handleChange}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        importantForAutofill="yes"
        autoFocus={autoFocus}
        editable={!disabled}
        caretHidden
        contextMenuHidden={false}
        selectionColor="transparent"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.hidden}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  box: {
    flex: 1,
    maxWidth: 54,
    aspectRatio: 0.86,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  active: { borderColor: colors.primary, borderWidth: 2 },
  error: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  digit: { fontSize: 24, fontWeight: '800', color: colors.text },
  caret: { position: 'absolute', width: 2, height: 24, borderRadius: 1, backgroundColor: colors.primary },
  // Covers the boxes so a tap or long-press (paste) lands on the real input.
  hidden: { ...StyleSheet.absoluteFill, color: 'transparent', opacity: 0.02, fontSize: 1 },
});
