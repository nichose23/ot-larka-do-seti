import { useSyncExternalStore } from 'react';
import type { OpType } from '../engine/types';

export type Screen = 'home' | 'products' | 'trade' | 'finance' | 'journal' | 'automation' | 'analytics' | 'growth';

export interface JournalPreset {
  storeId?: string;
  type?: OpType | 'all';
  fromDay?: number;
  toDay?: number;
  search?: string;
  expenseCategory?: string;
  token: number;
}

export interface Toast {
  id: number;
  kind: 'ok' | 'err' | 'warn' | 'info';
  text: string;
}

interface UiState {
  screen: Screen;
  storeId: string;
  journalPreset: JournalPreset | null;
  tradePreset: { productId?: string; tab?: 'buy' | 'sell'; token: number } | null;
  toasts: Toast[];
  simOpen: boolean;
}

let state: UiState = { screen: 'home', storeId: 'S1', journalPreset: null, tradePreset: null, toasts: [], simOpen: false };
const listeners = new Set<() => void>();
let toastSeq = 0;

function set(patch: Partial<UiState>): void {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

export const ui = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  go(screen: Screen) {
    set({ screen });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },
  setStore(storeId: string) {
    set({ storeId });
  },
  openJournal(preset: Omit<JournalPreset, 'token'>) {
    set({ screen: 'journal', journalPreset: { ...preset, token: Date.now() } });
    window.scrollTo({ top: 0 });
  },
  openTrade(preset: { productId?: string; tab?: 'buy' | 'sell' }) {
    set({ screen: 'trade', tradePreset: { ...preset, token: Date.now() } });
    window.scrollTo({ top: 0 });
  },
  setSimOpen(simOpen: boolean) {
    set({ simOpen });
  },
  toast(kind: Toast['kind'], text: string) {
    const id = ++toastSeq;
    set({ toasts: [...state.toasts, { id, kind, text }].slice(-4) });
    setTimeout(() => set({ toasts: state.toasts.filter((t) => t.id !== id) }), kind === 'err' ? 6500 : 4000);
  },
  dismiss(id: number) {
    set({ toasts: state.toasts.filter((t) => t.id !== id) });
  },
};

export function useUi(): UiState {
  return useSyncExternalStore(ui.subscribe, ui.get);
}
