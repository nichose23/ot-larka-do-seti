import { useSyncExternalStore } from 'react';
import { advance, createInitialState, migrateState, minutesToClose } from '../engine/game';
import { computeMetrics } from '../engine/finance';
import type { GameState, TickContext, VisualEvent } from '../engine/types';
import { loadGame, saveGame, SaveConflictError, type SaveCursor } from './persist';

export type Speed = 0 | 1 | 2 | 5 | 10;
export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error';

export interface SimOptions {
  days: number;
  autoSupply: boolean;
}

export interface SimSummary {
  days: number;
  fromDay: number;
  toDay: number;
  operations: number;
  sales: number;
  purchases: number;
  expenses: number;
  automation: number;
  automationFailed: number;
  revenue: number;
  net: number;
  customers: number;
  ms: number;
}

export interface SimProgress {
  running: boolean;
  done: number;
  total: number;
  summary?: SimSummary;
}

const TICK_MS = 100;
const SAVE_INTERVAL_MS = 2000;

class GameStore {
  state: GameState | null = null;
  version = 0;
  speed: Speed = 1;
  saveStatus: SaveStatus = 'saved';
  lastSavedAt = 0;
  loadError: string | null = null;
  sim: SimProgress | null = null;
  private cursor: SaveCursor = { operations: 0, automationLog: 0, demandLog: 0 };
  private dirty = false;
  // Запись запрещена: сохранение не загрузилось (не затираем его) или игра сохранена другой вкладкой
  private saveBlocked = false;
  // Следующая запись — первая запись новой игры (очистка и запись в одной транзакции)
  private resetOnSave = false;
  private saving: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private visualListeners = new Set<(e: VisualEvent[]) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setInterval> | null = null;

  async init(): Promise<void> {
    try {
      const loaded = await loadGame();
      if (loaded) {
        this.state = loaded.state;
        this.cursor = loaded.cursor;
        // Старое сохранение дополняется новыми полями (закупщик, профиль точки); форматы точек не меняются
        if (migrateState(this.state)) this.dirty = true;
        this.speed = 0; // после загрузки игра на паузе — игрок сам продолжает
      } else {
        this.state = createInitialState();
        this.dirty = true;
        await this.flush();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.loadError = `Не удалось загрузить сохранение (${msg}). Показана новая игра на паузе, она не сохраняется: старое сохранение не тронуто. Перезагрузите страницу или нажмите «Новая игра», чтобы начать заново.`;
      this.state = createInitialState();
      this.speed = 0;
      this.saveBlocked = true; // старое сохранение перезапишется только после явной «Новой игры»
    }
    this.startLoops();
    this.emit();
  }

  private startLoops(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.saveTimer = setInterval(() => void this.flush(), SAVE_INTERVAL_MS);
    const onHide = () => void this.flush();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') onHide();
    });
  }

  private tick(): void {
    const s = this.state;
    if (!s || this.speed === 0 || this.sim?.running) return;
    const visual: VisualEvent[] = [];
    const ctx: TickContext = { source: 'realtime', visual };
    advance(s, this.speed, ctx);
    this.markDirty();
    if (visual.length) for (const l of this.visualListeners) l(visual);
  }

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  onVisual(l: (e: VisualEvent[]) => void): () => void {
    this.visualListeners.add(l);
    return () => this.visualListeners.delete(l);
  }

  getVersion = (): number => this.version;

  emit(): void {
    this.version++;
    for (const l of this.listeners) l();
  }

  markDirty(): void {
    this.dirty = true;
    if (this.saveStatus !== 'saving') this.saveStatus = 'dirty';
    this.emit();
  }

  // Любое действие игрока проходит через act: изменение состояния → перерисовка → сохранение.
  act<T>(fn: (s: GameState) => T): T {
    const s = this.state!;
    const r = fn(s);
    this.markDirty();
    void this.flush();
    return r;
  }

  setSpeed(sp: Speed): void {
    this.speed = sp;
    this.emit();
  }

  async flush(): Promise<void> {
    if (!this.state || !this.dirty || this.saveBlocked) return;
    if (this.saving) {
      await this.saving;
      if (!this.dirty) return;
    }
    this.dirty = false;
    this.saveStatus = 'saving';
    const s = this.state;
    const reset = this.resetOnSave;
    this.saving = saveGame(s, this.cursor, reset)
      .then((c) => {
        this.cursor = c;
        if (reset) this.resetOnSave = false;
        this.lastSavedAt = Date.now();
        this.saveStatus = this.dirty ? 'dirty' : 'saved';
      })
      .catch((e) => {
        console.error('Ошибка сохранения', e);
        this.dirty = true;
        this.saveStatus = 'error';
        if (e instanceof SaveConflictError) {
          this.saveBlocked = true;
          this.speed = 0;
          this.loadError = e.message;
        }
      })
      .finally(() => {
        this.saving = null;
        this.emit();
      });
    await this.saving;
  }

  // Массовая симуляция: тот же движок, что и в реальном времени, но без анимаций.
  // Выполняется по одному игровому дню за итерацию, чтобы интерфейс оставался отзывчивым.
  async runSimulation(opts: SimOptions): Promise<SimSummary> {
    const s = this.state!;
    const prevSpeed = this.speed;
    this.speed = 0;
    const t0 = performance.now();
    const opsBefore = s.operations.length;
    const autoBefore = s.automationLog.length;
    const fromDay = s.day;
    this.sim = { running: true, done: 0, total: opts.days };
    this.emit();
    const ctx: TickContext = { source: 'simulation', autoSupply: opts.autoSupply };
    // Покупатели считаются разницей счётчиков до и после прогона (часть первого дня до запуска не входит)
    const totalCustomers = () => s.stores.reduce((a, st) => a + Object.values(st.counters).reduce((b, c) => b + c.customers, 0), 0);
    const customersBefore = totalCustomers();
    for (let d = 0; d < opts.days; d++) {
      const day = s.day;
      // Доигрываем текущий день до закрытия, не перешагивая в следующий день
      while (s.day === day) advance(s, Math.max(1, Math.min(60, minutesToClose(s))), ctx);
      this.sim = { running: true, done: d + 1, total: opts.days };
      this.markDirty();
      await new Promise((r) => setTimeout(r, 0));
    }
    const newOps = s.operations.slice(opsBefore);
    const autoNew = s.automationLog.slice(autoBefore);
    // Метрики считаются по тем же операциям, что и счётчики: только то, что произошло во время прогона
    const m = computeMetrics(newOps, null, 0, Number.MAX_SAFE_INTEGER);
    const customers = totalCustomers() - customersBefore;
    const summary: SimSummary = {
      days: opts.days,
      fromDay,
      toDay: s.day - 1,
      operations: newOps.length,
      sales: newOps.filter((o) => o.type === 'sale').length,
      purchases: newOps.filter((o) => o.type === 'purchase').length,
      expenses: newOps.filter((o) => o.type === 'expense').length,
      automation: autoNew.filter((a) => a.success).length,
      automationFailed: autoNew.filter((a) => !a.success).length,
      revenue: m.revenue,
      net: m.net,
      customers,
      ms: Math.round(performance.now() - t0),
    };
    this.sim = { running: false, done: opts.days, total: opts.days, summary };
    this.speed = prevSpeed === 0 ? 0 : prevSpeed;
    this.markDirty();
    await this.flush();
    return summary;
  }

  closeSim(): void {
    this.sim = null;
    this.emit();
  }

  async newGame(): Promise<void> {
    this.speed = 0;
    await this.saving;
    // Очистка старого сохранения и первая запись новой игры идут одной транзакцией, поэтому
    // параллельное автосохранение не может оставить хвост старого журнала в новой игре.
    this.state = createInitialState();
    this.cursor = { operations: 0, automationLog: 0, demandLog: 0 };
    this.saveBlocked = false;
    this.loadError = null;
    this.resetOnSave = true;
    this.dirty = true;
    await this.flush();
    this.speed = 1;
    this.emit();
  }
}

export const game = new GameStore();

export function useGameVersion(): number {
  return useSyncExternalStore(game.subscribe, game.getVersion);
}

export function useGame(): GameState {
  useGameVersion();
  return game.state!;
}

export function newRequestId(): string {
  return `rq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
