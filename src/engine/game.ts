import {
  CATEGORIES,
  CLOSE_MINUTE,
  CUSTOMER_TYPES,
  EXPENSE_NAMES,
  FIRST_NAMES,
  FORMATS,
  HOUR_CURVE,
  LAST_INITIALS,
  LOCATION_MAP,
  LOOK_VARIANTS,
  MARKETING_BOOST,
  MARKETING_DAYS,
  MAX_STORES,
  OPEN_MINUTE,
  PRODUCTS,
  PRODUCT_MAP,
  STAFF,
  STAGE_NAMES,
  SUPPLIERS,
  SUPPLIER_MAP,
  UPGRADE_SHOP_COST,
  rub,
} from './catalog';
import { adaptDemand, demandMult } from './demand';
import { firstIndexOfDay } from './finance';
import { buyerActive, buyerCovers, defaultBuyerConfig, runAllBuyers, runBuyer } from './procurement';
import { categoriesForStage, openStoreCost, ruleLimit, stageGoal } from './progression';
import type {
  ActionResult,
  AutomationLogEntry,
  AutomationRule,
  Counterparty,
  ExpenseCategory,
  GameEvent,
  GameState,
  Kopecks,
  OpLine,
  OpSource,
  Operation,
  StaffRole,
  StockChange,
  Store,
  StoreDayCounters,
  Supplier,
  TickContext,
} from './types';
import { clamp, fmtMoney, isWeekend, poisson, rand, randInt, weightedPick } from './util';

// 2 — закупщик (staff.buyer, Store.buyer, buyerLog) и визуальный профиль точки (Store.look)
export const SAVE_VERSION = 2;

// ───────────────────────── Справочные вычисления ─────────────────────────

export function getStore(s: GameState, id: string): Store | undefined {
  return s.stores.find((x) => x.id === id);
}

export function absMinute(s: GameState): number {
  return s.day * 1440 + s.minute;
}

export function capacityOf(st: Store): number {
  return Math.round(FORMATS[st.format].capacity * (1 + 0.3 * st.staff.stockkeeper));
}

export function stockUnits(st: Store): number {
  let n = 0;
  for (const it of Object.values(st.inventory)) n += it.qty;
  return n;
}

export function stockQty(st: Store, productId: string): number {
  return st.inventory[productId]?.qty ?? 0;
}

export function serviceCapacity(st: Store): number {
  return FORMATS[st.format].baseService + 22 * st.staff.cashier;
}

export function isSupplierAvailable(s: GameState, sup: Supplier): boolean {
  return sup.minStage <= s.stage;
}

export function availableSuppliers(s: GameState): Supplier[] {
  return SUPPLIERS.filter((x) => isSupplierAvailable(s, x));
}

export function supplierUnitCost(sup: Supplier, productId: string): Kopecks {
  const p = PRODUCT_MAP[productId]!;
  return Math.round(p.baseCost * sup.priceFactor);
}

export function deliveryFee(st: Store, sup: Supplier): Kopecks {
  return st.staff.stockkeeper > 0 ? Math.round(sup.deliveryFee * 0.75) : sup.deliveryFee;
}

export function isProductUnlocked(s: GameState, productId: string): boolean {
  const p = PRODUCT_MAP[productId];
  return !!p && CATEGORIES[p.category].stage <= s.stage;
}

export function dailyFixedCosts(st: Store): { rent: Kopecks; utilities: Kopecks; salary: Kopecks } {
  const f = FORMATS[st.format];
  const salary = (Object.keys(STAFF) as StaffRole[]).reduce((a, r) => a + STAFF[r].salary * st.staff[r], 0);
  return { rent: Math.round((f.rent * st.rentFactor) / 100) * 100, utilities: f.utilities, salary };
}

export function priceAttractiveness(s: GameState, productId: string): number {
  const p = PRODUCT_MAP[productId]!;
  const price = s.prices[productId] ?? p.baseRetail;
  return clamp(Math.pow(p.baseRetail / price, 1.6), 0.05, 3);
}

export function counters(st: Store, day: number): StoreDayCounters {
  let c = st.counters[day];
  if (!c) {
    c = { customers: 0, buyers: 0, lostStockout: 0, lostQueue: 0, lostUnits: 0 };
    st.counters[day] = c;
  }
  return c;
}

// ───────────────────────── Журнал и события ─────────────────────────

function pushOp(s: GameState, st: Store, data: Omit<Operation, 'id' | 'seq' | 'day' | 'minute' | 'storeId' | 'cashBefore' | 'cashAfter'>): Operation {
  const seq = ++s.seq.op;
  const cashBefore = st.cash;
  st.cash += data.cashDelta;
  const op: Operation = {
    id: `OP-${String(seq).padStart(6, '0')}`,
    seq,
    day: s.day,
    minute: s.minute,
    storeId: st.id,
    cashBefore,
    cashAfter: st.cash,
    ...data,
  };
  s.operations.push(op);
  return op;
}

export function pushEvent(s: GameState, ev: Omit<GameEvent, 'id' | 'day' | 'minute'>): void {
  s.events.push({ id: ++s.seq.event, day: s.day, minute: s.minute, ...ev });
  if (s.events.length > 150) s.events.splice(0, s.events.length - 150);
}

function claimRequest(s: GameState, requestId?: string): boolean {
  if (!requestId) return true;
  if (s.processedRequests.includes(requestId)) return false;
  return true;
}

function rememberRequest(s: GameState, requestId?: string): void {
  if (!requestId) return;
  s.processedRequests.push(requestId);
  if (s.processedRequests.length > 300) s.processedRequests.splice(0, s.processedRequests.length - 300);
}

function markAvailable(s: GameState, productId: string): void {
  const list = (s.dailyAvail[s.day] ??= []);
  if (!list.includes(productId)) list.push(productId);
}

// Короткое название товара для ленты событий: без фасовки и торговой марки в кавычках
export function shortName(productId: string): string {
  const p = PRODUCT_MAP[productId];
  if (!p) return productId;
  return p.name.split(/ «| \d/)[0]!.trim();
}

// ───────────────────────── Поставки ─────────────────────────

export interface LineRequest {
  productId: string;
  qty: number;
}

export interface PurchaseRequest {
  storeId: string;
  supplierId: string;
  lines: LineRequest[];
  source: OpSource;
  requestId?: string;
  ruleId?: string;
  note?: string;
}

export interface PurchaseQuote {
  errors: string[];
  lines: { productId: string; qty: number; unitCost: Kopecks; amount: Kopecks }[];
  goodsTotal: Kopecks;
  fee: Kopecks;
  total: Kopecks;
  cash: Kopecks;
  shortfall: Kopecks; // сколько денег не хватает (0, если хватает)
  units: number;
  freeCapacity: number;
  newProducts: string[];
}

export function quotePurchase(s: GameState, req: PurchaseRequest): PurchaseQuote {
  const errors: string[] = [];
  const st = getStore(s, req.storeId);
  const sup = SUPPLIER_MAP[req.supplierId];
  const q: PurchaseQuote = { errors, lines: [], goodsTotal: 0, fee: 0, total: 0, cash: st?.cash ?? 0, shortfall: 0, units: 0, freeCapacity: 0, newProducts: [] };
  if (!st) {
    errors.push('Магазин не найден');
    return q;
  }
  if (!sup) {
    errors.push('Поставщик не найден');
    return q;
  }
  if (!isSupplierAvailable(s, sup)) errors.push(`Поставщик «${sup.name}» доступен с этапа «${STAGE_NAMES[sup.minStage]}»`);
  const merged = new Map<string, number>();
  for (const l of req.lines) {
    if (!Number.isInteger(l.qty) || l.qty <= 0) continue;
    merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.qty);
  }
  if (merged.size === 0) errors.push('Добавьте хотя бы один товар с количеством больше нуля');
  for (const [productId, qty] of merged) {
    const p = PRODUCT_MAP[productId];
    if (!p) {
      errors.push(`Неизвестный товар ${productId}`);
      continue;
    }
    if (!isProductUnlocked(s, productId)) errors.push(`«${p.name}»: категория «${CATEGORIES[p.category].name}» откроется на этапе «${STAGE_NAMES[CATEGORIES[p.category].stage]}»`);
    if (!sup.categories.includes(p.category)) errors.push(`«${sup.name}» не поставляет категорию «${CATEGORIES[p.category].name}»`);
    const unitCost = supplierUnitCost(sup, productId);
    q.lines.push({ productId, qty, unitCost, amount: unitCost * qty });
    q.goodsTotal += unitCost * qty;
    q.units += qty;
    if (!st.assortment.includes(productId)) q.newProducts.push(productId);
  }
  q.fee = deliveryFee(st, sup);
  q.total = q.goodsTotal + q.fee;
  q.freeCapacity = capacityOf(st) - stockUnits(st);
  if (q.units > q.freeCapacity) errors.push(`Не хватает места на складе: нужно ${q.units} ед., свободно ${q.freeCapacity} ед.`);
  const limit = FORMATS[st.format].assortmentLimit;
  if (st.assortment.length + q.newProducts.length > limit)
    errors.push(`Витрина вмещает ${limit} разных товаров: сейчас ${st.assortment.length}, новых в заказе ${q.newProducts.length}`);
  if (q.goodsTotal > 0 && q.goodsTotal < sup.minOrder) errors.push(`Минимальный заказ у «${sup.name}» — ${fmtMoney(sup.minOrder)}, в заказе ${fmtMoney(q.goodsTotal)}`);
  q.shortfall = Math.max(0, q.total - st.cash);
  return q;
}

// Вариант частичной закупки на доступные деньги. Проводится только после явного подтверждения игроком.
export function affordablePlan(s: GameState, req: PurchaseRequest): LineRequest[] | null {
  const st = getStore(s, req.storeId);
  const sup = SUPPLIER_MAP[req.supplierId];
  if (!st || !sup) return null;
  const q = quotePurchase(s, req);
  const budget = st.cash - q.fee;
  if (budget <= 0 || q.goodsTotal <= 0) return null;
  const f = Math.min(1, budget / q.goodsTotal);
  const lines = q.lines.map((l) => ({ productId: l.productId, qty: Math.floor(l.qty * f) }));
  let total = lines.reduce((a, l) => a + l.qty * supplierUnitCost(sup, l.productId), 0);
  while (total > budget) {
    const biggest = lines.reduce((a, b) => (b.qty > a.qty ? b : a));
    if (biggest.qty <= 0) break;
    biggest.qty--;
    total -= supplierUnitCost(sup, biggest.productId);
  }
  const res = lines.filter((l) => l.qty > 0);
  if (!res.length) return null;
  const check = quotePurchase(s, { ...req, lines: res });
  if (check.errors.length || check.shortfall > 0) return null;
  return res;
}

export function executePurchase(s: GameState, req: PurchaseRequest, ctx?: TickContext): ActionResult<{ opId: string; total: Kopecks }> {
  if (!claimRequest(s, req.requestId)) return { ok: false, error: 'Эта поставка уже проведена (повторное нажатие проигнорировано)' };
  const q = quotePurchase(s, req);
  // Недостающая сумма сообщается всегда, даже если у заказа есть и другие проблемы (место, минимальный заказ)
  if (q.errors.length)
    return {
      ok: false,
      error: q.errors.join('; ') + (q.shortfall > 0 ? `; кроме того, не хватает денег: нужно ${fmtMoney(q.total)}, в кассе ${fmtMoney(q.cash)}, не хватает ${fmtMoney(q.shortfall)}` : ''),
      shortfall: q.shortfall > 0 ? q.shortfall : undefined,
    };
  if (q.shortfall > 0)
    return { ok: false, error: `Недостаточно денег: нужно ${fmtMoney(q.total)}, в кассе ${fmtMoney(q.cash)}, не хватает ${fmtMoney(q.shortfall)}`, shortfall: q.shortfall };
  const st = getStore(s, req.storeId)!;
  const sup = SUPPLIER_MAP[req.supplierId]!;
  const lines: OpLine[] = [];
  const changes: StockChange[] = [];
  for (const l of q.lines) {
    const p = PRODUCT_MAP[l.productId]!;
    const inv = (st.inventory[l.productId] ??= { qty: 0, value: 0 });
    const before = inv.qty;
    inv.qty += l.qty;
    inv.value += l.amount;
    changes.push({ productId: l.productId, before, after: inv.qty });
    lines.push({ productId: l.productId, name: p.name, category: p.category, qty: l.qty, price: l.unitCost, amount: l.amount });
    if (!st.assortment.includes(l.productId)) st.assortment.push(l.productId);
    markAvailable(s, l.productId);
  }
  const counterparty: Counterparty = { kind: 'supplier', id: sup.id, name: sup.name };
  const op = pushOp(s, st, {
    type: 'purchase',
    lines,
    total: q.goodsTotal,
    cashDelta: -q.goodsTotal,
    cogs: 0,
    stockChanges: changes,
    counterparty,
    source: req.source,
    ruleId: req.ruleId,
    note: req.note,
  });
  if (q.fee > 0) {
    const feeOp = pushOp(s, st, {
      type: 'expense',
      lines: [],
      total: q.fee,
      cashDelta: -q.fee,
      cogs: 0,
      stockChanges: [],
      counterparty,
      expenseCategory: 'logistics',
      source: req.source,
      ruleId: req.ruleId,
      linkedOpId: op.id,
      note: `Доставка поставки ${op.id}`,
    });
    op.linkedOpId = feeOp.id;
  }
  rememberRequest(s, req.requestId);
  if (req.source !== 'simulation' || ctx?.visual) {
    pushEvent(s, {
      storeId: st.id,
      kind: 'delivery',
      text: `${st.name}: поставка от «${sup.name}» — ${q.units} ед. на ${fmtMoney(q.goodsTotal)}${q.fee ? ` + доставка ${fmtMoney(q.fee)}` : ''}`,
      amount: -q.total,
    });
  }
  ctx?.visual?.push({ type: 'delivery', storeId: st.id, amount: -q.total, label: `${q.units} ед.`, productIds: q.lines.map((l) => l.productId), source: req.source });
  return { ok: true, data: { opId: op.id, total: q.total } };
}

// ───────────────────────── Продажи ─────────────────────────

export interface SaleRequest {
  storeId: string;
  lines: LineRequest[];
  customer?: Counterparty;
  source: OpSource;
  requestId?: string;
}

// Ручная продажа — это обслуживание зашедшего покупателя. Чтобы цикл «закупил → тут же продал» не давал бесконечных
// денег без хода времени, вручную за день можно продать не больше двух часов базового потока формата.
export function manualSaleLimit(st: Store): number {
  return FORMATS[st.format].baseTraffic * 2;
}

export function quoteSale(s: GameState, req: SaleRequest): { errors: string[]; total: Kopecks; units: number } {
  const errors: string[] = [];
  const st = getStore(s, req.storeId);
  if (!st) return { errors: ['Магазин не найден'], total: 0, units: 0 };
  const merged = new Map<string, number>();
  for (const l of req.lines) {
    if (!Number.isInteger(l.qty) || l.qty <= 0) continue;
    merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.qty);
  }
  if (!merged.size) errors.push('Добавьте хотя бы один товар с количеством больше нуля');
  let total = 0;
  let units = 0;
  for (const [pid, qty] of merged) {
    const p = PRODUCT_MAP[pid];
    if (!p) {
      errors.push(`Неизвестный товар ${pid}`);
      continue;
    }
    const have = stockQty(st, pid);
    if (have < qty) errors.push(have === 0 ? `«${p.name}» нет в наличии` : `«${p.name}»: в наличии только ${have} шт., запрошено ${qty}`);
    total += (s.prices[pid] ?? p.baseRetail) * qty;
    units += qty;
  }
  if (req.source === 'player' && st) {
    const limit = manualSaleLimit(st);
    const used = st.counters[s.day]?.manualUnits ?? 0;
    if (used + units > limit)
      errors.push(`Вручную можно продать не больше ${limit} шт. в день (сегодня уже ${used}): остальных покупателей обслуживает касса магазина`);
  }
  return { errors, total, units };
}

export function executeSale(s: GameState, req: SaleRequest, ctx?: TickContext): ActionResult<{ opId: string; total: Kopecks }> {
  if (!claimRequest(s, req.requestId)) return { ok: false, error: 'Эта продажа уже проведена (повторное нажатие проигнорировано)' };
  const q = quoteSale(s, req);
  if (q.errors.length) return { ok: false, error: q.errors.join('; ') };
  const st = getStore(s, req.storeId)!;
  const merged = new Map<string, number>();
  for (const l of req.lines) if (Number.isInteger(l.qty) && l.qty > 0) merged.set(l.productId, (merged.get(l.productId) ?? 0) + l.qty);
  const lines: OpLine[] = [];
  const changes: StockChange[] = [];
  let total = 0;
  let cogsTotal = 0;
  const daySales = (s.dailySales[s.day] ??= {});
  for (const [pid, qty] of merged) {
    const p = PRODUCT_MAP[pid]!;
    const inv = st.inventory[pid]!;
    const price = s.prices[pid] ?? p.baseRetail;
    // Себестоимость по средневзвешенной стоимости запаса; при продаже последней единицы списывается весь остаток стоимости.
    const cogs = qty === inv.qty ? inv.value : Math.round((inv.value * qty) / inv.qty);
    const before = inv.qty;
    inv.qty -= qty;
    inv.value -= cogs;
    changes.push({ productId: pid, before, after: inv.qty });
    lines.push({ productId: pid, name: p.name, category: p.category, qty, price, amount: price * qty, cogs });
    total += price * qty;
    cogsTotal += cogs;
    // Ручные продажи не влияют на адаптивный спрос: игрок не должен «накручивать» популярность товара
    if (req.source !== 'player') daySales[pid] = (daySales[pid] ?? 0) + qty;
  }
  if (req.source === 'player') {
    const c = counters(st, s.day);
    c.manualUnits = (c.manualUnits ?? 0) + [...merged.values()].reduce((a, x) => a + x, 0);
  }
  const op = pushOp(s, st, {
    type: 'sale',
    lines,
    total,
    cashDelta: total,
    cogs: cogsTotal,
    stockChanges: changes,
    counterparty: req.customer ?? { kind: 'customer', id: 'walk-in', name: 'Покупатель у кассы' },
    source: req.source,
  });
  s.totals.customersServed++;
  s.totals.revenue += total;
  rememberRequest(s, req.requestId);
  ctx?.visual?.push({ type: 'sale', storeId: st.id, amount: total, productIds: lines.map((l) => l.productId), source: req.source });
  runRulesFor(s, st.id, [...merged.keys()], ctx);
  if (buyerActive(st)) runBuyer(s, st, ctx, [...merged.keys()]);
  return { ok: true, data: { opId: op.id, total } };
}

// ───────────────────────── Расходы и движение денег ─────────────────────────

function postExpense(
  s: GameState,
  st: Store,
  category: ExpenseCategory,
  amount: Kopecks,
  note: string,
  counterparty: Counterparty,
  source: OpSource,
): Operation {
  return pushOp(s, st, { type: 'expense', lines: [], total: amount, cashDelta: -amount, cogs: 0, stockChanges: [], counterparty, expenseCategory: category, source, note });
}

// Обязательные платежи (аренда, коммуналка, зарплата). Если денег магазина не хватает, владелец автоматически
// докладывает недостающее из личных денег (отдельная операция «Вложение владельца»).
function payMandatory(s: GameState, st: Store, items: { category: ExpenseCategory; amount: Kopecks; note: string; cp: Counterparty }[], source: OpSource): void {
  const need = items.reduce((a, x) => a + x.amount, 0);
  if (need <= 0) return;
  if (st.cash < need && s.personalCash > 0) {
    const cover = Math.min(need - st.cash, s.personalCash);
    s.personalCash -= cover;
    pushOp(s, st, {
      type: 'investment',
      lines: [],
      total: cover,
      cashDelta: cover,
      cogs: 0,
      stockChanges: [],
      counterparty: { kind: 'owner', id: 'owner', name: 'Владелец' },
      source: 'system',
      note: 'Автоматическое покрытие обязательных платежей из личных денег',
    });
    pushEvent(s, { storeId: st.id, kind: 'warning', text: `${st.name}: не хватало денег на обязательные платежи — владелец доложил ${fmtMoney(cover)} из личных средств`, amount: cover });
  }
  for (const it of items) if (it.amount > 0) postExpense(s, st, it.category, it.amount, it.note, it.cp, source);
  if (st.cash < 0)
    pushEvent(s, { storeId: st.id, kind: 'warning', text: `${st.name}: кассовый разрыв ${fmtMoney(st.cash)}. Закупки и изъятия недоступны, пока баланс не станет положительным` });
}

function validAmount(amount: number): boolean {
  return Number.isInteger(amount) && amount > 0;
}

export function withdraw(s: GameState, storeId: string, amount: Kopecks, requestId?: string): ActionResult {
  if (!claimRequest(s, requestId)) return { ok: false, error: 'Операция уже проведена' };
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  if (!validAmount(amount)) return { ok: false, error: 'Введите сумму больше нуля' };
  if (amount > st.cash) return { ok: false, error: `В кассе только ${fmtMoney(st.cash)}, не хватает ${fmtMoney(amount - st.cash)}`, shortfall: amount - st.cash };
  pushOp(s, st, {
    type: 'withdrawal',
    lines: [],
    total: amount,
    cashDelta: -amount,
    cogs: 0,
    stockChanges: [],
    counterparty: { kind: 'owner', id: 'owner', name: 'Владелец' },
    source: 'player',
    note: 'Владелец забрал деньги себе (не является расходом бизнеса)',
  });
  s.personalCash += amount;
  rememberRequest(s, requestId);
  pushEvent(s, { storeId, kind: 'info', text: `Вы забрали ${fmtMoney(amount)} из кассы «${st.name}» в личные деньги`, amount });
  return { ok: true };
}

export function invest(s: GameState, storeId: string, amount: Kopecks, requestId?: string): ActionResult {
  if (!claimRequest(s, requestId)) return { ok: false, error: 'Операция уже проведена' };
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  if (!validAmount(amount)) return { ok: false, error: 'Введите сумму больше нуля' };
  if (amount > s.personalCash) return { ok: false, error: `Личных денег ${fmtMoney(s.personalCash)}, не хватает ${fmtMoney(amount - s.personalCash)}`, shortfall: amount - s.personalCash };
  s.personalCash -= amount;
  pushOp(s, st, {
    type: 'investment',
    lines: [],
    total: amount,
    cashDelta: amount,
    cogs: 0,
    stockChanges: [],
    counterparty: { kind: 'owner', id: 'owner', name: 'Владелец' },
    source: 'player',
    note: 'Владелец вложил личные деньги в бизнес (не является выручкой)',
  });
  rememberRequest(s, requestId);
  pushEvent(s, { storeId, kind: 'info', text: `Вы вложили ${fmtMoney(amount)} личных денег в «${st.name}»`, amount });
  return { ok: true };
}

export function transfer(s: GameState, fromId: string, toId: string, amount: Kopecks, requestId?: string, note?: string): ActionResult {
  if (!claimRequest(s, requestId)) return { ok: false, error: 'Операция уже проведена' };
  const a = getStore(s, fromId);
  const b = getStore(s, toId);
  if (!a || !b || a === b) return { ok: false, error: 'Выберите два разных магазина' };
  if (!validAmount(amount)) return { ok: false, error: 'Введите сумму больше нуля' };
  if (amount > a.cash) return { ok: false, error: `В кассе «${a.name}» только ${fmtMoney(a.cash)}, не хватает ${fmtMoney(amount - a.cash)}`, shortfall: amount - a.cash };
  const out = pushOp(s, a, {
    type: 'transfer_out',
    lines: [],
    total: amount,
    cashDelta: -amount,
    cogs: 0,
    stockChanges: [],
    counterparty: { kind: 'store', id: b.id, name: b.name },
    source: 'player',
    note: note ?? `Перевод в «${b.name}»`,
  });
  const inn = pushOp(s, b, {
    type: 'transfer_in',
    lines: [],
    total: amount,
    cashDelta: amount,
    cogs: 0,
    stockChanges: [],
    counterparty: { kind: 'store', id: a.id, name: a.name },
    source: 'player',
    linkedOpId: out.id,
    note: note ?? `Перевод из «${a.name}»`,
  });
  out.linkedOpId = inn.id;
  rememberRequest(s, requestId);
  return { ok: true };
}

// ───────────────────────── Управление магазином ─────────────────────────

export function setPrice(s: GameState, productId: string, price: Kopecks): ActionResult {
  const p = PRODUCT_MAP[productId];
  if (!p) return { ok: false, error: 'Товар не найден' };
  const min = Math.round(p.baseCost * 0.5);
  const max = p.baseRetail * 3;
  if (!Number.isInteger(price) || price < min || price > max) return { ok: false, error: `Цена должна быть от ${fmtMoney(min)} до ${fmtMoney(max)}` };
  s.prices[productId] = price;
  return { ok: true };
}

export function addToAssortment(s: GameState, storeId: string, productId: string): ActionResult {
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  if (!isProductUnlocked(s, productId)) return { ok: false, error: 'Категория ещё не открыта' };
  if (st.assortment.includes(productId)) return { ok: true };
  const limit = FORMATS[st.format].assortmentLimit;
  if (st.assortment.length >= limit) return { ok: false, error: `На витрине нет места: максимум ${limit} товаров` };
  st.assortment.push(productId);
  return { ok: true };
}

export function removeFromAssortment(s: GameState, storeId: string, productId: string): ActionResult {
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  if (stockQty(st, productId) > 0) return { ok: false, error: 'Сначала распродайте остаток товара' };
  st.assortment = st.assortment.filter((x) => x !== productId);
  return { ok: true };
}

export function hireStaff(s: GameState, storeId: string, role: StaffRole, requestId?: string): ActionResult {
  if (!claimRequest(s, requestId)) return { ok: false, error: 'Этот сотрудник уже нанят (повторное нажатие проигнорировано)' };
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  const limit = FORMATS[st.format].staffLimit;
  if (limit === 0) return { ok: false, error: 'В ларьке нет места для сотрудников: найм откроется после переезда в магазин у дома' };
  const def = STAFF[role];
  const roleLimit = Math.min(limit, def.maxPerStore ?? limit);
  if (st.staff[role] >= roleLimit)
    return { ok: false, error: roleLimit === 1 ? `${def.name} уже работает в этой точке: нужен только один` : `Максимум ${roleLimit} сотрудника этой роли в одном магазине` };
  // Разовая стоимость найма (обучение, форма, медкнижка) платится из кассы магазина и проводится как расход на персонал
  if (def.hireCost > 0 && st.cash < def.hireCost)
    return { ok: false, error: `Найм стоит ${fmtMoney(def.hireCost)}, в кассе ${fmtMoney(st.cash)}, не хватает ${fmtMoney(def.hireCost - st.cash)}`, shortfall: def.hireCost - st.cash };
  if (def.hireCost > 0)
    postExpense(s, st, 'salary', def.hireCost, `Найм: ${def.name.toLowerCase()} (обучение и форма, разово)`, { kind: 'staff', id: 'staff', name: 'Сотрудники' }, 'player');
  st.staff[role]++;
  rememberRequest(s, requestId);
  pushEvent(s, { storeId, kind: 'info', text: `${st.name}: нанят ${def.name.toLowerCase()} (зарплата ${fmtMoney(def.salary)} в день)`, amount: def.hireCost ? -def.hireCost : undefined });
  if (role === 'buyer') {
    // Нанятый закупщик сразу приступает к работе с настройками точки (по умолчанию — партия 30 шт. при остатке ≤ 10)
    st.buyer.enabled = true;
    runBuyer(s, st, undefined);
  }
  return { ok: true };
}

export function fireStaff(s: GameState, storeId: string, role: StaffRole): ActionResult {
  const st = getStore(s, storeId);
  if (!st || st.staff[role] <= 0) return { ok: false, error: 'Некого увольнять' };
  // Расчёт при увольнении: зарплата за текущий день выплачивается сразу (иначе можно уволить в 21:59 и не платить)
  payMandatory(s, st, [{ category: 'salary', amount: STAFF[role].salary, note: `Расчёт при увольнении: ${STAFF[role].name.toLowerCase()}, зарплата за день ${s.day}`, cp: { kind: 'staff', id: 'staff', name: 'Сотрудники' } }], 'player');
  st.staff[role]--;
  pushEvent(s, { storeId, kind: 'info', text: `${st.name}: сотрудник «${STAFF[role].name}» уволен` });
  if (role === 'buyer' && st.staff.buyer === 0 && st.buyer.enabled)
    pushEvent(s, { storeId, kind: 'buyer_fail', code: 'nostaff', text: `${st.name}: закупщик остановлен — сотрудник не нанят. Настройки сохранены до следующего найма` });
  return { ok: true };
}

export function startMarketing(s: GameState, storeId: string, requestId?: string): ActionResult {
  if (!claimRequest(s, requestId)) return { ok: false, error: 'Операция уже проведена' };
  const st = getStore(s, storeId);
  if (!st) return { ok: false, error: 'Магазин не найден' };
  const cost = FORMATS[st.format].marketingCost;
  if (st.cash < cost) return { ok: false, error: `Реклама стоит ${fmtMoney(cost)}, не хватает ${fmtMoney(cost - st.cash)}`, shortfall: cost - st.cash };
  postExpense(s, st, 'marketing', cost, `Рекламная кампания на ${MARKETING_DAYS} дня: +${Math.round(MARKETING_BOOST * 100)}% к потоку покупателей`, { kind: 'contractor', id: 'ads', name: 'Агентство «Реклама-Сибирь»' }, 'player');
  st.marketingUntilDay = Math.max(st.marketingUntilDay, s.day - 1) + MARKETING_DAYS;
  rememberRequest(s, requestId);
  pushEvent(s, { storeId, kind: 'info', text: `${st.name}: запущена реклама до конца дня ${st.marketingUntilDay}`, amount: -cost });
  return { ok: true };
}

// ───────────────────────── Развитие бизнеса ─────────────────────────

/** Хэш строки (FNV-1a) — основа стабильного визуального профиля точки. */
export function hashStr(x: string): number {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) {
    h ^= x.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Номер варианта оформления точки: детерминированно по id и локации, без повторов внутри сети
 * (если вариант занят другой точкой, берётся следующий свободный).
 */
export function pickLook(stores: Pick<Store, 'id' | 'look'>[], id: string, locationId: string): number {
  const used = new Set(stores.filter((x) => x.id !== id && typeof x.look === 'number').map((x) => x.look));
  const start = hashStr(`${locationId}:${id}`) % LOOK_VARIANTS;
  for (let i = 0; i < LOOK_VARIANTS; i++) {
    const v = (start + i) % LOOK_VARIANTS;
    if (!used.has(v)) return v;
  }
  return start;
}

function newStore(s: GameState, locationId: string, name: string, format: Store['format'], initialCash: Kopecks): Store {
  const loc = LOCATION_MAP[locationId]!;
  const id = `S${++s.seq.store}`;
  return {
    id,
    name,
    district: `${loc.district}, ${loc.name}`,
    locationId,
    format,
    openedDay: s.day,
    initialCash,
    cash: initialCash,
    inventory: {},
    assortment: [],
    staff: { cashier: 0, consultant: 0, stockkeeper: 0, buyer: 0 },
    satisfaction: 70,
    marketingUntilDay: 0,
    trafficFactor: loc.traffic,
    rentFactor: loc.rent,
    hourServed: 0,
    hourIndex: -1,
    counters: {},
    look: pickLook(s.stores, id, locationId),
    buyer: defaultBuyerConfig(),
    buyerState: {},
  };
}

export function upgradeToShop(s: GameState, requestId?: string): ActionResult {
  if (!claimRequest(s, requestId)) return { ok: false, error: 'Операция уже проведена' };
  if (s.stage !== 1) return { ok: false, error: 'Магазин уже открыт' };
  const goal = stageGoal(s)!;
  const missing = goal.requirements.filter((r) => !r.done);
  if (missing.length) return { ok: false, error: `Не выполнены условия: ${missing.map((r) => r.label.toLowerCase()).join(', ')}` };
  const st = s.stores[0]!;
  pushOp(s, st, {
    type: 'capex',
    lines: [],
    total: UPGRADE_SHOP_COST,
    cashDelta: -UPGRADE_SHOP_COST,
    cogs: 0,
    stockChanges: [],
    counterparty: { kind: 'contractor', id: 'build', name: 'Бригада «СтройРемонт»' },
    source: 'player',
    note: 'Переезд из ларька в магазин: ремонт, холодильники, стеллажи, касса',
  });
  st.format = 'shop';
  st.name = st.name.replace('Ларёк', 'Магазин');
  s.stage = 2;
  s.stageHistory.push({ stage: 2, day: s.day });
  rememberRequest(s, requestId);
  pushEvent(s, { storeId: st.id, kind: 'stage', text: `Новый этап: «${STAGE_NAMES[2]}». Открыты новые категории, склад и найм сотрудников` });
  return { ok: true };
}

export interface OpenStoreRequest {
  locationId: string;
  name: string;
  sourceStoreId: string;
  startCapital: Kopecks;
  requestId?: string;
}

export function openStore(s: GameState, req: OpenStoreRequest): ActionResult<{ storeId: string }> {
  if (!claimRequest(s, req.requestId)) return { ok: false, error: 'Операция уже проведена' };
  if (s.stage === 1) return { ok: false, error: 'Сначала откройте магазин (этап 2)' };
  if (s.stores.length >= MAX_STORES) return { ok: false, error: `Максимум ${MAX_STORES} магазинов` };
  if (s.stage === 2) {
    const goal = stageGoal(s)!;
    const missing = goal.requirements.filter((r) => !r.done && r.id !== 'cash');
    if (missing.length) return { ok: false, error: `Не выполнены условия: ${missing.map((r) => r.label.toLowerCase()).join(', ')}` };
  }
  if (!LOCATION_MAP[req.locationId]) return { ok: false, error: 'Выберите локацию' };
  if (s.stores.some((x) => x.locationId === req.locationId)) return { ok: false, error: 'В этой локации уже есть ваш магазин' };
  const src = getStore(s, req.sourceStoreId);
  if (!src) return { ok: false, error: 'Выберите магазин-источник денег' };
  const name = req.name.trim();
  if (!name) return { ok: false, error: 'Введите название магазина' };
  if (!Number.isInteger(req.startCapital) || req.startCapital < 0) return { ok: false, error: 'Стартовый капитал не может быть отрицательным' };
  const cost = openStoreCost(s);
  const need = cost + req.startCapital;
  if (src.cash < need)
    return { ok: false, error: `Нужно ${fmtMoney(need)} (открытие ${fmtMoney(cost)} + стартовый капитал ${fmtMoney(req.startCapital)}), в кассе «${src.name}» ${fmtMoney(src.cash)} — не хватает ${fmtMoney(need - src.cash)}`, shortfall: need - src.cash };
  const st = newStore(s, req.locationId, name, 'chain', 0);
  // Новая точка получает ассортимент (список товаров витрины) магазина-источника; полки пустые до первой поставки
  st.assortment = src.assortment.filter((pid) => isProductUnlocked(s, pid)).slice(0, FORMATS.chain.assortmentLimit);
  s.stores.push(st);
  pushOp(s, src, {
    type: 'capex',
    lines: [],
    total: cost,
    cashDelta: -cost,
    cogs: 0,
    stockChanges: [],
    counterparty: { kind: 'contractor', id: 'build', name: 'Бригада «СтройРемонт»' },
    source: 'player',
    note: `Открытие новой точки «${name}» (${LOCATION_MAP[req.locationId]!.name})`,
  });
  if (req.startCapital > 0) transfer(s, src.id, st.id, req.startCapital, undefined, `Стартовый капитал для «${name}»`);
  if (s.stage === 2) {
    s.stage = 3;
    s.stageHistory.push({ stage: 3, day: s.day });
    pushEvent(s, { kind: 'stage', text: `Новый этап: «${STAGE_NAMES[3]}». Теперь вы управляете несколькими магазинами` });
  }
  rememberRequest(s, req.requestId);
  pushEvent(s, { storeId: st.id, kind: 'store', text: `Открыт новый магазин «${name}» — ${LOCATION_MAP[req.locationId]!.name}` });
  return { ok: true, data: { storeId: st.id } };
}

// ───────────────────────── Автоматизация ─────────────────────────

export interface RuleInput {
  storeId: string;
  productId: string;
  supplierId: string;
  minStock: number;
  orderQty: number;
  enabled?: boolean;
}

function validateRule(s: GameState, r: RuleInput, ignoreId?: string): string | null {
  const st = getStore(s, r.storeId);
  if (!st) return 'Выберите магазин';
  const p = PRODUCT_MAP[r.productId];
  if (!p) return 'Выберите товар';
  if (!isProductUnlocked(s, r.productId)) return 'Категория товара ещё не открыта';
  const sup = SUPPLIER_MAP[r.supplierId];
  if (!sup || !isSupplierAvailable(s, sup)) return 'Выберите доступного поставщика';
  if (!sup.categories.includes(p.category)) return `«${sup.name}» не поставляет «${CATEGORIES[p.category].name}»`;
  if (!Number.isInteger(r.minStock) || r.minStock < 1) return 'Минимальный остаток — целое число от 1';
  if (!Number.isInteger(r.orderQty) || r.orderQty < 1) return 'Количество для заказа — целое число от 1';
  if (r.orderQty > capacityOf(st)) return `Заказ больше вместимости склада (${capacityOf(st)} ед.)`;
  if (supplierUnitCost(sup, r.productId) * r.orderQty < sup.minOrder)
    return `Сумма заказа ${fmtMoney(supplierUnitCost(sup, r.productId) * r.orderQty)} меньше минимальной у «${sup.name}» (${fmtMoney(sup.minOrder)}) — увеличьте количество или выберите другого поставщика`;
  if (s.rules.some((x) => x.id !== ignoreId && x.storeId === r.storeId && x.productId === r.productId)) return 'Для этого товара в этом магазине уже есть правило';
  return null;
}

export function createRule(s: GameState, r: RuleInput): ActionResult<{ ruleId: string }> {
  if (s.rules.length >= ruleLimit(s.stage)) return { ok: false, error: `На этапе «${STAGE_NAMES[s.stage]}» доступно не больше ${ruleLimit(s.stage)} правил` };
  const err = validateRule(s, r);
  if (err) return { ok: false, error: err };
  const rule: AutomationRule = {
    id: `R${++s.seq.rule}`,
    storeId: r.storeId,
    productId: r.productId,
    supplierId: r.supplierId,
    minStock: r.minStock,
    orderQty: r.orderQty,
    enabled: r.enabled ?? true,
    createdDay: s.day,
    triggers: 0,
    failures: 0,
    lastAttemptAbs: -1e9,
  };
  s.rules.push(rule);
  if (rule.enabled) runRule(s, rule, undefined);
  return { ok: true, data: { ruleId: rule.id } };
}

export function updateRule(s: GameState, id: string, r: RuleInput): ActionResult {
  const rule = s.rules.find((x) => x.id === id);
  if (!rule) return { ok: false, error: 'Правило не найдено' };
  const err = validateRule(s, r, id);
  if (err) return { ok: false, error: err };
  Object.assign(rule, { storeId: r.storeId, productId: r.productId, supplierId: r.supplierId, minStock: r.minStock, orderQty: r.orderQty, lastAttemptAbs: -1e9 });
  if (r.enabled !== undefined) rule.enabled = r.enabled;
  if (rule.enabled) runRule(s, rule, undefined);
  return { ok: true };
}

export function toggleRule(s: GameState, id: string, enabled: boolean): ActionResult {
  const rule = s.rules.find((x) => x.id === id);
  if (!rule) return { ok: false, error: 'Правило не найдено' };
  rule.enabled = enabled;
  // Интервал «не чаще раза в игровой час» сохраняется: выключение и включение не даёт лишних попыток
  if (enabled) runRule(s, rule, undefined);
  return { ok: true };
}

export function deleteRule(s: GameState, id: string): ActionResult {
  s.rules = s.rules.filter((x) => x.id !== id);
  return { ok: true };
}

export function copyRuleToAllStores(s: GameState, id: string): ActionResult<{ created: number }> {
  const rule = s.rules.find((x) => x.id === id);
  if (!rule) return { ok: false, error: 'Правило не найдено' };
  if (s.stage < 3) return { ok: false, error: 'Копирование правил доступно на этапе «Торговая сеть»' };
  let created = 0;
  for (const st of s.stores) {
    if (st.id === rule.storeId) continue;
    const res = createRule(s, { storeId: st.id, productId: rule.productId, supplierId: rule.supplierId, minStock: rule.minStock, orderQty: rule.orderQty });
    if (res.ok) created++;
  }
  return { ok: true, data: { created } };
}

function ruleLabel(rule: AutomationRule): string {
  const p = PRODUCT_MAP[rule.productId];
  return `Если «${p?.name ?? rule.productId}» < ${rule.minStock} шт. → заказать ${rule.orderQty} шт.`;
}

export function describeRule(rule: AutomationRule): string {
  return ruleLabel(rule);
}

// Проверяет одно правило: если остаток ниже минимального — формирует заказ.
// При неудаче (нет денег, места и т.п.) повторная попытка — не раньше чем через игровой час.
export function runRule(s: GameState, rule: AutomationRule, ctx: TickContext | undefined): AutomationLogEntry | null {
  if (!rule.enabled) return null;
  const st = getStore(s, rule.storeId);
  if (!st) return null;
  const stockBefore = stockQty(st, rule.productId);
  if (stockBefore >= rule.minStock) return null;
  const now = absMinute(s);
  if (now - rule.lastAttemptAbs < 60) return null;
  rule.lastAttemptAbs = now;
  const cashBefore = st.cash;
  const source: OpSource = ctx?.source === 'simulation' ? 'simulation' : 'automation';
  const req: PurchaseRequest = {
    storeId: st.id,
    supplierId: rule.supplierId,
    lines: [{ productId: rule.productId, qty: rule.orderQty }],
    source: 'automation',
    ruleId: rule.id,
    note: `Автозаказ по правилу ${rule.id}`,
  };
  const quote = quotePurchase(s, req);
  const res = executePurchase(s, req, ctx);
  const p = PRODUCT_MAP[rule.productId]!;
  const sup = SUPPLIER_MAP[rule.supplierId]!;
  const entry: AutomationLogEntry = {
    id: `AL-${String(++s.seq.auto).padStart(6, '0')}`,
    seq: s.seq.auto,
    ruleId: rule.id,
    day: s.day,
    minute: s.minute,
    storeId: st.id,
    productId: rule.productId,
    action: `Заказ ${rule.orderQty} шт. «${p.name}» у «${sup.name}» на ${fmtMoney(quote.total)}`,
    success: res.ok,
    reason: res.ok ? `Остаток ${stockBefore} шт. ниже минимума ${rule.minStock} шт.` : res.error,
    qtyOrdered: res.ok ? rule.orderQty : 0,
    stockBefore,
    stockAfter: stockQty(st, rule.productId),
    cashBefore,
    cashAfter: st.cash,
    cashDelta: st.cash - cashBefore,
    shortfall: res.ok ? undefined : quote.shortfall || res.shortfall,
    opId: res.ok ? res.data!.opId : undefined,
    source,
  };
  s.automationLog.push(entry);
  if (res.ok) {
    rule.triggers++;
    if (ctx?.source !== 'simulation') pushEvent(s, { storeId: st.id, kind: 'automation', text: `${st.name}: правило ${rule.id} заказало ${rule.orderQty} шт. «${p.name}»`, amount: entry.cashDelta });
    ctx?.visual?.push({ type: 'automation', storeId: st.id, amount: entry.cashDelta, productIds: [p.id] });
  } else {
    rule.failures++;
    pushEvent(s, {
      storeId: st.id,
      kind: 'automation_fail',
      text: `${st.name}: правило ${rule.id} не сработало — ${res.error}${entry.shortfall ? ` (не хватает ${fmtMoney(entry.shortfall)})` : ''}`,
    });
  }
  return entry;
}

function runRulesFor(s: GameState, storeId: string, productIds: string[], ctx: TickContext | undefined): void {
  if (!s.rules.length) return;
  for (const rule of s.rules) {
    if (rule.storeId === storeId && rule.enabled && productIds.includes(rule.productId)) runRule(s, rule, ctx);
  }
}

export function runAllRules(s: GameState, ctx: TickContext | undefined): void {
  for (const rule of s.rules) if (rule.enabled) runRule(s, rule, ctx);
}

// ───────────────────────── «Умный снабженец» для массовой симуляции ─────────────────────────

function bestSupplierFor(s: GameState, productId: string): Supplier[] {
  const p = PRODUCT_MAP[productId]!;
  return availableSuppliers(s)
    .filter((x) => x.categories.includes(p.category))
    .sort((a, b) => a.priceFactor - b.priceFactor);
}

export function smartRestock(s: GameState, st: Store, ctx: TickContext): void {
  if (!st.assortment.length) return;
  const target = Math.floor((capacityOf(st) * 0.85) / st.assortment.length);
  const covered = new Set(s.rules.filter((r) => r.enabled && r.storeId === st.id).map((r) => r.productId));
  const needs = st.assortment
    .filter((pid) => !covered.has(pid) && !buyerCovers(s, st, pid) && isProductUnlocked(s, pid) && stockQty(st, pid) < target * 0.4)
    .map((pid) => ({ productId: pid, qty: target - stockQty(st, pid) }))
    .filter((x) => x.qty > 0);
  if (!needs.length) return;
  const fixed = dailyFixedCosts(st);
  const reserve = fixed.rent + fixed.utilities + fixed.salary;
  // Группируем по самому дешёвому поставщику, у которого заказ проходит по минимальной сумме.
  const groups = new Map<string, LineRequest[]>();
  for (const n of needs) {
    const sups = bestSupplierFor(s, n.productId);
    if (!sups.length) continue;
    const key = sups[0]!.id;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(n);
  }
  // Если группа меньше минимального заказа — переносим к следующему по цене поставщику.
  for (let pass = 0; pass < 3; pass++) {
    for (const [sid, lines] of [...groups.entries()]) {
      const sup = SUPPLIER_MAP[sid]!;
      const total = lines.reduce((a, l) => a + supplierUnitCost(sup, l.productId) * l.qty, 0);
      if (total >= sup.minOrder) continue;
      groups.delete(sid);
      for (const l of lines) {
        const alt = bestSupplierFor(s, l.productId).find((x) => x.minOrder < sup.minOrder);
        if (alt) (groups.get(alt.id) ?? groups.set(alt.id, []).get(alt.id)!).push(l);
      }
    }
  }
  // Попытка закупки у поставщика в пределах бюджета (деньги магазина минус резерв на день постоянных расходов).
  // Если урезанный по бюджету заказ не проходит (например, меньше минимальной суммы), пробуем поставщиков
  // с меньшим минимальным заказом — иначе новая точка с небольшим капиталом никогда не получила бы товар.
  const tryBuy = (sid: string, lines: LineRequest[]): boolean => {
    const sup = SUPPLIER_MAP[sid]!;
    const budget = st.cash - reserve - deliveryFee(st, sup);
    if (budget <= 0) return false;
    const total = lines.reduce((a, l) => a + supplierUnitCost(sup, l.productId) * l.qty, 0);
    let plan = lines;
    if (total > budget) {
      const f = budget / total;
      plan = lines.map((l) => ({ productId: l.productId, qty: Math.floor(l.qty * f) })).filter((l) => l.qty > 0);
    }
    if (!plan.length) return false;
    const req: PurchaseRequest = { storeId: st.id, supplierId: sid, lines: plan, source: 'simulation', note: 'Умный снабженец (массовая симуляция)' };
    const q = quotePurchase(s, req);
    if (q.errors.length || q.shortfall > 0) return false;
    return executePurchase(s, req, ctx).ok;
  };
  for (const [sid, lines] of groups) {
    if (tryBuy(sid, lines)) continue;
    const minOrder = SUPPLIER_MAP[sid]!.minOrder;
    // Запасной вариант: самый дешёвый поставщик с меньшим минимумом для каждой строки.
    const alt = new Map<string, LineRequest[]>();
    for (const l of lines) {
      const a = bestSupplierFor(s, l.productId).find((x) => x.minOrder < minOrder);
      if (a) (alt.get(a.id) ?? alt.set(a.id, []).get(a.id)!).push(l);
    }
    for (const [aid, al] of alt) if (!tryBuy(aid, al)) {
      // Последняя попытка — поставщик без минимального заказа (если он возит эти товары).
      const free = availableSuppliers(s).filter((x) => x.minOrder === 0 && x.id !== aid);
      for (const f of free) {
        const ok = al.filter((l) => f.categories.includes(PRODUCT_MAP[l.productId]!.category));
        if (ok.length && tryBuy(f.id, ok)) break;
      }
    }
  }
}

// ───────────────────────── Покупатели ─────────────────────────

function makeCustomer(s: GameState): Counterparty {
  const id = ++s.seq.customer;
  const first = FIRST_NAMES[randInt(s, 0, FIRST_NAMES.length - 1)]!;
  const last = LAST_INITIALS[randInt(s, 0, LAST_INITIALS.length - 1)]!;
  const type = CUSTOMER_TYPES[randInt(s, 0, CUSTOMER_TYPES.length - 1)]!;
  return { kind: 'customer', id: `C-${String(id).padStart(6, '0')}`, name: `${first} ${last}. (${type.toLowerCase()})` };
}

export function trafficPerHour(s: GameState, st: Store, hour: number): number {
  const f = FORMATS[st.format];
  const satMult = 0.75 + (0.5 * st.satisfaction) / 100;
  const mk = st.marketingUntilDay >= s.day ? 1 + MARKETING_BOOST : 1;
  const wk = isWeekend(s.day) ? 1.15 : 1;
  return f.baseTraffic * st.trafficFactor * (HOUR_CURVE[hour] ?? 0) * satMult * mk * wk;
}

function customerVisit(s: GameState, st: Store, ctx: TickContext): void {
  const c = counters(st, s.day);
  c.customers++;
  if (st.hourServed >= serviceCapacity(st)) {
    c.lostQueue++;
    st.satisfaction = clamp(st.satisfaction - 0.3, 0, 100);
    ctx.visual?.push({ type: 'queue', storeId: st.id });
    if (c.lostQueue % 10 === 1 && ctx.source === 'realtime')
      pushEvent(s, { storeId: st.id, kind: 'queue', text: `${st.name}: покупатель ушёл из-за очереди — касса не справляется (лимит ${serviceCapacity(st)} чел./час)` });
    return;
  }
  st.hourServed++;
  ctx.visual?.push({ type: 'customer', storeId: st.id });
  if (!st.assortment.length) {
    c.lostStockout++;
    return;
  }
  const weights = st.assortment.map((pid) => PRODUCT_MAP[pid]!.popularity * demandMult(s, pid) * priceAttractiveness(s, pid));
  const basketBoost = 1 + 0.12 * st.staff.consultant;
  const picks = Math.min(5, 1 + poisson(s, 0.6 * basketBoost));
  const desired = new Map<string, number>();
  for (let i = 0; i < picks; i++) {
    const pid = weightedPick(s, st.assortment, weights);
    if (!pid) continue;
    // Слишком дорогой товар покупатель может не взять
    if (rand(s) > Math.min(1, priceAttractiveness(s, pid))) continue;
    const r = rand(s);
    const qty = r < 0.75 ? 1 : r < 0.95 ? 2 : 3;
    desired.set(pid, (desired.get(pid) ?? 0) + qty);
  }
  const lines: LineRequest[] = [];
  const missing: { productId: string; wanted: number; got: number }[] = [];
  for (const [pid, qty] of desired) {
    const have = stockQty(st, pid);
    if (have >= qty) lines.push({ productId: pid, qty });
    else {
      if (have > 0) lines.push({ productId: pid, qty: have });
      missing.push({ productId: pid, wanted: qty, got: have });
    }
  }
  const customer = makeCustomer(s);
  if (lines.length) {
    const res = executeSale(s, { storeId: st.id, lines, customer, source: ctx.source === 'simulation' ? 'simulation' : 'customer' }, ctx);
    if (res.ok) {
      c.buyers++;
      st.satisfaction = clamp(st.satisfaction + (missing.length ? 0.01 : 0.03), 0, 100);
      if (ctx.source === 'realtime' && !missing.length && rand(s) < 0.35)
        pushEvent(s, { storeId: st.id, kind: 'sale', text: `${customer.name.split(' (')[0]} купил(а): ${lines.map((l) => `${shortName(l.productId)} ×${l.qty}`).join(', ')}`, amount: res.data!.total });
    }
  }
  if (missing.length) {
    c.lostStockout++;
    const lostDay = ((s.dailyLost ??= {})[s.day] ??= {});
    for (const m of missing) {
      c.lostUnits += m.wanted - m.got;
      lostDay[m.productId] = (lostDay[m.productId] ?? 0) + m.wanted - m.got;
    }
    st.satisfaction = clamp(st.satisfaction - 0.7, 0, 100);
    const m = missing[0]!;
    const p = PRODUCT_MAP[m.productId]!;
    ctx.visual?.push({ type: 'stockout', storeId: st.id, label: p.name, productIds: [p.id] });
    if (ctx.source === 'realtime')
      pushEvent(s, {
        storeId: st.id,
        kind: 'stockout',
        text: m.got === 0 ? `${customer.name.split(' (')[0]}: «${p.name}» нет в наличии` : `${customer.name.split(' (')[0]}: хотел(а) ${m.wanted} шт. «${p.name}», в наличии только ${m.got} — купил(а) сколько было`,
      });
  }
}

// ───────────────────────── Время ─────────────────────────

function startDay(s: GameState, ctx: TickContext): void {
  const avail: string[] = [];
  for (const st of s.stores) for (const [pid, it] of Object.entries(st.inventory)) if (it.qty > 0 && !avail.includes(pid)) avail.push(pid);
  s.dailyAvail[s.day] = avail;
  for (const st of s.stores) counters(st, s.day);
  runAllRules(s, ctx);
  runAllBuyers(s, ctx);
  if (ctx.autoSupply) for (const st of s.stores) smartRestock(s, st, ctx);
}

function closeDay(s: GameState, ctx: TickContext): void {
  const source: OpSource = ctx.source === 'simulation' ? 'simulation' : 'system';
  for (const st of s.stores) {
    const fixed = dailyFixedCosts(st);
    const loc = LOCATION_MAP[st.locationId];
    const items: { category: ExpenseCategory; amount: Kopecks; note: string; cp: Counterparty }[] = [
      { category: 'rent', amount: fixed.rent, note: `Аренда за день ${s.day} (${FORMATS[st.format].name}, ${loc?.name ?? ''})`, cp: { kind: 'landlord', id: 'landlord', name: 'Арендодатель' } },
      { category: 'utilities', amount: fixed.utilities, note: `Коммунальные услуги за день ${s.day}`, cp: { kind: 'contractor', id: 'utility', name: 'Горэнергосбыт' } },
    ];
    if (fixed.salary > 0) {
      const parts = (Object.keys(STAFF) as StaffRole[]).filter((r) => st.staff[r] > 0).map((r) => `${STAFF[r].name} ×${st.staff[r]}`);
      items.push({ category: 'salary', amount: fixed.salary, note: `Зарплата за день ${s.day}: ${parts.join(', ')}`, cp: { kind: 'staff', id: 'staff', name: 'Сотрудники' } });
    }
    payMandatory(s, st, items, source);
  }
  const adapted = adaptDemand(s, s.day);
  if (adapted && ctx.source === 'realtime')
    pushEvent(s, { kind: 'demand', text: `Адаптация спроса: изменены множители ${adapted.changes.length} товаров по итогам продаж за дни ${adapted.windowFrom}–${adapted.windowTo}` });
  let revenue = 0;
  for (let i = firstIndexOfDay(s.operations, s.day); i < s.operations.length; i++) {
    const op = s.operations[i]!;
    if (op.type === 'sale') revenue += op.total;
  }
  pushEvent(s, { kind: 'day', text: `День ${s.day} закрыт. Выручка сети за день: ${fmtMoney(revenue)}`, amount: revenue });
}

function simulateMinute(s: GameState, ctx: TickContext): void {
  const hour = Math.floor(s.minute / 60);
  const hourAbs = s.day * 24 + hour;
  for (const st of s.stores) {
    if (st.hourIndex !== hourAbs) {
      st.hourIndex = hourAbs;
      st.hourServed = 0;
    }
    const lambda = trafficPerHour(s, st, hour) / 60;
    const n = poisson(s, lambda);
    for (let i = 0; i < n; i++) customerVisit(s, st, ctx);
  }
  if (s.minute % 60 === 0) {
    runAllRules(s, ctx);
    runAllBuyers(s, ctx);
  }
  if (ctx.autoSupply && s.minute % 120 === 0) for (const st of s.stores) smartRestock(s, st, ctx);
}

// Продвигает игровое время на заданное число минут работы магазинов. Ночь пропускается.
export function advance(s: GameState, minutes: number, ctx: TickContext): { daysClosed: number } {
  let daysClosed = 0;
  for (let i = 0; i < minutes; i++) {
    simulateMinute(s, ctx);
    s.minute++;
    if (s.minute >= CLOSE_MINUTE) {
      closeDay(s, ctx);
      daysClosed++;
      s.day++;
      s.minute = OPEN_MINUTE;
      startDay(s, ctx);
    }
  }
  return { daysClosed };
}

// Досрочно закрыть день (кнопка «Закрыть смену») — проматывает время до 22:00.
export function minutesToClose(s: GameState): number {
  return Math.max(1, CLOSE_MINUTE - s.minute);
}

// ───────────────────────── Начальное состояние ─────────────────────────

export function createInitialState(seed = Math.floor(Math.random() * 2 ** 31)): GameState {
  const s: GameState = {
    version: SAVE_VERSION,
    createdAt: Date.now(),
    stage: 1,
    day: 1,
    minute: OPEN_MINUTE - 30,
    rng: seed >>> 0,
    personalCash: rub(5000),
    personalInitial: rub(5000),
    prices: Object.fromEntries(PRODUCTS.map((p) => [p.id, p.baseRetail])),
    stores: [],
    rules: [],
    demand: {},
    operations: [],
    automationLog: [],
    buyerLog: [],
    demandLog: [],
    events: [],
    seq: { op: 0, auto: 0, demand: 0, event: 0, store: 0, rule: 0, customer: 0, buyer: 0 },
    processedRequests: [],
    totals: { customersServed: 0, revenue: 0 },
    stageHistory: [{ stage: 1, day: 1 }],
    dailySales: {},
    dailyAvail: {},
    dailyLost: {},
    tutorialDismissed: false,
  };
  const st = newStore(s, 'start', 'Ларёк «Копеечка»', 'kiosk', rub(25000));
  s.stores.push(st);
  // Стартовая поставка — обычная операция журнала, оплаченная из стартового капитала.
  executePurchase(s, {
    storeId: st.id,
    supplierId: 'sibopt',
    source: 'system',
    note: 'Стартовая поставка при открытии ларька',
    lines: [
      { productId: 'water', qty: 40 },
      { productId: 'cola', qty: 30 },
      { productId: 'icetea', qty: 20 },
      { productId: 'chips', qty: 25 },
      { productId: 'choco', qty: 20 },
      { productId: 'gum', qty: 30 },
      { productId: 'croutons', qty: 25 },
      { productId: 'pie', qty: 30 },
      { productId: 'bun', qty: 25 },
    ],
  });
  s.minute = OPEN_MINUTE;
  s.events = [];
  pushEvent(s, { storeId: st.id, kind: 'info', text: 'Добро пожаловать! Ваш ларёк открыт. Стартовая поставка уже на полках.' });
  startDay(s, { source: 'realtime' });
  return s;
}

// ───────────────────────── Миграция сохранений ─────────────────────────

/**
 * Приводит загруженное сохранение к текущей версии. Идемпотентна: повторный запуск ничего не меняет.
 * Формат точек (Store.format) не трогается: магазин остаётся магазином, сеть — сетью, независимо от этапа.
 * Возвращает true, если что-то было дополнено.
 */
export function migrateState(s: GameState): boolean {
  let changed = false;
  if (!Array.isArray(s.buyerLog)) {
    s.buyerLog = [];
    changed = true;
  }
  if (typeof s.seq.buyer !== 'number') {
    s.seq.buyer = s.buyerLog.length ? s.buyerLog[s.buyerLog.length - 1]!.seq : 0;
    changed = true;
  }
  for (const st of s.stores) {
    for (const r of Object.keys(STAFF) as StaffRole[]) {
      if (typeof st.staff[r] !== 'number') {
        st.staff[r] = 0;
        changed = true;
      }
    }
    if (!st.buyer || typeof st.buyer !== 'object') {
      st.buyer = defaultBuyerConfig();
      changed = true;
    } else {
      const d = defaultBuyerConfig();
      for (const k of Object.keys(d) as (keyof typeof d)[]) {
        if (st.buyer[k] === undefined) {
          (st.buyer as unknown as Record<string, unknown>)[k] = d[k];
          changed = true;
        }
      }
    }
    if (!st.buyerState || typeof st.buyerState !== 'object') {
      st.buyerState = {};
      changed = true;
    }
    if (typeof st.look !== 'number') {
      st.look = pickLook(s.stores, st.id, st.locationId);
      changed = true;
    }
  }
  if (s.version !== SAVE_VERSION) {
    s.version = SAVE_VERSION;
    changed = true;
  }
  return changed;
}

export function unlockedCategories(s: GameState) {
  return categoriesForStage(s.stage);
}

export { EXPENSE_NAMES };
