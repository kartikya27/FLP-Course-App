import { HeaderHeightContext } from '@react-navigation/elements';
import { useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

// Lifts the screen's bottom (a composer, a Save bar, a login button) above the keyboard.
// The app draws edge to edge, so Android does not resize the window for the keyboard on its
// own: both platforms pad the bottom by the keyboard's height. The padding is measured from the
// top of the screen, so a screen under a navigation header passes the header's height as the
// offset (read from the navigator, so it matches each device's status bar).
export function KeyboardView({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  return (
    <KeyboardAvoidingView style={[styles.fill, style]} behavior="padding" keyboardVerticalOffset={headerHeight}>
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
