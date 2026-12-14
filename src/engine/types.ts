// Все денежные суммы хранятся в копейках (целые числа), чтобы исключить ошибки округления.
export type Kopecks = number;

export type StageId = 1 | 2 | 3;
export type FormatId = 'kiosk' | 'shop' | 'chain';
export type CategoryId =
  | 'drinks'
  | 'snacks'
  | 'bakery'
  | 'dairy'
  | 'grocery'
  | 'household'
  | 'produce'
  | 'frozen';

export type ExpenseCategory = 'rent' | 'salary' | 'logistics' | 'utilities' | 'marketing';
export type StaffRole = 'cashier' | 'consultant' | 'stockkeeper';

export interface Product {
  id: string;
  name: string;
  category: CategoryId;
  emoji: string;
  baseCost: Kopecks; // базовая закупочная цена (до наценки поставщика)
  baseRetail: Kopecks; // рекомендованная розничная цена
  popularity: number; // базовый вес спроса
}

export interface Supplier {
  id: string;
  name: string;
  description: string;
  emoji: string;
  priceFactor: number; // множитель к базовой закупочной цене
  deliveryFee: Kopecks; // логистика за одну поставку (операционный расход)
  minOrder: Kopecks; // минимальная сумма заказа
  categories: CategoryId[];
  minStage: StageId;
}

export interface InventoryItem {
  qty: number;
  value: Kopecks; // балансовая стоимость запаса (сумма себестоимости единиц на складе)
}

export interface StoreDayCounters {
  customers: number; // пришло покупателей
  buyers: number; // совершили покупку
  lostStockout: number; // ушли или недополучили товар из-за отсутствия
  lostQueue: number; // ушли из-за очереди
  lostUnits: number; // недопроданные единицы (упущенный спрос)
  manualUnits?: number; // единиц, проданных вручную (дневной лимит)
}

export interface Store {
  id: string;
  name: string;
  district: string;
  locationId: string;
  format: FormatId;
  openedDay: number;
  initialCash: Kopecks; // начальный баланс магазина
  cash: Kopecks;
  inventory: Record<string, InventoryItem>;
  assortment: string[]; // товары в ассортименте магазина
  staff: Record<StaffRole, number>;
  satisfaction: number; // 0..100
  marketingUntilDay: number; // реклама действует до конца этого дня включительно
  trafficFactor: number; // множитель трафика локации
  rentFactor: number; // множитель аренды локации
  hourServed: number; // обслужено в текущем часе (для ограничения пропускной способности)
  hourIndex: number;
  counters: Record<number, StoreDayCounters>; // по дням
}

export type OpType =
  | 'purchase' // поставка
  | 'sale' // продажа
  | 'expense' // операционный расход
  | 'withdrawal' // изъятие денег владельцем
  | 'investment' // вложение денег владельцем
  | 'capex' // капитальные вложения (расширение, открытие точки)
  | 'transfer_out' // перевод денег в другой магазин сети
  | 'transfer_in'; // поступление перевода из другого магазина

export type OpSource = 'player' | 'automation' | 'simulation' | 'system' | 'customer';

export interface OpLine {
  productId: string;
  name: string;
  category: CategoryId;
  qty: number;
  price: Kopecks; // цена за единицу: закупочная для поставки, розничная для продажи
  amount: Kopecks; // qty * price
  cogs?: Kopecks; // себестоимость списанных единиц (только для продаж)
}

export interface StockChange {
  productId: string;
  before: number;
  after: number;
}

export interface Counterparty {
  kind: 'customer' | 'supplier' | 'owner' | 'store' | 'landlord' | 'staff' | 'contractor';
  id: string;
  name: string;
}

export interface Operation {
  id: string; // уникальный идентификатор, например OP-000123
  seq: number;
  type: OpType;
  day: number;
  minute: number; // минута игрового дня от 0 (00:00)
  storeId: string;
  lines: OpLine[];
  total: Kopecks; // общая сумма операции (всегда >= 0)
  cashDelta: Kopecks; // изменение денег магазина (со знаком)
  cashBefore: Kopecks;
  cashAfter: Kopecks;
  cogs: Kopecks; // себестоимость проданных товаров (для продаж)
  stockChanges: StockChange[];
  counterparty?: Counterparty;
  expenseCategory?: ExpenseCategory;
  source: OpSource;
  ruleId?: string;
  linkedOpId?: string;
  note?: string;
}

export interface AutomationRule {
  id: string;
  storeId: string;
  productId: string;
  supplierId: string;
  minStock: number;
  orderQty: number;
  enabled: boolean;
  createdDay: number;
  triggers: number;
  failures: number;
  lastAttemptAbs: number; // абсолютная минута последней попытки
}

export interface AutomationLogEntry {
  id: string;
  seq: number;
  ruleId: string;
  day: number;
  minute: number;
  storeId: string;
  productId: string;
  action: string;
  success: boolean;
  reason?: string;
  qtyOrdered: number;
  stockBefore: number;
  stockAfter: number;
  cashBefore: Kopecks;
  cashAfter: Kopecks;
  cashDelta: Kopecks;
  shortfall?: Kopecks;
  opId?: string;
  source: OpSource;
}

export interface DemandChange {
  productId: string;
  unitsWindow: number; // продано единиц за окно
  categoryAvg: number; // среднее по категории за окно
  ratio: number;
  before: number;
  after: number;
  reason: string;
}

export interface DemandLogEntry {
  id: string;
  seq: number;
  day: number; // день, в конце которого произошёл пересчёт
  windowFrom: number;
  windowTo: number;
  kind: 'adapt' | 'reset';
  changes: DemandChange[];
}

export interface GameEvent {
  id: number;
  day: number;
  minute: number;
  storeId?: string;
  kind: 'sale' | 'stockout' | 'queue' | 'delivery' | 'automation' | 'automation_fail' | 'expense' | 'day' | 'stage' | 'store' | 'info' | 'warning' | 'demand';
  text: string;
  amount?: Kopecks;
}

export interface GameSettings {
  seed: number;
}

export interface GameState {
  version: number;
  createdAt: number;
  stage: StageId;
  day: number; // текущий игровой день, начиная с 1
  minute: number; // минута текущего дня
  rng: number; // состояние генератора случайных чисел
  personalCash: Kopecks; // личные деньги игрока
  personalInitial: Kopecks;
  prices: Record<string, Kopecks>; // розничные цены (общие для сети)
  stores: Store[];
  rules: AutomationRule[];
  demand: Record<string, number>; // адаптивные множители спроса
  operations: Operation[];
  automationLog: AutomationLogEntry[];
  demandLog: DemandLogEntry[];
  events: GameEvent[]; // последние события (ограниченный буфер)
  seq: { op: number; auto: number; demand: number; event: number; store: number; rule: number; customer: number };
  processedRequests: string[]; // защита от повторного проведения одной и той же команды
  totals: { customersServed: number; revenue: Kopecks };
  stageHistory: { stage: StageId; day: number }[];
  // Индекс продаж по дням (единицы по товарам, вся сеть) — дублирует журнал для быстрого анализа спроса,
  // сверяется с журналом на экране «Сверка».
  dailySales: Record<number, Record<string, number>>;
  // Товары, которые были в наличии хотя бы в одном магазине в течение дня
  dailyAvail: Record<number, string[]>;
  // Упущенный спрос по дням: единицы, которые покупатели хотели взять, но товара не было (для адаптации спроса)
  dailyLost?: Record<number, Record<string, number>>;
  tutorialDismissed: boolean;
}

// Эфемерные события для анимаций сцены (не сохраняются). productIds привязывает покупателя к полке товара.
export interface VisualEvent {
  type: 'customer' | 'sale' | 'stockout' | 'queue' | 'delivery' | 'expense' | 'automation';
  storeId: string;
  amount?: Kopecks;
  emoji?: string;
  label?: string;
  productIds?: string[];
  source?: OpSource;
}

export interface TickContext {
  visual?: VisualEvent[]; // если задан — движок складывает сюда события для анимаций
  autoSupply?: boolean; // «умный снабженец» в режиме массовой симуляции
  source: 'realtime' | 'simulation';
}

export interface ActionResult<T = unknown> {
  ok: boolean;
  error?: string;
  shortfall?: Kopecks;
  data?: T;
}
