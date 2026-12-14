import { useSyncExternalStore } from 'react';
import type { OpType } from '../engine/types';

// Игровые панели. null — открыт только мир магазина.
export type Screen = 'home' | 'products' | 'trade' | 'finance' | 'journal' | 'automation' | 'analytics' | 'growth' | 'staff';

export interface JournalPreset {
  storeId?: string;
  type?: OpType | 'all';
  fromDay?: number;
  toDay?: number;
  search?: string;
  expenseCategory?: string;
  token: number;
}

export interface TradePreset {
  productId?: string;
  tab?: 'buy' | 'sell';
  token: number;
}

/** «Настроить автозаказ» из уведомления или с полки: форма правила заполняется для товара и магазина. */
export interface AutomationPreset {
  productId?: string;
  storeId?: string;
  token: number;
}

/** Открытие новой точки с карты района: модальное окно с выбранной локацией. */
export interface GrowthPreset {
  locationId?: string;
  openStore?: boolean;
  token: number;
}

/** Открытие «Персонала» с фокусом на настройках закупщика точки (из поставок, автозаказа и уведомлений). */
export interface StaffPreset {
  storeId?: string;
  focus?: 'buyer';
  token: number;
}

/** Переход на склад к конкретному товару (поиск по названию). */
export interface ProductsPreset {
  productId?: string;
  token: number;
}

export interface Toast {
  id: number;
  kind: 'ok' | 'err' | 'warn' | 'info';
  text: string;
}

/** Всплывающие окна HUD. Одновременно открыто не больше одного. */
export type Overlay = null | 'notifications' | 'settings' | 'more' | 'stores' | 'events';

interface UiState {
  screen: Screen | null;
  storeId: string;
  journalPreset: JournalPreset | null;
  tradePreset: TradePreset | null;
  automationPreset: AutomationPreset | null;
  growthPreset: GrowthPreset | null;
  productsPreset: ProductsPreset | null;
  staffPreset: StaffPreset | null;
  toasts: Toast[];
  simOpen: boolean;
  /** Этап 3: магазин в разрезе или карта района */
  view: 'store' | 'map';
  overlay: Overlay;
  /** id последнего события, которое игрок видел в ленте (null — ещё не запомнено с запуска) */
  eventsSeen: number | null;
}

let state: UiState = {
  screen: null,
  storeId: 'S1',
  journalPreset: null,
  tradePreset: null,
  automationPreset: null,
  growthPreset: null,
  productsPreset: null,
  staffPreset: null,
  toasts: [],
  simOpen: false,
  view: 'store',
  overlay: null,
  eventsSeen: null,
};
const listeners = new Set<() => void>();
let toastSeq = 0;
let tokenSeq = 0;
const token = () => Date.now() * 10 + (++tokenSeq % 10);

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
  /** Открыть игровую панель раздела (мир остаётся на месте, время не останавливается). */
  go(screen: Screen) {
    set({ screen, overlay: null });
  },
  /** Закрыть панель и вернуться к миру. */
  close() {
    set({ screen: null });
  },
  setStore(storeId: string) {
    set({ storeId });
  },
  setView(view: UiState['view']) {
    set({ view });
  },
  setOverlay(overlay: Overlay) {
    set({ overlay });
  },
  openJournal(preset: Omit<JournalPreset, 'token'>) {
    set({ screen: 'journal', overlay: null, journalPreset: { ...preset, token: token() } });
  },
  openTrade(preset: Omit<TradePreset, 'token'>) {
    set({ screen: 'trade', overlay: null, tradePreset: { ...preset, token: token() } });
  },
  openAutomation(preset: Omit<AutomationPreset, 'token'>) {
    if (preset.storeId) state = { ...state, storeId: preset.storeId };
    set({ screen: 'automation', overlay: null, automationPreset: { ...preset, token: token() } });
  },
  openGrowth(preset: Omit<GrowthPreset, 'token'>) {
    set({ screen: 'growth', overlay: null, growthPreset: { ...preset, token: token() } });
  },
  openProducts(preset: Omit<ProductsPreset, 'token'>) {
    set({ screen: 'products', overlay: null, productsPreset: { ...preset, token: token() } });
  },
  openStaff(preset: Omit<StaffPreset, 'token'>) {
    if (preset.storeId) state = { ...state, storeId: preset.storeId };
    set({ screen: 'staff', overlay: null, staffPreset: { ...preset, token: token() } });
  },
  markEventsSeen(id: number) {
    if (state.eventsSeen === null || id > state.eventsSeen) set({ eventsSeen: id });
  },
  /** Сброс отметки просмотра (запуск или новая игра с новыми номерами событий). */
  setEventsSeen(id: number) {
    if (state.eventsSeen !== id) set({ eventsSeen: id });
  },
  setSimOpen(simOpen: boolean) {
    set({ simOpen, overlay: null });
  },
  toast(kind: Toast['kind'], text: string) {
    const id = ++toastSeq;
    set({ toasts: [...state.toasts, { id, kind, text }].slice(-3) });
    setTimeout(() => set({ toasts: state.toasts.filter((t) => t.id !== id) }), kind === 'err' ? 6500 : 4000);
  },
  dismiss(id: number) {
    set({ toasts: state.toasts.filter((t) => t.id !== id) });
  },
};

export function useUi(): UiState {
  return useSyncExternalStore(ui.subscribe, ui.get);
}
