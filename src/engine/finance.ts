import type { ExpenseCategory, GameState, Kopecks, Operation } from './types';

export type PeriodKind = 'day' | 'week' | 'month' | 'all';
export interface PeriodRange {
  from: number;
  to: number;
  label: string;
}

export const PERIOD_NAMES: Record<PeriodKind, string> = { day: 'День', week: 'Неделя', month: 'Месяц', all: 'Всё время' };

// Неделя = 7 игровых дней (дни 1–7, 8–14, …), месяц = 30 игровых дней (дни 1–30, 31–60, …)
export function periodIndexForDay(kind: PeriodKind, day: number): number {
  if (kind === 'day') return day;
  if (kind === 'week') return Math.floor((day - 1) / 7) + 1;
  if (kind === 'month') return Math.floor((day - 1) / 30) + 1;
  return 1;
}

export function periodRange(kind: PeriodKind, index: number, currentDay: number): PeriodRange {
  if (kind === 'day') return { from: index, to: index, label: `День ${index}` };
  if (kind === 'week') {
    const from = (index - 1) * 7 + 1;
    return { from, to: Math.min(from + 6, Math.max(from, currentDay)), label: `Неделя ${index} (дни ${from}–${from + 6})` };
  }
  if (kind === 'month') {
    const from = (index - 1) * 30 + 1;
    return { from, to: Math.min(from + 29, Math.max(from, currentDay)), label: `Месяц ${index} (дни ${from}–${from + 29})` };
  }
  return { from: 1, to: currentDay, label: `Всё время (дни 1–${currentDay})` };
}

export interface Metrics {
  revenue: Kopecks;
  cogs: Kopecks;
  gross: Kopecks;
  purchases: Kopecks;
  purchaseCount: number;
  purchaseUnits: number;
  expenses: Record<ExpenseCategory, Kopecks>;
  opex: Kopecks;
  net: Kopecks;
  withdrawals: Kopecks;
  investments: Kopecks;
  capex: Kopecks;
  transfersIn: Kopecks;
  transfersOut: Kopecks;
  salesCount: number;
  unitsSold: number;
  cashDelta: Kopecks;
  opsCount: number;
}

export function emptyMetrics(): Metrics {
  return {
    revenue: 0,
    cogs: 0,
    gross: 0,
    purchases: 0,
    purchaseCount: 0,
    purchaseUnits: 0,
    expenses: { rent: 0, salary: 0, logistics: 0, utilities: 0, marketing: 0 },
    opex: 0,
    net: 0,
    withdrawals: 0,
    investments: 0,
    capex: 0,
    transfersIn: 0,
    transfersOut: 0,
    salesCount: 0,
    unitsSold: 0,
    cashDelta: 0,
    opsCount: 0,
  };
}

// Операции добавляются в хронологическом порядке, поэтому день не убывает — ищем начало диапазона бинарным поиском.
export function firstIndexOfDay(ops: Operation[], day: number): number {
  let lo = 0;
  let hi = ops.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ops[mid]!.day < day) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function addOp(m: Metrics, op: Operation): void {
  m.opsCount++;
  m.cashDelta += op.cashDelta;
  switch (op.type) {
    case 'sale':
      m.revenue += op.total;
      m.cogs += op.cogs;
      m.salesCount++;
      for (const l of op.lines) m.unitsSold += l.qty;
      break;
    case 'purchase':
      m.purchases += op.total;
      m.purchaseCount++;
      for (const l of op.lines) m.purchaseUnits += l.qty;
      break;
    case 'expense':
      if (op.expenseCategory) m.expenses[op.expenseCategory] += op.total;
      m.opex += op.total;
      break;
    case 'withdrawal':
      m.withdrawals += op.total;
      break;
    case 'investment':
      m.investments += op.total;
      break;
    case 'capex':
      m.capex += op.total;
      break;
    case 'transfer_in':
      m.transfersIn += op.total;
      break;
    case 'transfer_out':
      m.transfersOut += op.total;
      break;
  }
}

export function finalize(m: Metrics): Metrics {
  m.gross = m.revenue - m.cogs; // Валовая прибыль = Выручка − Себестоимость проданных товаров
  m.net = m.gross - m.opex; // Чистая прибыль = Валовая прибыль − Операционные расходы
  return m;
}

export function computeMetrics(ops: Operation[], storeId: string | null, from: number, to: number): Metrics {
  const m = emptyMetrics();
  for (let i = firstIndexOfDay(ops, from); i < ops.length; i++) {
    const op = ops[i]!;
    if (op.day > to) break;
    if (storeId && op.storeId !== storeId) continue;
    addOp(m, op);
  }
  return finalize(m);
}

export interface DayPoint {
  day: number;
  revenue: Kopecks;
  cogs: Kopecks;
  gross: Kopecks;
  opex: Kopecks;
  net: Kopecks;
  purchases: Kopecks;
}

export function dailySeries(ops: Operation[], storeId: string | null, from: number, to: number): DayPoint[] {
  const byDay = new Map<number, Metrics>();
  for (let d = from; d <= to; d++) byDay.set(d, emptyMetrics());
  for (let i = firstIndexOfDay(ops, from); i < ops.length; i++) {
    const op = ops[i]!;
    if (op.day > to) break;
    if (storeId && op.storeId !== storeId) continue;
    addOp(byDay.get(op.day)!, op);
  }
  return [...byDay.entries()].map(([day, m]) => {
    finalize(m);
    return { day, revenue: m.revenue, cogs: m.cogs, gross: m.gross, opex: m.opex, net: m.net, purchases: m.purchases };
  });
}

export interface ReconcileCheck {
  id: string;
  title: string;
  description: string;
  expected: string;
  actual: string;
  ok: boolean;
}

// Сверка: все показатели пересчитываются заново из журнала операций и сравниваются с текущим состоянием игры.
export function reconcile(state: GameState, fmt: (k: number) => string): ReconcileCheck[] {
  const checks: ReconcileCheck[] = [];
  const ops = state.operations;
  const perStore = new Map<string, Metrics>();
  const running = new Map<string, number>();
  const stockRunning = new Map<string, number>();
  let chainBreaks = 0;
  let stockBreaks = 0;
  let negativeStock = 0;
  let unitsInSales = 0;
  for (const st of state.stores) {
    perStore.set(st.id, emptyMetrics());
    running.set(st.id, st.initialCash);
  }
  let duplicateIds = 0;
  const seen = new Set<string>();
  for (const op of ops) {
    if (seen.has(op.id)) duplicateIds++;
    seen.add(op.id);
    const m = perStore.get(op.storeId);
    if (!m) continue;
    addOp(m, op);
    const r = running.get(op.storeId)!;
    if (op.cashBefore !== r || op.cashAfter !== r + op.cashDelta) chainBreaks++;
    running.set(op.storeId, r + op.cashDelta);
    for (const sc of op.stockChanges) {
      const key = `${op.storeId}:${sc.productId}`;
      const prev = stockRunning.get(key) ?? 0;
      if (sc.before !== prev) stockBreaks++;
      if (sc.after < 0) negativeStock++;
      stockRunning.set(key, sc.after);
    }
    // Ручные продажи игрока в индекс спроса не попадают (они не должны менять популярность товаров)
    if (op.type === 'sale' && op.source !== 'player') for (const l of op.lines) unitsInSales += l.qty;
  }

  let formulaBad = 0;
  let cashBad = 0;
  const formulaLines: string[] = [];
  for (const st of state.stores) {
    const m = finalize(perStore.get(st.id)!);
    const formula =
      st.initialCash + m.revenue - m.purchases - m.opex - m.withdrawals - m.capex + m.investments + m.transfersIn - m.transfersOut;
    if (formula !== st.cash) formulaBad++;
    if (running.get(st.id) !== st.cash) cashBad++;
    formulaLines.push(`${st.name}: ${fmt(formula)}`);
  }
  const totalCash = state.stores.reduce((a, s) => a + s.cash, 0);
  checks.push({
    id: 'cash-formula',
    title: 'Деньги магазинов по формуле',
    description:
      'Начальный баланс + выручка − оплата поставок − операционные расходы − изъятия владельца − капвложения + вложения владельца ± переводы = текущий баланс',
    expected: formulaLines.join('; ') || '—',
    actual: `Факт: ${state.stores.map((s) => `${s.name}: ${fmt(s.cash)}`).join('; ')}`,
    ok: formulaBad === 0,
  });
  checks.push({
    id: 'cash-chain',
    title: 'Цепочка балансов в журнале',
    description: 'У каждой операции «баланс до» равен «балансу после» предыдущей операции этого магазина',
    expected: '0 разрывов',
    actual: `${chainBreaks} разрывов, ${cashBad} несовпадений итогового баланса`,
    ok: chainBreaks === 0 && cashBad === 0,
  });

  let stockMismatch = 0;
  for (const st of state.stores) {
    for (const [pid, item] of Object.entries(st.inventory)) {
      const fromLog = stockRunning.get(`${st.id}:${pid}`) ?? 0;
      if (fromLog !== item.qty) stockMismatch++;
      if (item.qty < 0) negativeStock++;
    }
  }
  checks.push({
    id: 'stock',
    title: 'Остатки товаров',
    description: 'Остаток каждого товара в каждом магазине равен сумме всех приходов и расходов по журналу',
    expected: '0 расхождений, 0 отрицательных остатков',
    actual: `${stockMismatch} расхождений, ${stockBreaks} разрывов цепочки, ${negativeStock} отрицательных`,
    ok: stockMismatch === 0 && stockBreaks === 0 && negativeStock === 0,
  });

  const all = finalize(computeMetrics(ops, null, 1, Number.MAX_SAFE_INTEGER));
  const invValue = state.stores.reduce((a, s) => a + Object.values(s.inventory).reduce((b, i) => b + i.value, 0), 0);
  checks.push({
    id: 'inventory',
    title: 'Стоимость запасов',
    description: 'Закупки товаров − себестоимость проданных товаров = стоимость товаров на складах (закупка не вычитается из прибыли дважды)',
    expected: `${fmt(all.purchases)} − ${fmt(all.cogs)} = ${fmt(all.purchases - all.cogs)}`,
    actual: `На складах: ${fmt(invValue)}`,
    ok: all.purchases - all.cogs === invValue,
  });

  const personalExpected = state.personalInitial + all.withdrawals - all.investments;
  checks.push({
    id: 'personal',
    title: 'Личные деньги владельца',
    description: 'Стартовые личные деньги + изъятия из бизнеса − вложения в бизнес = личные деньги',
    expected: fmt(personalExpected),
    actual: fmt(state.personalCash),
    ok: personalExpected === state.personalCash,
  });

  const networkExpected =
    state.stores.reduce((a, s) => a + s.initialCash, 0) + all.revenue - all.purchases - all.opex - all.withdrawals - all.capex + all.investments;
  checks.push({
    id: 'network',
    title: 'Деньги всей сети',
    description: 'Переводы между точками взаимно сокращаются: сумма балансов = общая формула по сети',
    expected: fmt(networkExpected),
    actual: fmt(totalCash),
    ok: networkExpected === totalCash && all.transfersIn === all.transfersOut,
  });

  let indexUnits = 0;
  for (const d of Object.values(state.dailySales)) for (const v of Object.values(d)) indexUnits += v;
  checks.push({
    id: 'demand-index',
    title: 'Данные для адаптации спроса',
    description: 'Индекс продаж, который анализирует система адаптации, совпадает с журналом продаж покупателям (ручные продажи игрока в адаптации не учитываются)',
    expected: `${unitsInSales} шт. в журнале`,
    actual: `${indexUnits} шт. в индексе`,
    ok: indexUnits === unitsInSales,
  });
  checks.push({
    id: 'ids',
    title: 'Уникальность операций',
    description: 'Каждая операция имеет уникальный идентификатор — повторных проводок нет',
    expected: '0 дубликатов',
    actual: `${duplicateIds} дубликатов из ${ops.length} операций`,
    ok: duplicateIds === 0,
  });
  return checks;
}
