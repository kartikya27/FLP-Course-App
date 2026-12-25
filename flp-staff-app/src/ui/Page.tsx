import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardView } from './KeyboardView';
import { colors } from './theme';

interface PageProps {
  children: ReactNode;
  // Pages without a tab bar below them keep clear of the phone's own buttons.
  bottomInset?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  // Stays visible at the bottom, for example a Save button
  footer?: ReactNode;
}

/** A scrolling page under a navigation header. */
export function Page({ children, bottomInset, refreshing, onRefresh, footer }: PageProps) {
  return (
    <SafeAreaView edges={bottomInset ? ['bottom'] : []} style={styles.page}>
      <KeyboardView>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} colors={[colors.primary]} />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 16, paddingBottom: 32 },
  footer: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
