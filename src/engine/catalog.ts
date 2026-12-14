import type { CategoryId, ExpenseCategory, FormatId, Kopecks, OpType, Product, StaffRole, StageId, Supplier } from './types';

export const rub = (r: number): Kopecks => Math.round(r * 100);

export const OPEN_MINUTE = 8 * 60; // 08:00
export const CLOSE_MINUTE = 22 * 60; // 22:00
export const START_DATE = new Date(Date.UTC(2027, 2, 1)); // 1 марта 2027 — первый игровой день

export const CATEGORIES: Record<CategoryId, { name: string; emoji: string; color: string; stage: StageId }> = {
  drinks: { name: 'Напитки', emoji: '🥤', color: '#4cc9f0', stage: 1 },
  snacks: { name: 'Снеки и сладости', emoji: '🍫', color: '#f4a261', stage: 1 },
  bakery: { name: 'Выпечка', emoji: '🥐', color: '#e9c46a', stage: 1 },
  dairy: { name: 'Молочные продукты', emoji: '🥛', color: '#e0e7ff', stage: 2 },
  grocery: { name: 'Бакалея', emoji: '🌾', color: '#c8a27a', stage: 2 },
  household: { name: 'Бытовая химия', emoji: '🧴', color: '#a78bfa', stage: 2 },
  produce: { name: 'Овощи и фрукты', emoji: '🍎', color: '#80ed99', stage: 3 },
  frozen: { name: 'Заморозка', emoji: '🧊', color: '#90e0ef', stage: 3 },
};

const p = (id: string, name: string, category: CategoryId, emoji: string, cost: number, retail: number, popularity: number): Product => ({
  id,
  name,
  category,
  emoji,
  baseCost: rub(cost),
  baseRetail: rub(retail),
  popularity,
});

export const PRODUCTS: Product[] = [
  p('water', 'Вода «Чистый исток» 0,5 л', 'drinks', '💧', 18, 35, 1.2),
  p('cola', 'Газировка «Кола-Лайт» 0,5 л', 'drinks', '🥤', 45, 79, 1.1),
  p('juice', 'Сок «Яблочный сад» 1 л', 'drinks', '🧃', 68, 119, 0.8),
  p('icetea', 'Холодный чай «Лимонник» 0,5 л', 'drinks', '🍋', 40, 75, 0.8),
  p('energy', 'Энергетик «Вольт» 0,45 л', 'drinks', '⚡', 55, 109, 0.7),
  p('kvass', 'Квас «Хлебный» 1,5 л', 'drinks', '🍺', 60, 99, 0.6),
  p('chips', 'Чипсы «Хруст» 90 г', 'snacks', '🥔', 52, 95, 1.0),
  p('choco', 'Шоколад «Сибирский» 90 г', 'snacks', '🍫', 60, 109, 0.9),
  p('gum', 'Жевательная резинка «Мята+»', 'snacks', '🍬', 22, 45, 0.9),
  p('croutons', 'Сухарики «Ржаные» 40 г', 'snacks', '🍞', 20, 39, 0.7),
  p('bar', 'Батончик «Энерджи-бар»', 'snacks', '🍪', 35, 65, 0.7),
  p('seeds', 'Семечки «Золотые» 100 г', 'snacks', '🌻', 30, 59, 0.6),
  p('pie', 'Пирожок с капустой', 'bakery', '🥟', 18, 40, 1.0),
  p('bun', 'Булочка с маком', 'bakery', '🥯', 20, 45, 0.8),
  p('croissant', 'Круассан сливочный', 'bakery', '🥐', 35, 75, 0.6),
  p('milk', 'Молоко 3,2% 1 л', 'dairy', '🥛', 62, 95, 1.1),
  p('kefir', 'Кефир 2,5% 0,9 л', 'dairy', '🍶', 55, 89, 0.8),
  p('yogurt', 'Йогурт клубничный 125 г', 'dairy', '🍓', 35, 62, 0.8),
  p('tvorog', 'Творог 9% 200 г', 'dairy', '🧀', 85, 139, 0.6),
  p('cheese', 'Сыр «Российский» 200 г', 'dairy', '🧀', 160, 249, 0.5),
  p('buckwheat', 'Гречка ядрица 900 г', 'grocery', '🌾', 70, 115, 0.6),
  p('pasta', 'Макароны «Перья» 450 г', 'grocery', '🍝', 45, 79, 0.7),
  p('rice', 'Рис круглозёрный 900 г', 'grocery', '🍚', 75, 119, 0.5),
  p('tea', 'Чай чёрный 100 пак.', 'grocery', '🫖', 120, 199, 0.5),
  p('coffee', 'Кофе растворимый 95 г', 'grocery', '☕', 210, 349, 0.4),
  p('sugar', 'Сахар-песок 1 кг', 'grocery', '🧂', 60, 89, 0.5),
  p('dish', 'Средство для посуды 450 мл', 'household', '🧽', 65, 119, 0.4),
  p('paper', 'Туалетная бумага 4 рул.', 'household', '🧻', 95, 159, 0.5),
  p('soap', 'Мыло туалетное 90 г', 'household', '🧼', 30, 59, 0.4),
  p('powder', 'Стиральный порошок 1,5 кг', 'household', '🫧', 220, 369, 0.3),
  p('banana', 'Бананы 1 кг', 'produce', '🍌', 70, 119, 0.9),
  p('apple', 'Яблоки «Гала» 1 кг', 'produce', '🍎', 80, 139, 0.7),
  p('potato', 'Картофель 2,5 кг', 'produce', '🥔', 90, 149, 0.6),
  p('cucumber', 'Огурцы 1 кг', 'produce', '🥒', 110, 189, 0.5),
  p('pelmeni', 'Пельмени «Сибирские» 800 г', 'frozen', '🥟', 190, 299, 0.6),
  p('icecream', 'Мороженое «Пломбир»', 'frozen', '🍦', 45, 89, 0.9),
  p('vareniki', 'Вареники с картофелем 900 г', 'frozen', '🫓', 150, 239, 0.4),
];

export const PRODUCT_MAP: Record<string, Product> = Object.fromEntries(PRODUCTS.map((x) => [x.id, x]));

export const SUPPLIERS: Supplier[] = [
  {
    id: 'market',
    name: 'Рынок «Привокзальный»',
    description: 'Без минимальной суммы, дорого, доставка почти бесплатная',
    emoji: '🧺',
    priceFactor: 1.15,
    deliveryFee: rub(150),
    minOrder: 0,
    categories: ['drinks', 'snacks', 'bakery', 'dairy', 'produce'],
    minStage: 1,
  },
  {
    id: 'sibopt',
    name: 'Оптовая база «Сибирь-Опт»',
    description: 'Базовые закупочные цены, заказ от 3 000 ₽',
    emoji: '🏭',
    priceFactor: 1.0,
    deliveryFee: rub(500),
    minOrder: rub(3000),
    categories: ['drinks', 'snacks', 'bakery', 'dairy', 'grocery', 'household', 'frozen'],
    minStage: 1,
  },
  {
    id: 'farm',
    name: 'Кооператив «ФермерПродукт»',
    description: 'Свежие продукты со скидкой 5%, заказ от 2 000 ₽',
    emoji: '🚜',
    priceFactor: 0.95,
    deliveryFee: rub(400),
    minOrder: rub(2000),
    categories: ['bakery', 'dairy', 'produce'],
    minStage: 2,
  },
  {
    id: 'mega',
    name: 'Дистрибьютор «МегаТрейд»',
    description: 'Скидка 10% на всё, заказ от 15 000 ₽, дорогая логистика',
    emoji: '🚛',
    priceFactor: 0.9,
    deliveryFee: rub(1500),
    minOrder: rub(15000),
    categories: ['drinks', 'snacks', 'bakery', 'dairy', 'grocery', 'household', 'produce', 'frozen'],
    minStage: 3,
  },
];
export const SUPPLIER_MAP: Record<string, Supplier> = Object.fromEntries(SUPPLIERS.map((s) => [s.id, s]));

export interface FormatDef {
  id: FormatId;
  name: string;
  emoji: string;
  capacity: number; // вместимость склада, единиц товара
  assortmentLimit: number; // сколько разных товаров помещается на витрине
  baseTraffic: number; // покупателей в час (в среднем)
  baseService: number; // сколько покупателей в час обслуживает владелец/базовый персонал
  rent: Kopecks; // аренда в день
  utilities: Kopecks; // коммунальные услуги в день
  marketingCost: Kopecks;
  staffLimit: number; // максимум сотрудников каждой роли
}

export const FORMATS: Record<FormatId, FormatDef> = {
  kiosk: {
    id: 'kiosk',
    name: 'Ларёк',
    emoji: '🛖',
    capacity: 450,
    assortmentLimit: 12,
    baseTraffic: 11,
    baseService: 20,
    rent: rub(700),
    utilities: rub(200),
    marketingCost: rub(2500),
    staffLimit: 0,
  },
  shop: {
    id: 'shop',
    name: 'Магазин у дома',
    emoji: '🏪',
    capacity: 1600,
    assortmentLimit: 30,
    baseTraffic: 26,
    baseService: 18,
    rent: rub(2200),
    utilities: rub(600),
    marketingCost: rub(7000),
    staffLimit: 3,
  },
  chain: {
    id: 'chain',
    name: 'Супермаркет сети',
    emoji: '🏬',
    capacity: 2400,
    assortmentLimit: 37,
    baseTraffic: 30,
    baseService: 18,
    rent: rub(3000),
    utilities: rub(900),
    marketingCost: rub(9000),
    staffLimit: 4,
  },
};

export interface StaffDef {
  role: StaffRole;
  name: string;
  emoji: string;
  salary: Kopecks; // в день
  hireCost: Kopecks; // разовая стоимость найма (обучение, форма) — операционный расход
  effect: string;
  maxPerStore?: number; // ограничение роли сверх лимита формата (закупщик — один на точку)
}

export const STAFF: Record<StaffRole, StaffDef> = {
  cashier: {
    role: 'cashier',
    name: 'Кассир',
    emoji: '🧑‍💼',
    salary: rub(1500),
    hireCost: rub(3000),
    effect: '+22 покупателя в час к пропускной способности кассы',
  },
  consultant: {
    role: 'consultant',
    name: 'Продавец-консультант',
    emoji: '🙋',
    salary: rub(1300),
    hireCost: rub(2500),
    effect: '+12% к среднему чеку (покупатели берут больше товаров)',
  },
  stockkeeper: {
    role: 'stockkeeper',
    name: 'Кладовщик',
    emoji: '📦',
    salary: rub(1200),
    hireCost: rub(2000),
    effect: '+30% к вместимости склада и −25% к стоимости доставки',
  },
  buyer: {
    role: 'buyer',
    name: 'Закупщик',
    emoji: '🛒',
    salary: rub(1400),
    hireCost: rub(4000),
    effect: 'Сам заказывает товар по вашим правилам: фиксированной партией или до полной витрины',
    maxPerStore: 1,
  },
};

// Целевой запас одного места витрины, шт. Режим закупщика «Пополнять полки полностью» доводит остаток
// каждого товара до этого уровня. Сумма по всем местам витрины не превышает вместимость склада формата:
// ларёк 35 × 12 = 420 ≤ 450, магазин 50 × 30 = 1 500 ≤ 1 600, супермаркет 60 × 37 = 2 220 ≤ 2 400.
export const SHELF_TARGET: Record<FormatId, number> = { kiosk: 35, shop: 50, chain: 60 };

// Сколько вариантов оформления есть у каждого формата (визуальные профили точек).
export const LOOK_VARIANTS = 6;

export interface LocationDef {
  id: string;
  name: string;
  district: string;
  traffic: number;
  rent: number;
  emoji: string;
  description: string;
}

export const LOCATIONS: LocationDef[] = [
  { id: 'start', name: 'Остановка «Улица Ленина»', district: 'Центральный район', traffic: 1, rent: 1, emoji: '🚏', description: 'Стартовая точка' },
  { id: 'metro', name: 'У метро «Площадь Маркса»', district: 'Ленинский район', traffic: 1.3, rent: 1.35, emoji: '🚇', description: 'Много прохожих, дорогая аренда' },
  { id: 'sleep', name: 'ЖК «Сосновый бор»', district: 'Калининский район', traffic: 0.95, rent: 0.8, emoji: '🏘️', description: 'Спальный район: стабильно и недорого' },
  { id: 'mall', name: 'ТЦ «Галерея»', district: 'Железнодорожный район', traffic: 1.45, rent: 1.6, emoji: '🛍️', description: 'Максимальный поток, самая высокая аренда' },
  { id: 'campus', name: 'Академгородок', district: 'Советский район', traffic: 1.1, rent: 0.95, emoji: '🎓', description: 'Студенты: много перекусов и напитков' },
  { id: 'river', name: 'Набережная', district: 'Октябрьский район', traffic: 1.15, rent: 1.1, emoji: '🌊', description: 'Туристы и прогулки, хороший трафик' },
];
export const LOCATION_MAP: Record<string, LocationDef> = Object.fromEntries(LOCATIONS.map((l) => [l.id, l]));

export const MAX_STORES = 6;
export const STAGE_NAMES: Record<StageId, string> = { 1: 'Ларёк', 2: 'Магазин', 3: 'Торговая сеть' };

// Почасовой профиль трафика (08:00–21:59), среднее ≈ 1
export const HOUR_CURVE: Record<number, number> = {
  8: 0.65, 9: 0.85, 10: 0.7, 11: 0.8, 12: 1.2, 13: 1.3, 14: 0.9, 15: 0.8, 16: 0.9, 17: 1.3, 18: 1.5, 19: 1.4, 20: 1.0, 21: 0.7,
};

export const UPGRADE_SHOP_COST = rub(35000);
export const OPEN_STORE_BASE_COST = rub(120000);
export const MARKETING_DAYS = 3;
export const MARKETING_BOOST = 0.35;

export const EXPENSE_NAMES: Record<ExpenseCategory, string> = {
  rent: 'Аренда',
  salary: 'Зарплаты',
  logistics: 'Логистика',
  utilities: 'Коммунальные услуги',
  marketing: 'Реклама',
};
export const EXPENSE_HINTS: Record<ExpenseCategory, string> = {
  rent: 'Ежедневная плата за помещение, зависит от формата и локации',
  salary: 'Ежедневная оплата нанятых сотрудников',
  logistics: 'Стоимость доставки каждой поставки от поставщика',
  utilities: 'Электричество, отопление, вода, вывоз мусора — ежедневно',
  marketing: 'Рекламные кампании, увеличивающие поток покупателей',
};

export const OP_TYPE_NAMES: Record<OpType, string> = {
  purchase: 'Поставка',
  sale: 'Продажа',
  expense: 'Операционный расход',
  withdrawal: 'Изъятие владельцем',
  investment: 'Вложение владельца',
  capex: 'Капвложения',
  transfer_out: 'Перевод в другую точку',
  transfer_in: 'Перевод из другой точки',
};

export const FIRST_NAMES = [
  'Анна', 'Иван', 'Мария', 'Алексей', 'Ольга', 'Дмитрий', 'Елена', 'Сергей', 'Наталья', 'Андрей', 'Татьяна', 'Павел',
  'Ксения', 'Михаил', 'Юлия', 'Николай', 'Дарья', 'Артём', 'Светлана', 'Егор', 'Полина', 'Виктор', 'Алина', 'Роман',
  'Вера', 'Кирилл', 'Галина', 'Максим', 'Людмила', 'Тимур',
];
export const LAST_INITIALS = 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЭЮЯ';
export const CUSTOMER_TYPES = ['Студент', 'Офисный работник', 'Пенсионер', 'Семья', 'Турист', 'Постоянный покупатель', 'Курьер', 'Школьник'];
