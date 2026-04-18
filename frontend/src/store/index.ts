import { create } from 'zustand';
import type { EmailList, LogEntry, JobProgress, AppSettings } from '../types';

export interface ProxyCheckProgress {
  checked: number;
  total: number;
}

interface AppState {
  // Theme
  isDark: boolean;
  toggleTheme: () => void;

  // Active list
  activeListId: string | null;
  setActiveListId: (id: string | null) => void;

  // Lists
  lists: EmailList[];
  setLists: (lists: EmailList[]) => void;
  updateList: (listId: string, data: Partial<EmailList>) => void;

  // Live logs feed (last 50 events)
  liveLogs: LogEntry[];
  addLiveLog: (log: LogEntry) => void;

  // Progress tracking
  progress: Record<string, JobProgress>;
  setProgress: (listId: string, progress: JobProgress) => void;

  // Settings cache
  settings: AppSettings | null;
  setSettings: (s: AppSettings) => void;

  // Socket connected
  socketConnected: boolean;
  setSocketConnected: (v: boolean) => void;

  // Proxy check state (shared across nav)
  proxyCheckRunning: boolean;
  proxyCheckProgress: ProxyCheckProgress | null;
  setProxyCheckRunning: (v: boolean) => void;
  setProxyCheckProgress: (p: ProxyCheckProgress | null) => void;
}

export const useAppStore = create<AppState>((set) => ({
  isDark: document.documentElement.classList.contains('dark'),
  toggleTheme: () => set(state => {
    const next = !state.isDark;
    if (next) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    localStorage.setItem('theme', next ? 'dark' : 'light');
    return { isDark: next };
  }),

  activeListId: null,
  setActiveListId: (id) => set({ activeListId: id }),

  lists: [],
  setLists: (lists) => set({ lists }),
  updateList: (listId, data) => set(state => ({
    lists: state.lists.map(l => l.id === listId ? { ...l, ...data } : l),
  })),

  liveLogs: [],
  addLiveLog: (log) => set(state => ({
    liveLogs: [log, ...state.liveLogs].slice(0, 50),
  })),

  progress: {},
  setProgress: (listId, progress) => set(state => ({
    progress: { ...state.progress, [listId]: progress },
  })),

  settings: null,
  setSettings: (s) => set({ settings: s }),

  socketConnected: false,
  setSocketConnected: (v) => set({ socketConnected: v }),

  proxyCheckRunning: false,
  proxyCheckProgress: null,
  setProxyCheckRunning: (v) => set({ proxyCheckRunning: v }),
  setProxyCheckProgress: (p) => set({ proxyCheckProgress: p }),
}));

// Init theme from localStorage
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'light') {
  document.documentElement.classList.remove('dark');
} else {
  document.documentElement.classList.add('dark');
}
