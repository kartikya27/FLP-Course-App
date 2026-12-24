import { NavigationContainer } from '@react-navigation/native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from './api/client';
import { Root } from './navigation/Root';
import { useSession } from './state/session';
import { colors } from './ui/theme';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Only a lost connection is worth another try; an answer of the server stays the same.
      retry: (failures, error) => failures < 2 && error instanceof ApiError && error.status === 0,
    },
  },
});

export default function App() {
  useEffect(() => {
    useSession.getState().start();

    // Fresh data when somebody comes back to the app, for example the next morning
    const appState = AppState.addEventListener('change', state => focusManager.setFocused(state === 'active'));
    // Nothing of one person may be shown to the next one on the same phone.
    const stopWatching = useSession.subscribe((now, before) => {
      if (before.status === 'in' && now.status === 'out') queryClient.clear();
    });

    return () => {
      appState.remove();
      stopWatching();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.root}>
          <NavigationContainer>
            <Root />
          </NavigationContainer>
        </View>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  // The window behind it shows the launch screen.
  root: { flex: 1, backgroundColor: colors.background },
});
