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
export type StaffRole = 'cashier' | 'consultant' | 'stockkeeper' | 'buyer';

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
  // Визуальный профиль точки (номер варианта оформления). Назначается один раз при открытии точки
  // детерминированно по id и локации, сохраняется в игре и не зависит от этапа сети.
  look: number;
  // Настройки закупщика этой точки (у каждой точки свои) и защита от повторных заказов по товарам.
  buyer: BuyerConfig;
  buyerState: Record<string, BuyerItemState>;
}

/** Режим закупщика: фиксированная партия или пополнение до целевого уровня витрины. */
export type BuyerMode = 'fixed' | 'fill';

export interface BuyerConfig {
  enabled: boolean;
  scope: 'all' | 'selected'; // весь ассортимент точки или выбранные товары
  products: string[]; // выбранные товары (для scope = 'selected')
  supplierId: string; // 'auto' — подходящий поставщик выбирается автоматически
  mode: BuyerMode;
  fixedQty: number; // партия в режиме 'fixed', шт. каждого товара
  minStock: number; // порог: заказ, когда остаток товара опускается до этого значения или ниже
  keepReserve: boolean; // не тратить деньги, нужные на сегодняшние обязательные платежи
  maxOrder: Kopecks; // предел суммы одного заказа (0 — без предела)
}

/** Состояние товара для закупщика: защита от серии одинаковых заказов и частых повторов после отказа. */
export interface BuyerItemState {
  armed: boolean; // false — заказ уже сделан, ждём, пока остаток поднимется выше порога
  lastOrderAbs: number; // абсолютная игровая минута последнего заказа
  lastFailAbs: number; // абсолютная игровая минута последней неудачной попытки
  lastFailCode?: string;
}

export type BuyerFailCode = 'money' | 'space' | 'supplier' | 'minorder' | 'nostaff' | 'error';

export interface BuyerLogEntry {
  id: string; // BL-000001
  seq: number;
  day: number;
  minute: number;
  storeId: string;
  supplierId?: string;
  mode: BuyerMode;
  lines: { productId: string; qty: number; stockBefore: number }[];
  goods: Kopecks;
  fee: Kopecks;
  total: Kopecks;
  success: boolean;
  code?: BuyerFailCode;
  reason?: string;
  shortfall?: Kopecks;
  opId?: string; // операция поставки в общем журнале
  feeOpId?: string; // связанная операция доставки
  source: 'realtime' | 'simulation';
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

export type OpSource = 'player' | 'automation' | 'buyer' | 'simulation' | 'system' | 'customer';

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
  kind: 'sale' | 'stockout' | 'queue' | 'delivery' | 'automation' | 'automation_fail' | 'buyer' | 'buyer_fail' | 'expense' | 'day' | 'stage' | 'store' | 'info' | 'warning' | 'demand';
  text: string;
  amount?: Kopecks;
  code?: string; // уточнение для уведомлений (например, причина отказа закупщика)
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
  buyerLog: BuyerLogEntry[]; // журнал закупщиков всех точек (последние записи)
  demandLog: DemandLogEntry[];
  events: GameEvent[]; // последние события (ограниченный буфер)
  seq: { op: number; auto: number; demand: number; event: number; store: number; rule: number; customer: number; buyer: number };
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
