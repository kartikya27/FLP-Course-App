import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';

export function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

type Handler = unknown | ((init?: RequestInit) => unknown);

// Routes mocked apiFetch calls by "METHOD /path" (or just "/path" for GET).
export function routeApi(mock: jest.Mock, routes: Record<string, Handler>) {
  mock.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const handler = routes[`${method} ${path}`] ?? (method === 'GET' ? routes[path] : undefined);
    if (handler === undefined) throw new Error(`Unexpected API call: ${method} ${path}`);
    const value = typeof handler === 'function' ? await (handler as (i?: RequestInit) => unknown)(init) : handler;
    if (value instanceof Error) throw value;
    return value;
  });
}

export function navigationStub() {
  const listeners = new Map<string, Set<(e: any) => void>>();
  return {
    navigate: jest.fn(),
    goBack: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
    popToTop: jest.fn(),
    setOptions: jest.fn(),
    dispatch: jest.fn(),
    addListener: jest.fn((event: string, cb: (e: any) => void) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return () => listeners.get(event)?.delete(cb);
    }),
    // Test-only: fires a navigation event such as 'beforeRemove'. Returns whether a screen prevented it.
    emit(event: string): boolean {
      let prevented = false;
      const e = { preventDefault: () => (prevented = true), data: { action: { type: 'GO_BACK' } } };
      listeners.get(event)?.forEach(cb => cb(e));
      return prevented;
    },
  };
}

// Screens take ({ navigation, route }); tests pass light stubs.
export function screenProps<P>(params: P, navigation = navigationStub()): any {
  return { navigation, route: { key: 'test', name: 'test', params } };
}
