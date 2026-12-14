import { CATEGORIES, PRODUCTS, PRODUCT_MAP } from './catalog';
import { clamp } from './util';
import type { CategoryId, DemandChange, DemandLogEntry, GameState } from './types';

// Объяснимая модель адаптивного спроса.
// Раз в игровой день (при закрытии) анализируются продажи за последние ADAPT_WINDOW дней.
// Для каждого товара считается темп продаж = проданные единицы / дни, когда товар был в наличии.
// Темп сравнивается со средним темпом товаров той же категории: ratio = темп / средний темп.
// Целевой множитель = √ratio (в пределах 0,5…2,0). Текущий множитель сдвигается к цели на 30%,
// но не больше чем на ±0,12 за день. Множитель умножает вероятность выбора товара будущими покупателями.
// Уже проведённые операции не меняются — модель влияет только на будущих покупателей.
export const ADAPT_WINDOW = 7;
export const ADAPT_RATE = 0.3;
export const ADAPT_MAX_STEP = 0.12;
export const ADAPT_MIN = 0.5;
export const ADAPT_MAX = 2.0;
export const ADAPT_MIN_UNITS = 15;

export function demandMult(s: GameState, productId: string): number {
  return s.demand[productId] ?? 1;
}

export interface ProductDemandStats {
  productId: string;
  units: number;
  lost: number; // упущено из-за отсутствия товара
  availDays: number;
  rate: number;
  categoryAvg: number;
  ratio: number;
  target: number;
  eligible: boolean;
  note: string;
}

export function demandStats(s: GameState, uptoDay: number): ProductDemandStats[] {
  const from = Math.max(1, uptoDay - ADAPT_WINDOW + 1);
  const raw = PRODUCTS.map((p) => {
    let units = 0;
    let lost = 0;
    let availDays = 0;
    for (let d = from; d <= uptoDay; d++) {
      units += s.dailySales[d]?.[p.id] ?? 0;
      // Неудовлетворённый спрос тоже считается: иначе товар, который раскупают к утру, выглядел бы непопулярным
      lost += s.dailyLost?.[d]?.[p.id] ?? 0;
      if (s.dailyAvail[d]?.includes(p.id)) availDays++;
    }
    return { p, units, lost, availDays, rate: availDays > 0 ? (units + lost) / availDays : 0 };
  });
  const byCat = new Map<CategoryId, typeof raw>();
  for (const r of raw) {
    if (r.availDays < Math.min(2, uptoDay - from + 1)) continue;
    const list = byCat.get(r.p.category) ?? [];
    list.push(r);
    byCat.set(r.p.category, list);
  }
  return raw.map((r) => {
    const list = byCat.get(r.p.category) ?? [];
    const catUnits = list.reduce((a, x) => a + x.units, 0);
    const avg = list.length ? list.reduce((a, x) => a + x.rate, 0) / list.length : 0;
    let note = '';
    let eligible = true;
    if (r.availDays === 0) {
      eligible = false;
      note = 'Товара не было в наличии — данных нет, спрос не меняется';
    } else if (!list.includes(r)) {
      eligible = false;
      note = 'Товар был в наличии меньше 2 дней — данных недостаточно';
    } else if (list.length < 2) {
      eligible = false;
      note = 'В категории продаётся только этот товар — сравнивать не с чем';
    } else if (catUnits < ADAPT_MIN_UNITS) {
      eligible = false;
      note = `В категории продано меньше ${ADAPT_MIN_UNITS} шт. за окно — мало данных`;
    }
    const ratio = eligible && avg > 0 ? r.rate / avg : 1;
    const target = clamp(Math.sqrt(ratio), ADAPT_MIN, ADAPT_MAX);
    return { productId: r.p.id, units: r.units, lost: r.lost, availDays: r.availDays, rate: r.rate, categoryAvg: avg, ratio, target, eligible, note };
  });
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

export function adaptDemand(s: GameState, day: number): DemandLogEntry | null {
  const stats = demandStats(s, day);
  const changes: DemandChange[] = [];
  for (const st of stats) {
    if (!st.eligible) continue;
    const before = demandMult(s, st.productId);
    const step = clamp(ADAPT_RATE * (st.target - before), -ADAPT_MAX_STEP, ADAPT_MAX_STEP);
    const after = round3(clamp(before + step, ADAPT_MIN, ADAPT_MAX));
    if (Math.abs(after - before) < 0.005) continue;
    const times = st.ratio.toFixed(2).replace('.', ',');
    const rate = st.rate.toFixed(1).replace('.', ',');
    const avg = st.categoryAvg.toFixed(1).replace('.', ',');
    const cat = CATEGORIES[PRODUCT_MAP[st.productId]!.category].name.toLowerCase();
    let reason: string;
    if (st.ratio > 1.05) reason = `Спрашивают чаще среднего по категории «${cat}»: ${rate} шт./день против ${avg} (×${times}) — спрос растёт`;
    else if (st.ratio < 0.95) reason = `Спрашивают реже среднего по категории «${cat}»: ${rate} шт./день против ${avg} (×${times}) — спрос снижается`;
    else reason = `Спрос на уровне среднего по категории (×${times}) — множитель возвращается к равновесию`;
    changes.push({ productId: st.productId, unitsWindow: st.units, categoryAvg: st.categoryAvg, ratio: st.ratio, before, after, reason });
    s.demand[st.productId] = after;
  }
  if (!changes.length) return null;
  const entry: DemandLogEntry = {
    id: `AD-${String(++s.seq.demand).padStart(5, '0')}`,
    seq: s.seq.demand,
    day,
    windowFrom: Math.max(1, day - ADAPT_WINDOW + 1),
    windowTo: day,
    kind: 'adapt',
    changes,
  };
  s.demandLog.push(entry);
  return entry;
}

export function resetDemand(s: GameState): DemandLogEntry {
  const changes: DemandChange[] = Object.entries(s.demand)
    .filter(([, v]) => v !== 1)
    .map(([productId, before]) => ({
      productId,
      unitsWindow: 0,
      categoryAvg: 0,
      ratio: 1,
      before,
      after: 1,
      reason: 'Сброс адаптации игроком — возврат к исходным параметрам',
    }));
  s.demand = {};
  const entry: DemandLogEntry = {
    id: `AD-${String(++s.seq.demand).padStart(5, '0')}`,
    seq: s.seq.demand,
    day: s.day,
    windowFrom: s.day,
    windowTo: s.day,
    kind: 'reset',
    changes,
  };
  s.demandLog.push(entry);
  return entry;
}
