// Закупщик — сотрудник точки, который сам пополняет запасы по правилам владельца.
//
// Как устроено:
// • Настройки (Store.buyer) у каждой точки свои. Закупщик работает, только если он нанят в этой точке
//   (staff.buyer > 0) и настройка включена.
// • Проверка привязана к игровому времени: после продаж (для проданных товаров), в начале дня и раз в игровой
//   час (для всех товаров). Никакого опроса по реальным секундам.
// • Заказ товара запускается, когда остаток опускается до порога (minStock) или ниже.
// • Защита от дублей: после заказа товар «разряжен» (armed = false) и не заказывается снова, пока остаток
//   не поднимется выше порога. Если партия не подняла остаток выше порога, следующий заказ возможен не раньше
//   чем через игровой час. Неудачная попытка повторяется не чаще раза в игровой час.
// • Поставки в игре мгновенные, поэтому «ожидающих» заказов нет: товар приходит сразу, как и у ручной закупки.
// • Правило автозаказа приоритетнее закупщика: если для товара точки включено правило, закупщик этот товар
//   не трогает. Так два механизма никогда не заказывают один и тот же товар.
// • Успешная закупка проводится обычной поставкой (executePurchase): операция «Поставка» + операция доставки
//   в общем журнале, склад и касса меняются там же. Неудачная попытка не меняет ни денег, ни склада.
import { CATEGORIES, FORMATS, PRODUCT_MAP, SHELF_TARGET, STAFF, SUPPLIER_MAP } from './catalog';
import {
  absMinute,
  availableSuppliers,
  capacityOf,
  dailyFixedCosts,
  deliveryFee,
  executePurchase,
  getStore,
  isProductUnlocked,
  isSupplierAvailable,
  pushEvent,
  shortName,
  stockQty,
  stockUnits,
  supplierUnitCost,
  type LineRequest,
} from './game';
import type { ActionResult, BuyerConfig, BuyerFailCode, BuyerItemState, BuyerLogEntry, GameState, Kopecks, Store, Supplier, TickContext } from './types';
import { fmtMoney } from './util';

export const BUYER_RETRY_MIN = 60; // повтор после неудачи и повторный заказ «неподнявшегося» товара — не чаще раза в игровой час
export const BUYER_LOG_LIMIT = 400;
export const BUYER_DEFAULT_QTY = 30;
export const BUYER_DEFAULT_MIN = 10;

export function defaultBuyerConfig(): BuyerConfig {
  return {
    enabled: false,
    scope: 'all',
    products: [],
    supplierId: 'auto',
    mode: 'fixed',
    fixedQty: BUYER_DEFAULT_QTY,
    minStock: BUYER_DEFAULT_MIN,
    keepReserve: true,
    maxOrder: 0,
  };
}

/** Целевой запас одного места витрины для режима «Пополнять полки полностью». */
export function shelfTarget(st: Store): number {
  return SHELF_TARGET[st.format];
}

export function hasBuyer(st: Store): boolean {
  return (st.staff.buyer ?? 0) > 0;
}

/** Работает ли закупщик точки прямо сейчас (нанят и включён). */
export function buyerActive(st: Store): boolean {
  return hasBuyer(st) && st.buyer.enabled;
}

/** Товары, которые обслуживает закупщик (без учёта правил автозаказа). */
export function buyerProducts(s: GameState, st: Store): string[] {
  const list = st.buyer.scope === 'all' ? st.assortment : st.buyer.products.filter((pid) => st.assortment.includes(pid));
  return list.filter((pid) => isProductUnlocked(s, pid));
}

export function ruleFor(s: GameState, storeId: string, productId: string) {
  return s.rules.find((r) => r.enabled && r.storeId === storeId && r.productId === productId);
}

/** Кто отвечает за снабжение товара в точке: правило автозаказа, закупщик или игрок вручную. */
export type SupplyOwner = { kind: 'rule'; ruleId: string } | { kind: 'buyer' } | { kind: 'manual' };

export function supplyOwner(s: GameState, st: Store, productId: string): SupplyOwner {
  const rule = ruleFor(s, st.id, productId);
  if (rule) return { kind: 'rule', ruleId: rule.id };
  if (buyerActive(st) && buyerProducts(s, st).includes(productId)) return { kind: 'buyer' };
  return { kind: 'manual' };
}

/** Закупщик точки отвечает за товар (используется, чтобы «умный снабженец» симуляции не дублировал заказ). */
export function buyerCovers(s: GameState, st: Store, productId: string): boolean {
  return supplyOwner(s, st, productId).kind === 'buyer';
}

function itemState(st: Store, pid: string): BuyerItemState {
  return (st.buyerState[pid] ??= { armed: true, lastOrderAbs: -1e9, lastFailAbs: -1e9 });
}

/** Сколько заказать по товару в текущем режиме (без учёта денег и места). */
function wantedQty(st: Store, pid: string): number {
  if (st.buyer.mode === 'fixed') return st.buyer.fixedQty;
  return Math.max(0, shelfTarget(st) - stockQty(st, pid));
}

/** Поставщики для товара, от выгодного к дорогому. */
function suppliersFor(s: GameState, pid: string): Supplier[] {
  const p = PRODUCT_MAP[pid]!;
  return availableSuppliers(s)
    .filter((x) => x.categories.includes(p.category))
    .sort((a, b) => a.priceFactor - b.priceFactor || a.minOrder - b.minOrder);
}

interface Failure {
  code: BuyerFailCode;
  reason: string;
  supplierId?: string;
  lines: LineRequest[];
  goods?: Kopecks;
  fee?: Kopecks;
  shortfall?: Kopecks;
}

/** Деньги, которые закупщик может потратить: касса минус резерв на сегодняшние обязательные платежи и предел заказа. */
export function buyerBudget(st: Store): { budget: Kopecks; reserve: Kopecks } {
  const f = dailyFixedCosts(st);
  const reserve = st.buyer.keepReserve ? f.rent + f.utilities + f.salary : 0;
  let budget = st.cash - reserve;
  if (st.buyer.maxOrder > 0) budget = Math.min(budget, st.buyer.maxOrder);
  return { budget, reserve };
}

function goodsOf(sup: Supplier, lines: LineRequest[]): Kopecks {
  return lines.reduce((a, l) => a + supplierUnitCost(sup, l.productId) * l.qty, 0);
}

/** Уменьшить партии пропорционально, чтобы уложиться в сумму товаров budgetGoods. */
function scaleToBudget(sup: Supplier, lines: LineRequest[], budgetGoods: Kopecks): LineRequest[] {
  const total = goodsOf(sup, lines);
  if (total <= budgetGoods) return lines;
  if (budgetGoods <= 0) return [];
  const f = budgetGoods / total;
  const res = lines.map((l) => ({ productId: l.productId, qty: Math.floor(l.qty * f) }));
  let t = goodsOf(sup, res);
  while (t > budgetGoods) {
    const big = res.reduce((a, b) => (b.qty > a.qty ? b : a));
    if (big.qty <= 0) break;
    big.qty--;
    t -= supplierUnitCost(sup, big.productId);
  }
  return res.filter((l) => l.qty > 0);
}

/**
 * Одна проверка закупщика точки. only — проверить только эти товары (после продажи), иначе все.
 * Возвращает записи журнала закупщика, созданные этой проверкой.
 */
export function runBuyer(s: GameState, st: Store, ctx: TickContext | undefined, only?: string[]): BuyerLogEntry[] {
  if (!buyerActive(st)) return [];
  const cfg = st.buyer;
  const now = absMinute(s);
  const products = buyerProducts(s, st).filter((pid) => (!only || only.includes(pid)) && !ruleFor(s, st.id, pid));
  const need: LineRequest[] = [];
  for (const pid of products) {
    const qty = stockQty(st, pid);
    const it = itemState(st, pid);
    if (qty > cfg.minStock) {
      it.armed = true;
      continue;
    }
    if (!it.armed && now - it.lastOrderAbs < BUYER_RETRY_MIN) continue; // заказ уже сделан — ждём
    if (now - it.lastFailAbs < BUYER_RETRY_MIN) continue; // недавно не получилось — не спамим
    const want = wantedQty(st, pid);
    if (want > 0) need.push({ productId: pid, qty: want });
  }
  if (!need.length) return [];

  const failures: Failure[] = [];
  // 1. Поставщики: предпочтительный или автовыбор с учётом минимальной суммы заказа
  const groups = new Map<string, LineRequest[]>();
  const add = (sid: string, l: LineRequest) => (groups.get(sid) ?? groups.set(sid, []).get(sid)!).push(l);
  if (cfg.supplierId !== 'auto') {
    const sup = SUPPLIER_MAP[cfg.supplierId];
    if (!sup || !isSupplierAvailable(s, sup)) {
      failures.push({ code: 'supplier', reason: `Поставщик ${sup ? `«${sup.name}»` : cfg.supplierId} сейчас недоступен — выберите «Автовыбор» или другого поставщика`, lines: need });
    } else {
      const bad = need.filter((l) => !sup.categories.includes(PRODUCT_MAP[l.productId]!.category));
      if (bad.length) {
        const cats = [...new Set(bad.map((l) => CATEGORIES[PRODUCT_MAP[l.productId]!.category].name))].join(', ');
        failures.push({ code: 'supplier', supplierId: sup.id, reason: `«${sup.name}» не поставляет: ${cats}. Выберите «Автовыбор» — закупщик найдёт подходящего поставщика`, lines: bad });
      }
      const ok = need.filter((l) => !bad.includes(l));
      if (ok.length) groups.set(sup.id, ok);
    }
  } else {
    for (const l of need) {
      const sups = suppliersFor(s, l.productId);
      if (!sups.length) failures.push({ code: 'supplier', reason: `Нет доступного поставщика для «${PRODUCT_MAP[l.productId]!.name}»`, lines: [l] });
      else add(sups[0]!.id, l);
    }
    // Группа не набирает минимальную сумму — переносим её товары к поставщику с меньшим минимумом
    for (let pass = 0; pass < 3; pass++) {
      for (const [sid, lines] of [...groups.entries()]) {
        const sup = SUPPLIER_MAP[sid]!;
        if (goodsOf(sup, lines) >= sup.minOrder) continue;
        groups.delete(sid);
        for (const l of lines) {
          const alt = suppliersFor(s, l.productId).find((x) => x.minOrder < sup.minOrder);
          if (alt) add(alt.id, l);
          else failures.push({ code: 'minorder', supplierId: sid, reason: `Минимальный заказ у «${sup.name}» — ${fmtMoney(sup.minOrder)}, партия на ${fmtMoney(goodsOf(sup, [l]))}`, lines: [l] });
        }
      }
    }
  }

  // 2. Место на складе: общая свободная вместимость делится между группами по порядку
  let free = capacityOf(st) - stockUnits(st);
  const entries: BuyerLogEntry[] = [];
  for (const [sid, raw] of groups) {
    const sup = SUPPLIER_MAP[sid]!;
    let lines = raw.map((l) => ({ ...l }));
    const units = lines.reduce((a, l) => a + l.qty, 0);
    if (units > free) {
      if (cfg.mode === 'fixed' || free <= 0) {
        // Фиксированная партия не дробится: если места нет на всю партию — отказ с причиной
        failures.push({ code: 'space', supplierId: sid, reason: `На складе нет места для следующей партии: нужно ${units} шт., свободно ${Math.max(0, free)} шт. из ${capacityOf(st)}`, lines });
        continue;
      }
      const f = free / units;
      lines = lines.map((l) => ({ productId: l.productId, qty: Math.floor(l.qty * f) })).filter((l) => l.qty > 0);
      if (!lines.length) {
        failures.push({ code: 'space', supplierId: sid, reason: `На складе нет места: свободно ${free} шт.`, lines: raw });
        continue;
      }
    }

    // 3. Деньги: резерв на обязательные платежи и предел суммы заказа
    const fee = deliveryFee(st, sup);
    const { budget, reserve } = buyerBudget(st);
    let goods = goodsOf(sup, lines);
    if (goods + fee > budget) {
      const scaled = cfg.mode === 'fill' ? scaleToBudget(sup, lines, budget - fee) : [];
      const scaledGoods = goodsOf(sup, scaled);
      if (scaled.length && scaledGoods >= sup.minOrder) {
        lines = scaled;
        goods = scaledGoods;
      } else {
        const shortfall = goods + fee - budget;
        const why =
          cfg.maxOrder > 0 && budget === cfg.maxOrder
            ? `заказ на ${fmtMoney(goods + fee)} больше предела ${fmtMoney(cfg.maxOrder)}`
            : reserve
              ? `нужно ${fmtMoney(goods + fee)} на партию и ${fmtMoney(reserve)} в резерве на аренду, коммуналку и зарплаты, в кассе ${fmtMoney(st.cash)}`
              : `нужно ${fmtMoney(goods + fee)}, в кассе ${fmtMoney(st.cash)}`;
        failures.push({ code: 'money', supplierId: sid, reason: `Не хватает ${fmtMoney(shortfall)}: ${why}`, lines, goods, fee, shortfall });
        continue;
      }
    }
    if (goods < sup.minOrder) {
      failures.push({ code: 'minorder', supplierId: sid, reason: `Минимальный заказ у «${sup.name}» — ${fmtMoney(sup.minOrder)}, в заказе ${fmtMoney(goods)}. Увеличьте партию или выберите «Автовыбор»`, lines, goods, fee });
      continue;
    }

    // 4. Проведение обычной поставкой
    const before = new Map(lines.map((l) => [l.productId, stockQty(st, l.productId)]));
    const res = executePurchase(s, { storeId: st.id, supplierId: sid, lines, source: 'buyer', note: `Закупщик (${cfg.mode === 'fixed' ? `партия по ${cfg.fixedQty} шт.` : 'пополнение витрины'})` }, ctx);
    if (!res.ok) {
      failures.push({ code: res.shortfall ? 'money' : 'error', supplierId: sid, reason: res.error ?? 'Поставка не прошла', lines, goods, fee, shortfall: res.shortfall });
      continue;
    }
    free -= lines.reduce((a, l) => a + l.qty, 0);
    const op = s.operations.find((o) => o.id === res.data!.opId);
    for (const l of lines) {
      const it = itemState(st, l.productId);
      it.armed = false;
      it.lastOrderAbs = now;
      it.lastFailCode = undefined;
    }
    const entry = logEntry(s, st, ctx, {
      supplierId: sid,
      lines: lines.map((l) => ({ ...l, stockBefore: before.get(l.productId) ?? 0 })),
      goods,
      fee,
      success: true,
      opId: res.data!.opId,
      feeOpId: op?.linkedOpId,
    });
    entries.push(entry);
    if (ctx?.source !== 'simulation') {
      const what = lines.map((l) => `${shortName(l.productId).toLowerCase()} ${l.qty} шт.`).join(', ');
      pushEvent(s, { storeId: st.id, kind: 'buyer', code: 'ok', text: `${st.name}: закупщик оформил заказ у «${sup.name}» — ${what}`, amount: -(goods + fee) });
    }
  }

  // 5. Отказы: запись в журнал закупщика, пауза по товарам, одно событие на причину
  const now2 = absMinute(s);
  const seen = new Set<string>();
  for (const f of failures) {
    for (const l of f.lines) {
      const it = itemState(st, l.productId);
      it.lastFailAbs = now2;
      it.lastFailCode = f.code;
    }
    const entry = logEntry(s, st, ctx, {
      supplierId: f.supplierId,
      lines: f.lines.map((l) => ({ ...l, stockBefore: stockQty(st, l.productId) })),
      goods: f.goods ?? 0,
      fee: f.fee ?? 0,
      success: false,
      code: f.code,
      reason: f.reason,
      shortfall: f.shortfall,
    });
    entries.push(entry);
    if (ctx?.source === 'simulation' || seen.has(f.code)) continue;
    seen.add(f.code);
    const what = f.lines.length === 1 ? shortName(f.lines[0]!.productId).toLowerCase() : `${f.lines.length} товаров`;
    pushEvent(s, { storeId: st.id, kind: 'buyer_fail', code: f.code, text: `${st.name}: закупщик не смог заказать ${what} — ${f.reason}` });
  }
  return entries;
}

function logEntry(
  s: GameState,
  st: Store,
  ctx: TickContext | undefined,
  d: Pick<BuyerLogEntry, 'supplierId' | 'lines' | 'goods' | 'fee' | 'success' | 'code' | 'reason' | 'shortfall' | 'opId' | 'feeOpId'>,
): BuyerLogEntry {
  s.seq.buyer = (s.seq.buyer ?? 0) + 1;
  const e: BuyerLogEntry = {
    id: `BL-${String(s.seq.buyer).padStart(6, '0')}`,
    seq: s.seq.buyer,
    day: s.day,
    minute: s.minute,
    storeId: st.id,
    mode: st.buyer.mode,
    total: d.goods + d.fee,
    source: ctx?.source === 'simulation' ? 'simulation' : 'realtime',
    ...d,
  };
  s.buyerLog.push(e);
  if (s.buyerLog.length > BUYER_LOG_LIMIT) s.buyerLog.splice(0, s.buyerLog.length - BUYER_LOG_LIMIT);
  return e;
}

/** Проверка всех точек сети (начало дня, каждый игровой час). */
export function runAllBuyers(s: GameState, ctx: TickContext | undefined): void {
  for (const st of s.stores) if (buyerActive(st)) runBuyer(s, st, ctx);
}

// ───────────────────────── Настройка ─────────────────────────

export function validateBuyerConfig(s: GameState, st: Store, c: BuyerConfig): string | null {
  if (c.scope !== 'all' && c.scope !== 'selected') return 'Выберите, какие товары обслуживает закупщик';
  if (c.scope === 'selected') {
    if (!c.products.length) return 'Отметьте хотя бы один товар или выберите «Весь ассортимент»';
    const foreign = c.products.filter((pid) => !st.assortment.includes(pid));
    if (foreign.length) return `Товары не входят в ассортимент точки: ${foreign.map((pid) => PRODUCT_MAP[pid]?.name ?? pid).join(', ')}`;
  }
  if (c.supplierId !== 'auto') {
    const sup = SUPPLIER_MAP[c.supplierId];
    if (!sup) return 'Поставщик не найден';
    if (!isSupplierAvailable(s, sup)) return `Поставщик «${sup.name}» ещё недоступен на этом этапе`;
  }
  if (c.mode !== 'fixed' && c.mode !== 'fill') return 'Выберите режим закупки';
  const cap = capacityOf(st);
  if (!Number.isInteger(c.fixedQty) || c.fixedQty < 1) return 'Партия — целое число от 1';
  if (c.fixedQty > cap) return `Партия больше вместимости склада (${cap} шт.)`;
  if (!Number.isInteger(c.minStock) || c.minStock < 0) return 'Порог — целое число от 0';
  if (c.mode === 'fill' && c.minStock >= shelfTarget(st)) return `Порог должен быть меньше целевого запаса витрины (${shelfTarget(st)} шт.)`;
  if (!Number.isInteger(c.maxOrder) || c.maxOrder < 0) return 'Предел заказа не может быть отрицательным';
  return null;
}

export function setBuyerConfig(s: GameState, storeId: string, patch: Partial<BuyerConfig>): ActionResult {
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  const next: BuyerConfig = { ...st.buyer, ...patch, products: [...(patch.products ?? st.buyer.products)] };
  const err = validateBuyerConfig(s, st, next);
  if (err) return { ok: false, error: err };
  const wasEnabled = st.buyer.enabled;
  st.buyer = next;
  // Новые настройки — новая попытка: паузы после прошлых отказов сбрасываются, защита от дублей заказа остаётся
  for (const it of Object.values(st.buyerState)) it.lastFailAbs = -1e9;
  if (wasEnabled && !next.enabled) pushEvent(s, { storeId: st.id, kind: 'buyer', code: 'disabled', text: `${st.name}: закупщик отключён — товар для этой точки снова заказываете вы` });
  if (!wasEnabled && next.enabled && hasBuyer(st)) pushEvent(s, { storeId: st.id, kind: 'buyer', code: 'enabled', text: `${st.name}: закупщик включён` });
  if (buyerActive(st)) runBuyer(s, st, undefined);
  return { ok: true };
}

/** Описание текущих правил закупщика одной строкой. */
export function describeBuyer(st: Store): string {
  const c = st.buyer;
  const what = c.scope === 'all' ? 'весь ассортимент' : `${c.products.length} выбранных товаров`;
  const how = c.mode === 'fixed' ? `партией по ${c.fixedQty} шт.` : `до ${shelfTarget(st)} шт. на месте витрины`;
  const sup = c.supplierId === 'auto' ? 'поставщик — автовыбор' : `поставщик «${SUPPLIER_MAP[c.supplierId]?.name ?? c.supplierId}»`;
  return `Когда остаток ≤ ${c.minStock} шт. — заказать ${how}; ${what}; ${sup}`;
}

export const BUYER_ROLE = STAFF.buyer;
export const BUYER_FORMAT_NOTE = `Закупщик доступен в форматах «${FORMATS.shop.name}» и «${FORMATS.chain.name}», один на точку`;
