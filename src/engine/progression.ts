import { CATEGORIES, FORMATS, MAX_STORES, OPEN_STORE_BASE_COST, STAFF, STAGE_NAMES, UPGRADE_SHOP_COST, rub } from './catalog';
import { computeMetrics } from './finance';
import type { CategoryId, GameState, Kopecks, StaffRole, StageId } from './types';

export interface Requirement {
  id: string;
  label: string;
  hint: string;
  current: number;
  target: number;
  kind: 'money' | 'count';
  done: boolean;
}

export interface StageGoal {
  toStage: StageId;
  title: string;
  action: string;
  cost: Kopecks;
  requirements: Requirement[];
  unlocks: string[];
  benefits: string[];
  ready: boolean;
}

export const STAGE2_REVENUE = rub(150000);
export const STAGE2_CUSTOMERS = 1000;
export const STAGE3_REVENUE = rub(700000);
export const STAGE3_NET7 = rub(70000);

export function totalRevenue(s: GameState): Kopecks {
  return s.totals.revenue;
}

export function staffCount(s: GameState): number {
  const roles = Object.keys(STAFF) as StaffRole[];
  return s.stores.reduce((a, st) => a + roles.reduce((b, r) => b + (st.staff[r] ?? 0), 0), 0);
}

export function openStoreCost(s: GameState): Kopecks {
  const extra = Math.max(0, s.stores.length - 1);
  return Math.round((OPEN_STORE_BASE_COST * Math.pow(1.25, extra)) / 100) * 100;
}

export function categoriesForStage(stage: StageId): CategoryId[] {
  return (Object.keys(CATEGORIES) as CategoryId[]).filter((c) => CATEGORIES[c].stage <= stage);
}

export function stageGoal(s: GameState): StageGoal | null {
  const main = s.stores[0]!;
  if (s.stage === 1) {
    const rev = totalRevenue(s);
    const reqs: Requirement[] = [
      { id: 'rev', label: 'Суммарная выручка', hint: 'Продавайте товары покупателям', current: rev, target: STAGE2_REVENUE, kind: 'money', done: rev >= STAGE2_REVENUE },
      {
        id: 'cust',
        label: 'Обслужено покупателей',
        hint: 'Держите популярные товары в наличии',
        current: s.totals.customersServed,
        target: STAGE2_CUSTOMERS,
        kind: 'count',
        done: s.totals.customersServed >= STAGE2_CUSTOMERS,
      },
      {
        id: 'cash',
        label: 'Деньги ларька на переезд',
        hint: 'Стоимость ремонта и оборудования магазина',
        current: main.cash,
        target: UPGRADE_SHOP_COST,
        kind: 'money',
        done: main.cash >= UPGRADE_SHOP_COST,
      },
    ];
    return {
      toStage: 2,
      title: 'Переезд в магазин у дома',
      action: 'Открыть магазин',
      cost: UPGRADE_SHOP_COST,
      requirements: reqs,
      unlocks: [
        `Категории: ${categoriesForStage(2).filter((c) => CATEGORIES[c].stage === 2).map((c) => CATEGORIES[c].name).join(', ')}`,
        `Склад ${FORMATS.shop.capacity} ед. вместо ${FORMATS.kiosk.capacity}, витрина на ${FORMATS.shop.assortmentLimit} товаров`,
        'Найм сотрудников: кассиры, консультанты, кладовщики и закупщик',
        'Поставщик «ФермерПродукт», до 12 правил автоматизации',
      ],
      benefits: [`Поток покупателей ×${(FORMATS.shop.baseTraffic / FORMATS.kiosk.baseTraffic).toFixed(1).replace('.', ',')}`, 'Выше средний чек за счёт новых категорий'],
      ready: reqs.every((r) => r.done),
    };
  }
  if (s.stage === 2) {
    const rev = totalRevenue(s);
    // Последние 7 закрытых дней: текущий день ещё без аренды, коммуналки и зарплаты, поэтому не учитывается
    const net7 = computeMetrics(s.operations, null, Math.max(1, s.day - 7), s.day - 1).net;
    const staff = staffCount(s);
    const cost = openStoreCost(s);
    const reqs: Requirement[] = [
      { id: 'rev', label: 'Суммарная выручка', hint: 'Выручка за всё время', current: rev, target: STAGE3_REVENUE, kind: 'money', done: rev >= STAGE3_REVENUE },
      { id: 'net7', label: 'Чистая прибыль за 7 дней', hint: 'Валовая прибыль минус операционные расходы за последние 7 дней', current: net7, target: STAGE3_NET7, kind: 'money', done: net7 >= STAGE3_NET7 },
      { id: 'staff', label: 'Нанято сотрудников', hint: 'Сети нужна команда', current: staff, target: 1, kind: 'count', done: staff >= 1 },
      { id: 'cash', label: 'Деньги магазина на открытие точки', hint: 'Ремонт, оборудование и вывеска второй точки', current: main.cash, target: cost, kind: 'money', done: main.cash >= cost },
    ];
    return {
      toStage: 3,
      title: 'Запуск торговой сети',
      action: 'Открыть вторую точку',
      cost,
      requirements: reqs,
      unlocks: [
        `Категории: ${categoriesForStage(3).filter((c) => CATEGORIES[c].stage === 3).map((c) => CATEGORIES[c].name).join(', ')}`,
        `До ${MAX_STORES} магазинов со своими складами, кассой и журналом`,
        'Дистрибьютор «МегаТрейд» со скидкой 10%',
        'Переводы денег между точками, сравнение эффективности, неограниченная автоматизация и копирование правил на все точки',
      ],
      benefits: ['Выручка растёт с каждой новой точкой', 'Общая статистика торговой сети'],
      ready: reqs.every((r) => r.done),
    };
  }
  return null;
}

export function ruleLimit(stage: StageId): number {
  return stage === 1 ? 3 : stage === 2 ? 12 : 999;
}

export const STAGE_TITLE = STAGE_NAMES;
