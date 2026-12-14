// Настройки интерфейса: тема, свёрнутая боковая панель и показ чека закрытия дня.
// Хранятся в localStorage отдельно от сохранения игры (IndexedDB), поэтому
// формат сохранения и движок не меняются.
import { useSyncExternalStore } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

interface Prefs {
  theme: ThemePref;
  collapsed: boolean;
  /** «Скрывать итоги дня»: не показывать всплывающий чек после завершения игрового дня (данные дня не удаляются) */
  hideDayReceipt: boolean;
}

const KEY = 'ot-larka-do-seti:ui';

function read(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Prefs>;
      return {
        theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system',
        collapsed: p.collapsed === true,
        hideDayReceipt: p.hideDayReceipt === true,
      };
    }
  } catch {
    /* localStorage недоступен — используем значения по умолчанию */
  }
  return { theme: 'system', collapsed: false, hideDayReceipt: false };
}

let prefs: Prefs = read();
const listeners = new Set<() => void>();
const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function resolveTheme(t: ThemePref = prefs.theme): ResolvedTheme {
  if (t === 'system') return media?.matches ? 'dark' : 'light';
  return t;
}

function apply(): void {
  const resolved = resolveTheme();
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0e0f11' : '#f4f2ec');
}

function set(patch: Partial<Prefs>): void {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* не критично */
  }
  apply();
  for (const l of listeners) l();
}

media?.addEventListener?.('change', () => {
  if (prefs.theme === 'system') {
    apply();
    for (const l of listeners) l();
  }
});

export const uiPrefs = {
  get: () => prefs,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Применить тему к документу (вызывается до первого рендера, чтобы не было вспышки). */
  init: apply,
  setTheme: (theme: ThemePref) => set({ theme }),
  cycleTheme: () => set({ theme: prefs.theme === 'system' ? 'light' : prefs.theme === 'light' ? 'dark' : 'system' }),
  toggleCollapsed: () => set({ collapsed: !prefs.collapsed }),
  setHideDayReceipt: (hideDayReceipt: boolean) => set({ hideDayReceipt }),
};

export function usePrefs(): Prefs {
  return useSyncExternalStore(uiPrefs.subscribe, uiPrefs.get);
}

export const THEME_LABEL: Record<ThemePref, string> = { system: 'Как в системе', light: 'Светлая', dark: 'Тёмная' };
