import { create } from 'zustand';
import { loadToken, saveToken } from '../lib/token';

interface Session {
  status: 'loading' | 'out' | 'in';
  token: string | null;
  // Why the person has to log in again
  notice: string | null;
  start: () => Promise<void>;
  setToken: (token: string) => void;
  end: (notice?: string) => void;
}

export const useSession = create<Session>(set => ({
  status: 'loading',
  token: null,
  notice: null,
  start: async () => {
    const token = await loadToken();
    set({ token, status: token ? 'in' : 'out' });
  },
  setToken: token => {
    set({ token, status: 'in', notice: null });
    saveToken(token);
  },
  end: notice => {
    set({ token: null, status: 'out', notice: notice ?? null });
    saveToken(null);
  },
}));
