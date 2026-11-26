import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

// Lifts the screen's bottom (a composer, a Save bar) above the keyboard. Android's
// adjustResize already does this; iOS needs padding, offset by the navigation header.
export function KeyboardView({
  children,
  headerOffset = 90,
  style,
}: {
  children: ReactNode;
  headerOffset?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <KeyboardAvoidingView
      style={[styles.fill, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerOffset : 0}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
