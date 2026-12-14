// Игровые уведомления: наблюдатель за состоянием движка, дедупликация по стабильным ключам и стор для HUD.
// Источник правды — реальное состояние игры (game.state). Прочитанность и закрытые ключи хранятся в localStorage
// отдельно от сохранения игры, с привязкой к createdAt текущей игры.
import { useSyncExternalStore } from 'react';
import { CLOSE_MINUTE, MAX_STORES, OPEN_MINUTE, PRODUCT_MAP } from '../../engine/catalog';
import { availableSuppliers, deliveryFee, shortName, supplierUnitCost } from '../../engine/game';
import { openStoreCost, stageGoal } from '../../engine/progression';
import type { GameEvent, GameState, Kopecks, Store } from '../../engine/types';
import { fmtMoney, fmtNum, fmtTime } from '../../engine/util';
import { game } from '../../state/gameStore';
import { ui } from '../uiStore';
import type { IconName } from '../components/Icon';

// ───────────────────────── Типы ─────────────────────────

export type NotifKind = 'danger' | 'warn' | 'success' | 'info';

/** Действие уведомления — описание, исполняется через runNotifAction (только реальная навигация интерфейса). */
export type NotifAction =
  | { type: 'buy'; label: string; storeId: string; productId: string }
  | { type: 'automation'; label: string; storeId: string; productId?: string }
  | { type: 'finance'; label: string; storeId?: string }
  | { type: 'staff'; label: string; storeId: string }
  | { type: 'growth'; label: string };

export interface Notif {
  key: string;
  kind: NotifKind;
  icon: IconName;
  title: string;
  body: string;
  /** Список (объединённые уведомления: товары, которые закончились) */
  list?: string[];
  storeId?: string;
  /** true — относится к группе «Требуют действия», пока не решено */
  actionable: boolean;
  actions: NotifAction[];
  /** Игровое время наступления */
  day: number;
  minute: number;
  /** Порядок для сортировки (новые сверху) */
  ord: number;
  read: boolean;
  resolved: boolean;
}

export interface NotifState {
  items: Notif[]; // без закрытых, новые первыми
  popups: string[]; // ключи карточек во всплывающем стеке (не больше 3), новые последними
  unread: number;
}

// ───────────────────────── Константы ─────────────────────────

const LS_PREFIX = 'ot-larka-do-seti:notifs:';
const LS_LIMIT = 60;
const ITEMS_LIMIT = 60;
const POPUP_LIMIT = 3;
const POPUP_AUTOHIDE_MS = 6000;
const THROTTLE_MS = 400;
const RATE_WINDOW_DAYS = 2; // окно оценки скорости продаж: текущий день и 2 предыдущих
const LOW_HOURS = 3; // предупреждать, если остатка хватит меньше чем на 3 часа торговли
const LOW_MIN = 3; // минимальный порог низкого остатка, шт.
const MERGE_OVER = 3; // больше 3 однотипных в магазине — одна карточка
const POPUP_COOLDOWN_MIN = 90; // повторное наступление того же условия всплывает не чаще раза в 1,5 игровых часа
const TRADING_HOURS = (CLOSE_MINUTE - OPEN_MINUTE) / 60;
const CLOSING_SOON_MINUTE = CLOSE_MINUTE - 60;

// ───────────────────────── Хранение прочитанности ─────────────────────────

interface PersistEntry {
  r?: 1; // прочитано
  d?: 1; // закрыто
  t: number; // время записи (мс)
}

function lsGet(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function lsSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    /* хранилище недоступно — не критично */
  }
}

function lsCleanupOther(current: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX) && k !== current) stale.push(k);
    }
    for (const k of stale) localStorage.removeItem(k);
  } catch {
    /* не критично */
  }
}

// ───────────────────────── Вспомогательные ─────────────────────────

/** Русское склонение: plural(4, 'товар', 'товара', 'товаров') */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

function cap(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

function forecastText(h: number): string {
  if (h < 1) return 'хватит меньше чем на час';
  const r = Math.round(h * 2) / 2;
  return `хватит примерно на ${fmtNum(r, 1)} ч`;
}

export function notifTime(n: Pick<Notif, 'day' | 'minute'>): string {
  return `День ${n.day}, ${fmtTime(n.minute)}`;
}

// ───────────────────────── Наблюдатель ─────────────────────────

interface Desired {
  key: string;
  kind: NotifKind;
  icon: IconName;
  title: string;
  body: string;
  list?: string[];
  storeId?: string;
  actionable: boolean;
  actions: NotifAction[];
}

class NotificationCenter {
  private state: NotifState = { items: [], popups: [], unread: 0 };
  private listeners = new Set<() => void>();

  // Привязка к игре
  private gameRef: GameState | null = null;
  private createdAt = 0;
  private lsKey = '';
  private persist: Record<string, PersistEntry> = {};

  // Внутренние структуры
  private map = new Map<string, Notif>(); // все известные (включая закрытые)
  private dismissed = new Set<string>();
  private ordSeq = 0;
  private lastEventId = -1;
  private lastPopupAbs = new Map<string, number>();
  private popupTimers = new Map<string, ReturnType<typeof setTimeout>>();

  // Кэш истории товара (была поставка или продажа) — инкрементальный проход по журналу
  private historyIdx = 0;
  private history = new Set<string>();
  // Кэш скоростей продаж (ед./час), пересчёт раз в игровой час
  private rateHour = -1;
  private rates = new Map<string, number>();
  private rateHours = new Map<string, number>(); // длина окна оценки по магазину, ч

  // Троттлинг
  private lastRun = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private unsub: (() => void) | null = null;
  private watchers = 0;
  private firstEval = true;
  private autoCount = new Map<string, number>();

  // ─── Публичный стор ───
  get = (): NotifState => this.state;

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  /** Запуск наблюдателя за game. Возвращает функцию остановки. Повторные вызовы безопасны (счётчик). */
  start(): () => void {
    this.watchers++;
    if (!this.unsub) {
      this.unsub = game.subscribe(() => this.schedule());
      this.schedule();
    }
    return () => {
      this.watchers = Math.max(0, this.watchers - 1);
      if (this.watchers === 0) {
        this.unsub?.();
        this.unsub = null;
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
      }
    };
  }

  private schedule(): void {
    if (this.timer) return;
    const wait = Math.max(0, THROTTLE_MS - (Date.now() - this.lastRun));
    if (wait === 0) {
      this.run();
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.run();
    }, wait);
  }

  private run(): void {
    this.lastRun = Date.now();
    const s = game.state;
    if (!s) return;
    this.evaluate(s);
  }

  markRead(key: string): void {
    const n = this.map.get(key);
    if (!n || n.read) return;
    n.read = true;
    this.save(key, { r: 1 });
    this.publish();
  }

  markAllRead(): void {
    let changed = false;
    for (const n of this.map.values()) {
      if (!n.read && !this.dismissed.has(n.key)) {
        n.read = true;
        this.persist[n.key] = { ...this.persist[n.key], r: 1, t: Date.now() };
        changed = true;
      }
    }
    if (!changed) return;
    this.flushPersist();
    this.publish();
  }

  /** Крестик в центре: убрать запись. Для условий — до следующего наступления. */
  dismiss(key: string): void {
    const n = this.map.get(key);
    if (!n) return;
    this.dismissed.add(key);
    n.read = true;
    this.save(key, { r: 1, d: 1 });
    this.removePopup(key);
    if (n.resolved || !this.isCondition(key)) this.map.delete(key);
    this.publish();
  }

  /** Крестик на всплывающей карточке: скрыть карточку, запись остаётся в центре как прочитанная. */
  closePopup(key: string): void {
    const n = this.map.get(key);
    if (n && !n.read) {
      n.read = true;
      this.save(key, { r: 1 });
    }
    this.removePopup(key);
    this.publish();
  }

  /** Выполнить действие уведомления: отметить прочитанным, скрыть карточку, открыть нужную панель. */
  act(key: string, a: NotifAction): void {
    this.closePopup(key);
    runNotifAction(a);
  }

  // ─── Сохранение ───
  private save(key: string, patch: Omit<PersistEntry, 't'>): void {
    this.persist[key] = { ...this.persist[key], ...patch, t: Date.now() };
    this.flushPersist();
  }

  private forget(key: string): void {
    if (!(key in this.persist)) return;
    delete this.persist[key];
    this.flushPersist();
  }

  private flushPersist(): void {
    const entries = Object.entries(this.persist).sort((a, b) => b[1].t - a[1].t);
    if (entries.length > LS_LIMIT) this.persist = Object.fromEntries(entries.slice(0, LS_LIMIT));
    lsSet(this.lsKey, JSON.stringify({ lastEventId: this.lastEventId, items: this.persist }));
  }

  // ─── Сброс при новой игре ───
  private reset(s: GameState): void {
    for (const t of this.popupTimers.values()) clearTimeout(t);
    this.popupTimers.clear();
    this.gameRef = s;
    this.createdAt = s.createdAt;
    this.lsKey = `${LS_PREFIX}${s.createdAt}`;
    this.map.clear();
    this.dismissed.clear();
    this.lastPopupAbs.clear();
    this.autoCount.clear();
    this.firstEval = true;
    this.history.clear();
    this.historyIdx = 0;
    this.rates.clear();
    this.rateHours.clear();
    this.rateHour = -1;
    this.state = { items: [], popups: [], unread: 0 };
    this.persist = {};
    let lastSeen = -1;
    const raw = lsGet(this.lsKey);
    if (raw) {
      try {
        const p = JSON.parse(raw) as { lastEventId?: number; items?: Record<string, PersistEntry> };
        if (p.items && typeof p.items === 'object') this.persist = p.items;
        if (typeof p.lastEventId === 'number') lastSeen = p.lastEventId;
      } catch {
        /* повреждённые данные — начинаем с чистого листа */
      }
    }
    for (const [k, e] of Object.entries(this.persist)) if (e.d) this.dismissed.add(k);
    this.lastEventId = lastSeen;
    lsCleanupOther(this.lsKey);
    // Первый запуск: старые события попадают в центр без всплывающих карточек
    this.ingestEvents(s, false, lastSeen);
  }

  private isCondition(key: string): boolean {
    return /^(out|outmany|low|lowmany|cash|ready|afail|bfail):/.test(key);
  }

  // ─── Кэши ───
  private updateHistory(s: GameState): void {
    const ops = s.operations;
    if (this.historyIdx > ops.length) {
      this.history.clear();
      this.historyIdx = 0;
    }
    for (let i = this.historyIdx; i < ops.length; i++) {
      const op = ops[i]!;
      if (op.type !== 'purchase' && op.type !== 'sale') continue;
      for (const l of op.lines) this.history.add(`${op.storeId}:${l.productId}`);
    }
    this.historyIdx = ops.length;
  }

  /** Скорость продаж по магазинам и товарам: единиц в час торговли за текущий и 2 предыдущих дня. Раз в игровой час. */
  private updateRates(s: GameState): void {
    const hourAbs = s.day * 24 + Math.floor(s.minute / 60);
    if (hourAbs === this.rateHour) return;
    this.rateHour = hourAbs;
    const fromDay = Math.max(1, s.day - RATE_WINDOW_DAYS);
    const units = new Map<string, number>();
    const ops = s.operations;
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i]!;
      if (op.day < fromDay) break;
      if (op.type !== 'sale') continue;
      for (const l of op.lines) {
        const k = `${op.storeId}:${l.productId}`;
        units.set(k, (units.get(k) ?? 0) + l.qty);
      }
    }
    const todayHours = Math.min(TRADING_HOURS, Math.max(0, (s.minute - OPEN_MINUTE) / 60));
    this.rateHours.clear();
    for (const st of s.stores) {
      const d0 = Math.max(fromDay, st.openedDay || 1);
      const h = Math.max(1, (s.day - d0) * TRADING_HOURS + todayHours);
      this.rateHours.set(st.id, h);
    }
    this.rates.clear();
    for (const [k, u] of units) {
      const storeId = k.slice(0, k.indexOf(':'));
      this.rates.set(k, u / (this.rateHours.get(storeId) ?? TRADING_HOURS));
    }
  }

  // ─── Основной пересчёт ───
  evaluate(s: GameState): void {
    if (s !== this.gameRef || s.createdAt !== this.createdAt) this.reset(s);
    this.updateHistory(s);
    this.updateRates(s);

    const desired: Desired[] = [];
    const absorbed = new Set<string>(); // ключи, поглощённые объединённой карточкой (условие держится)

    for (const st of s.stores) this.storeConditions(s, st, desired, absorbed);
    this.growthConditions(s, desired);

    let changed = false;
    const abs = s.day * 1440 + s.minute;
    const desiredKeys = new Set<string>();
    for (const d of desired) {
      desiredKeys.add(d.key);
      if (this.upsert(d, s, abs, true)) changed = true;
    }

    // Условия, которые ушли
    for (const n of [...this.map.values()]) {
      if (!this.isCondition(n.key) || /^(afail|bfail):/.test(n.key)) continue;
      if (desiredKeys.has(n.key) || n.resolved) continue;
      if (absorbed.has(n.key)) {
        // Условие держится, но показано в объединённой карточке — убираем без пометки «решено»
        this.map.delete(n.key);
        this.removePopup(n.key);
      } else {
        this.resolve(n);
      }
      changed = true;
    }
    if (this.checkAutomationFailures(s)) changed = true;
    if (this.checkBuyerFailures(s)) changed = true;

    if (this.ingestEvents(s, true, this.lastEventId)) changed = true;
    if (this.closingSoon(s)) changed = true;

    if (this.firstEval) {
      // Сохранённые отметки об условиях, которых уже нет, больше не нужны
      this.firstEval = false;
      for (const k of Object.keys(this.persist)) {
        if (!this.isCondition(k) || k.startsWith('afail:') || desiredKeys.has(k) || absorbed.has(k)) continue;
        this.dismissed.delete(k);
        delete this.persist[k];
      }
      this.flushPersist();
    }

    if (changed) this.publish();
  }

  private resolve(n: Notif): void {
    n.resolved = true;
    this.removePopup(n.key);
    this.dismissed.delete(n.key);
    this.forget(n.key);
  }

  /** Создать или обновить уведомление. Возвращает true, если что-то изменилось. */
  private upsert(d: Desired, s: GameState, abs: number, condition: boolean): boolean {
    const cur = this.map.get(d.key);
    if (cur && !cur.resolved) {
      // Условие держится — обновляем текст без повторного всплытия
      const same = cur.title === d.title && cur.body === d.body && cur.actions.length === d.actions.length && (cur.list?.join('|') ?? '') === (d.list?.join('|') ?? '');
      if (same) return false;
      cur.title = d.title;
      cur.body = d.body;
      cur.list = d.list;
      cur.actions = d.actions;
      cur.kind = d.kind;
      cur.icon = d.icon;
      return true;
    }
    // Новое наступление условия
    const p = this.persist[d.key];
    const wasDismissed = this.dismissed.has(d.key);
    const n: Notif = {
      ...d,
      day: s.day,
      minute: s.minute,
      ord: ++this.ordSeq,
      read: !!p?.r,
      resolved: false,
    };
    this.map.set(d.key, n);
    this.trim();
    if (wasDismissed) return true; // закрыто игроком, пока условие держится (в т. ч. до перезагрузки)
    if (condition && !n.read) {
      const last = this.lastPopupAbs.get(d.key);
      if (last === undefined || abs - last >= POPUP_COOLDOWN_MIN) {
        this.lastPopupAbs.set(d.key, abs);
        this.pushPopup(n);
      }
    }
    return true;
  }

  private trim(): void {
    if (this.map.size <= ITEMS_LIMIT) return;
    // Сначала уходят старые события и решённые условия
    const victims = [...this.map.values()].filter((n) => n.resolved || !n.actionable).sort((a, b) => a.ord - b.ord);
    for (const v of victims) {
      if (this.map.size <= ITEMS_LIMIT) break;
      this.map.delete(v.key);
      this.removePopup(v.key);
    }
  }

  // ─── Условия по магазину ───
  private storeConditions(s: GameState, st: Store, out: Desired[], absorbed: Set<string>): void {
    const outs: string[] = [];
    const lows: { pid: string; qty: number; hours: number }[] = [];
    for (const pid of st.assortment) {
      const qty = st.inventory[pid]?.qty ?? 0;
      const hk = `${st.id}:${pid}`;
      if (!this.history.has(hk)) continue; // на пустом старте подсказывает сцена
      if (qty <= 0) {
        outs.push(pid);
        continue;
      }
      const rate = this.rates.get(hk) ?? 0;
      if (rate <= 0) continue; // товар не продавался последние дни — прогнозировать нечего
      const threshold = Math.max(LOW_MIN, rate * LOW_HOURS);
      if (qty >= threshold) continue;
      const rule = s.rules.find((r) => r.enabled && r.storeId === st.id && r.productId === pid);
      // Правило сработает (остаток ниже минимума) или сработает раньше, чем запас станет критичным
      if (rule && (qty < rule.minStock || rule.minStock >= threshold)) continue;
      lows.push({ pid, qty, hours: qty / rate });
    }

    const hasRule = (pid: string) => s.rules.some((r) => r.enabled && r.storeId === st.id && r.productId === pid);
    const multi = s.stores.length > 1;
    const where = multi ? `«${st.name}»` : st.name;

    // 1. Закончился товар
    if (outs.length > MERGE_OVER) {
      for (const pid of outs) absorbed.add(`out:${st.id}:${pid}`);
      out.push({
        key: `outmany:${st.id}`,
        kind: 'danger',
        icon: 'box',
        title: `Закончились ${outs.length} ${plural(outs.length, 'товар', 'товара', 'товаров')}`,
        body: `${where}: покупатели не могут их купить — продажи теряются.`,
        list: outs.map((pid) => shortName(pid)),
        storeId: st.id,
        actionable: true,
        actions: [{ type: 'buy', label: 'Закупить', storeId: st.id, productId: outs[0]! }],
      });
    } else {
      for (const pid of outs) {
        const actions: NotifAction[] = [{ type: 'buy', label: 'Закупить', storeId: st.id, productId: pid }];
        if (!hasRule(pid)) actions.push({ type: 'automation', label: 'Настроить автозаказ', storeId: st.id, productId: pid });
        out.push({
          key: `out:${st.id}:${pid}`,
          kind: 'danger',
          icon: 'box',
          title: `${shortName(pid)} ${PRODUCT_ENDED(pid)}`,
          body: `Осталось 0 шт. · ${where}. Покупатели не могут его купить — продажи теряются.`,
          storeId: st.id,
          actionable: true,
          actions,
        });
      }
    }

    // 2. Низкий остаток
    if (lows.length > MERGE_OVER) {
      for (const l of lows) absorbed.add(`low:${st.id}:${l.pid}`);
      lows.sort((a, b) => a.hours - b.hours);
      out.push({
        key: `lowmany:${st.id}`,
        kind: 'warn',
        icon: 'box',
        title: `Заканчиваются ${lows.length} ${plural(lows.length, 'товар', 'товара', 'товаров')}`,
        body: `${where}: запаса хватит меньше чем на ${LOW_HOURS} ч торговли.`,
        list: lows.map((l) => `${shortName(l.pid)} — ${l.qty} шт.`),
        storeId: st.id,
        actionable: true,
        actions: [{ type: 'buy', label: 'Закупить', storeId: st.id, productId: lows[0]!.pid }],
      });
    } else {
      for (const l of lows) {
        const actions: NotifAction[] = [{ type: 'buy', label: 'Закупить', storeId: st.id, productId: l.pid }];
        if (!hasRule(l.pid)) actions.push({ type: 'automation', label: 'Настроить автозаказ', storeId: st.id, productId: l.pid });
        const forecast = forecastText(l.hours);
        out.push({
          key: `low:${st.id}:${l.pid}`,
          kind: 'warn',
          icon: 'box',
          title: `${shortName(l.pid)} ${PRODUCT_ENDING(l.pid)} — осталось ${l.qty} шт.`,
          body: `${cap(forecast)} · ${where}.`,
          storeId: st.id,
          actionable: true,
          actions,
        });
      }
    }

    // 5. Недостаточно денег на закупку
    if (outs.length) {
      const need = minPurchaseCost(s, st, outs);
      if (need !== null && st.cash < need) {
        const personal = s.personalCash > 0 ? ` Личные деньги: ${fmtMoney(s.personalCash)} — их можно вложить в кассу.` : '';
        out.push({
          key: `cash:${st.id}`,
          kind: 'warn',
          icon: 'wallet',
          title: 'Не хватает денег на закупку',
          body: `${where}: в кассе ${fmtMoney(st.cash)}, самая дешёвая поставка — от ${fmtMoney(need)}.${personal}`,
          storeId: st.id,
          actionable: true,
          actions: [{ type: 'finance', label: 'Финансы', storeId: st.id }],
        });
      }
    }
  }

  // ─── 4. Готовность к расширению ───
  private growthConditions(s: GameState, out: Desired[]): void {
    const goal = stageGoal(s);
    if (goal?.ready) {
      out.push({
        key: `ready:stage${goal.toStage}`,
        kind: 'success',
        icon: 'rocket',
        title: `Можно ${goal.action.toLowerCase()}`,
        body: `${goal.title}: все условия выполнены. Стоимость ${fmtMoney(goal.cost)}.`,
        actionable: true,
        actions: [{ type: 'growth', label: 'Развитие' }],
      });
    }
    const main = s.stores[0];
    if (s.stage === 3 && main && s.stores.length < MAX_STORES) {
      const cost = openStoreCost(s);
      if (main.cash >= cost) {
        out.push({
          key: `ready:store${s.stores.length + 1}`,
          kind: 'success',
          icon: 'rocket',
          title: 'Доступно открытие новой точки',
          body: `В кассе «${main.name}» ${fmtMoney(main.cash)}, открытие стоит ${fmtMoney(cost)}.`,
          actionable: true,
          actions: [{ type: 'growth', label: 'Развитие' }],
        });
      }
    }
  }

  // ─── 3. Лента событий движка ───
  private ingestEvents(s: GameState, live: boolean, lastSeen: number): boolean {
    let changed = false;
    const fresh = s.events.filter((e) => e.id > lastSeen);
    if (!fresh.length) {
      // Движок мог начать нумерацию заново (новая игра) — не застреваем
      const maxId = s.events.length ? s.events[s.events.length - 1]!.id : -1;
      if (maxId < this.lastEventId) this.lastEventId = maxId;
      return false;
    }
    for (const e of fresh) if (this.ingestEvent(s, e, live)) changed = true;
    this.lastEventId = fresh[fresh.length - 1]!.id;
    this.flushPersist();
    return changed;
  }

  private ingestEvent(s: GameState, e: GameEvent, live: boolean): boolean {
    const st = e.storeId ? s.stores.find((x) => x.id === e.storeId) : undefined;
    const at = { day: e.day, minute: e.minute };
    switch (e.kind) {
      case 'automation_fail': {
        const ruleId = /правило (\S+)/.exec(e.text)?.[1] ?? `ev${e.id}`;
        const rule = s.rules.find((r) => r.id === ruleId);
        let reason = e.text.includes(' — ') ? e.text.slice(e.text.indexOf(' — ') + 3) : e.text;
        // Движок дописывает нехватку в скобках, даже если она уже есть в тексте ошибки — убираем повтор
        const dup = /\s\(не хватает [^)]*\)$/.exec(reason);
        if (dup && reason.slice(0, dup.index).includes('не хватает')) reason = reason.slice(0, dup.index);
        const productId = rule?.productId;
        const pname = productId ? `«${PRODUCT_MAP[productId]?.name ?? productId}»` : 'товар';
        return this.upsertEvent(
          {
            key: `afail:${ruleId}`,
            kind: 'danger',
            icon: 'bot',
            title: 'Автозаказ не смог заказать товар',
            body: `${st ? `${st.name}, ` : ''}${pname}: ${reason}`,
            storeId: e.storeId,
            actionable: true,
            actions: [
              { type: 'finance', label: 'Финансы', storeId: e.storeId },
              { type: 'automation', label: 'Автозаказ', storeId: e.storeId ?? s.stores[0]?.id ?? 'S1', productId },
            ],
          },
          at,
          live,
          true,
        );
      }
      case 'automation': {
        const ruleId = /правило (\S+)/.exec(e.text)?.[1];
        let changed = false;
        if (ruleId) {
          const f = this.map.get(`afail:${ruleId}`);
          if (f && !f.resolved) {
            this.resolve(f);
            changed = true;
          }
        }
        const key = `auto:${e.day}`;
        const cur = this.map.get(key);
        const count = (this.autoCount.get(key) ?? 0) + 1;
        this.autoCount.set(key, count);
        const list = [...(cur?.list ?? []), e.text].slice(-20);
        const d: Desired = {
          key,
          kind: 'info',
          icon: 'bot',
          title: `Автозаказ: ${count} ${plural(count, 'поставка', 'поставки', 'поставок')}`,
          body: e.text,
          list,
          actionable: false,
          actions: [{ type: 'automation', label: 'Автозаказ', storeId: e.storeId ?? s.stores[0]?.id ?? 'S1' }],
        };
        if (cur) {
          cur.title = d.title;
          cur.body = d.body;
          cur.list = list;
          cur.ord = ++this.ordSeq;
          return true;
        }
        return this.upsertEvent(d, at, live, true) || changed;
      }
      case 'buyer': {
        const storeId = e.storeId ?? s.stores[0]?.id ?? 'S1';
        const settings: NotifAction = { type: 'staff', label: 'Настроить закупщика', storeId };
        if (e.code === 'disabled') {
          const changed = this.resolveBuyerFails(storeId);
          return (
            this.upsertEvent(
              { key: `buyer-off:${storeId}`, kind: 'info', icon: 'cart', title: 'Для этой точки закупщик отключён', body: e.text, storeId, actionable: false, actions: [settings] },
              at,
              live,
              true,
            ) || changed
          );
        }
        if (e.code === 'enabled') {
          const off = this.map.get(`buyer-off:${storeId}`);
          if (!off || off.resolved) return false;
          this.resolve(off);
          return true;
        }
        // Успешные заказы одной точки за день — одна карточка, всплывает только первая
        const changed = this.resolveBuyerFails(storeId);
        const key = `buyer:${storeId}:${e.day}`;
        const cur = this.map.get(key);
        const count = (this.autoCount.get(key) ?? 0) + 1;
        this.autoCount.set(key, count);
        const short = e.text.replace(/^[^:]+:\s*/, '');
        const list = [...(cur?.list ?? []), short].slice(-20);
        const title = count === 1 ? 'Закупщик оформил заказ' : `Закупщик: ${count} ${plural(count, 'заказ', 'заказа', 'заказов')} за день`;
        if (cur && !cur.resolved) {
          cur.title = title;
          cur.body = e.text;
          cur.list = count > 1 ? list : undefined;
          cur.ord = ++this.ordSeq;
          return true;
        }
        return this.upsertEvent({ key, kind: 'success', icon: 'cart', title, body: e.text, storeId, actionable: false, actions: [settings] }, at, live, true) || changed;
      }
      case 'buyer_fail': {
        const storeId = e.storeId ?? s.stores[0]?.id ?? 'S1';
        const code = e.code ?? 'error';
        const settings: NotifAction = { type: 'staff', label: code === 'nostaff' ? 'Нанять закупщика' : 'Настроить закупщика', storeId };
        const TITLES: Record<string, string> = {
          money: 'Закупщику не хватает денег',
          space: 'На складе нет места для следующей партии',
          nostaff: 'Закупщик остановлен: сотрудник не нанят',
          minorder: 'Заказ закупщика меньше минимального',
          supplier: 'Поставщик закупщика не возит товар',
        };
        const actions: NotifAction[] = code === 'money' ? [{ type: 'finance', label: 'Финансы', storeId }, settings] : [settings];
        return this.upsertEvent(
          {
            key: `bfail:${storeId}:${code}`,
            kind: code === 'money' || code === 'error' ? 'danger' : 'warn',
            icon: 'cart',
            title: TITLES[code] ?? 'Закупщик не смог оформить заказ',
            body: e.text,
            storeId,
            actionable: true,
            actions,
          },
          at,
          live,
          true,
        );
      }
      case 'stage':
        return this.upsertEvent(
          { key: `ev:${e.id}`, kind: 'success', icon: 'rocket', title: 'Новый этап', body: e.text, actionable: false, actions: [{ type: 'growth', label: 'Развитие' }] },
          at,
          live,
          true,
        );
      case 'store':
        return this.upsertEvent({ key: `ev:${e.id}`, kind: 'success', icon: 'rocket', title: 'Новая точка открыта', body: e.text, storeId: e.storeId, actionable: false, actions: [] }, at, live, true);
      case 'day': {
        const m = /^День (\d+) закрыт\.?\s*/.exec(e.text);
        // Закрытие дня оболочка показывает «чеком дня» — здесь только запись в центре, прочитанная
        return this.upsertEvent(
          { key: `day:${e.day}`, kind: 'info', icon: 'check', title: `День ${m?.[1] ?? e.day} закрыт`, body: m ? e.text.slice(m[0].length) || e.text : e.text, actionable: false, actions: [] },
          at,
          live,
          false,
          true,
        );
      }
      case 'warning':
        return this.upsertEvent(
          { key: `ev:${e.id}`, kind: 'warn', icon: 'wallet', title: 'Внимание: деньги', body: e.text, storeId: e.storeId, actionable: false, actions: [{ type: 'finance', label: 'Финансы', storeId: e.storeId }] },
          at,
          live,
          true,
        );
      default:
        return false;
    }
  }

  /** Добавить запись из события. popup=false — без всплывающей карточки; markRead — сразу прочитана. */
  private upsertEvent(d: Desired, at: { day: number; minute: number }, live: boolean, popup: boolean, markRead = false): boolean {
    const cur = this.map.get(d.key);
    if (cur && !cur.resolved) {
      cur.body = d.body;
      cur.actions = d.actions;
      cur.day = at.day;
      cur.minute = at.minute;
      return true;
    }
    if (this.dismissed.has(d.key) && !this.isCondition(d.key)) return false;
    const p = this.persist[d.key];
    const n: Notif = { ...d, day: at.day, minute: at.minute, ord: ++this.ordSeq, read: markRead || !live || !!p?.r, resolved: false };
    if (!live && !p?.r && !markRead) {
      // Старые события при первом запуске — в центр как прочитанные
      n.read = true;
    }
    this.map.set(d.key, n);
    this.trim();
    if (this.dismissed.has(d.key)) return true;
    if (live && popup && !n.read) this.pushPopup(n);
    return true;
  }

  /** Сбой автозаказа решён: правило удалено, выключено или остаток уже не ниже минимума. */
  private checkAutomationFailures(s: GameState): boolean {
    let changed = false;
    for (const n of [...this.map.values()]) {
      if (!n.key.startsWith('afail:') || n.resolved) continue;
      const rule = s.rules.find((r) => `afail:${r.id}` === n.key);
      const st = rule ? s.stores.find((x) => x.id === rule.storeId) : undefined;
      if (!rule || !rule.enabled || !st || (st.inventory[rule.productId]?.qty ?? 0) >= rule.minStock) {
        this.resolve(n);
        changed = true;
      }
    }
    return changed;
  }

  /** Проблема закупщика решена: закупщик снова нанят, отключён для точки или точки больше нет. */
  private checkBuyerFailures(s: GameState): boolean {
    let changed = false;
    for (const n of [...this.map.values()]) {
      if (!n.key.startsWith('bfail:') || n.resolved) continue;
      const [, storeId, code] = n.key.split(':');
      const st = s.stores.find((x) => x.id === storeId);
      const hired = !!st && (st.staff.buyer ?? 0) > 0;
      const gone = !st || !st.buyer.enabled || (code === 'nostaff' ? hired : !hired);
      if (gone) {
        this.resolve(n);
        changed = true;
      }
    }
    return changed;
  }

  /** Закупщик снова смог заказать или был отключён: прошлые отказы по точке больше не требуют действия. */
  private resolveBuyerFails(storeId: string | undefined): boolean {
    let changed = false;
    for (const n of [...this.map.values()]) {
      if (n.resolved || !n.key.startsWith(`bfail:${storeId}:`)) continue;
      this.resolve(n);
      changed = true;
    }
    return changed;
  }

  // ─── 6. Конец рабочего дня ───
  private closingSoon(s: GameState): boolean {
    if (s.minute < CLOSING_SOON_MINUTE || s.minute >= CLOSE_MINUTE) return false;
    const key = `close:${s.day}`;
    if (this.map.has(key) || this.dismissed.has(key)) return false;
    return this.upsertEvent(
      {
        key,
        kind: 'info',
        icon: 'clock',
        title: 'До закрытия час',
        body: `Магазины закрываются в ${fmtTime(CLOSE_MINUTE)}. Проверьте остатки на завтра.`,
        actionable: false,
        actions: [],
      },
      { day: s.day, minute: s.minute },
      true,
      true,
    );
  }

  // ─── Всплывающий стек ───
  private pushPopup(n: Notif): void {
    let popups = this.state.popups.filter((k) => k !== n.key);
    popups.push(n.key);
    while (popups.length > POPUP_LIMIT) {
      // Вытесняем сначала самую старую информационную карточку, затем самую старую вообще
      const idx = popups.findIndex((k) => {
        const x = this.map.get(k);
        return !x || x.kind === 'info' || x.kind === 'success';
      });
      const drop = popups[idx >= 0 && idx < popups.length - 1 ? idx : 0]!;
      popups = popups.filter((k) => k !== drop);
      this.clearPopupTimer(drop);
    }
    this.state = { ...this.state, popups };
    if (n.kind === 'info' || n.kind === 'success') {
      this.clearPopupTimer(n.key);
      this.popupTimers.set(
        n.key,
        setTimeout(() => {
          this.popupTimers.delete(n.key);
          this.removePopup(n.key);
          this.publish();
        }, POPUP_AUTOHIDE_MS),
      );
    }
  }

  private clearPopupTimer(key: string): void {
    const t = this.popupTimers.get(key);
    if (t) clearTimeout(t);
    this.popupTimers.delete(key);
  }

  private removePopup(key: string): void {
    this.clearPopupTimer(key);
    if (!this.state.popups.includes(key)) return;
    this.state = { ...this.state, popups: this.state.popups.filter((k) => k !== key) };
  }

  private publish(): void {
    const items = [...this.map.values()].filter((n) => !this.dismissed.has(n.key)).sort((a, b) => b.ord - a.ord);
    const unread = items.reduce((a, n) => a + (!n.read && !n.resolved ? 1 : 0), 0);
    const popups = this.state.popups.filter((k) => this.map.has(k) && !this.dismissed.has(k));
    this.state = { items: items.map((n) => ({ ...n })), popups, unread };
    for (const l of this.listeners) l();
  }
}

// Род для заголовков: «Вода закончилась», «Хлеб закончился», «Чипсы закончились»
const GENDER_OVERRIDE: Record<string, 'f' | 'm' | 'n' | 'pl'> = { coffee: 'm' };

function genderOf(pid: string): 'f' | 'm' | 'n' | 'pl' {
  if (GENDER_OVERRIDE[pid]) return GENDER_OVERRIDE[pid]!;
  const name = shortName(pid).toLowerCase();
  const word = name.split(/\s+/)[0] ?? name;
  if (/(ы|и)$/.test(word)) return 'pl';
  if (/(а|я|ь)$/.test(word)) return word.endsWith('ь') ? 'm' : 'f';
  if (/(о|е|ё)$/.test(word)) return 'n';
  return 'm';
}

function PRODUCT_ENDED(pid: string): string {
  return { f: 'закончилась', m: 'закончился', n: 'закончилось', pl: 'закончились' }[genderOf(pid)];
}

function PRODUCT_ENDING(pid: string): string {
  return genderOf(pid) === 'pl' ? 'заканчиваются' : 'заканчивается';
}

/**
 * Самая дешёвая возможная поставка любого из закончившихся товаров: у доступных поставщиков нужной категории
 * сумма товара не меньше минимального заказа поставщика (и не меньше одной единицы) плюс доставка.
 */
export function minPurchaseCost(s: GameState, st: Store, productIds: string[]): Kopecks | null {
  let best: number | null = null;
  const sups = availableSuppliers(s);
  for (const pid of productIds) {
    const p = PRODUCT_MAP[pid];
    if (!p) continue;
    for (const sup of sups) {
      if (!sup.categories.includes(p.category)) continue;
      const unit = supplierUnitCost(sup, pid);
      const qty = Math.max(1, Math.ceil(sup.minOrder / Math.max(1, unit)));
      const total = unit * qty + deliveryFee(st, sup);
      if (best === null || total < best) best = total;
    }
  }
  return best;
}

export function runNotifAction(a: NotifAction): void {
  switch (a.type) {
    case 'buy':
      ui.setStore(a.storeId);
      ui.openTrade({ tab: 'buy', productId: a.productId });
      break;
    case 'automation':
      ui.openAutomation({ productId: a.productId, storeId: a.storeId });
      break;
    case 'finance':
      if (a.storeId) ui.setStore(a.storeId);
      ui.go('finance');
      break;
    case 'staff':
      ui.openStaff({ storeId: a.storeId, focus: 'buyer' });
      break;
    case 'growth':
      ui.openGrowth({});
      break;
  }
}

export const notifications = new NotificationCenter();

export function useNotifications(): NotifState {
  return useSyncExternalStore(notifications.subscribe, notifications.get);
}

export function useUnreadCount(): number {
  return useSyncExternalStore(notifications.subscribe, () => notifications.get().unread);
}
