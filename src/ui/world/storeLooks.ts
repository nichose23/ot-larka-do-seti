// Визуальные профили торговых точек: палитра, материал фасада, форма вывески и маркизы.
// Всё выводится детерминированно из Store.look (0..LOOK_VARIANTS-1) и формата точки,
// уличное окружение — из Store.locationId. Никаких случайных чисел при рендере:
// точка выглядит одинаково после перерисовки, открытия панелей и перезапуска игры.
import { LOOK_VARIANTS } from '../../engine/catalog';
import type { Store } from '../../engine/types';
import { sceneKind, type SceneKind } from './layouts';

/** Палитра оформления. Все цвета спокойные, в духе сибирского двора: кирпич, жесть, крашеный металл. */
export interface Palette {
  name: string;
  /** Основной цвет облицовки (кирпич, штукатурка, панель, камень). */
  facade: string;
  /** Швы, пояса, тени облицовки. */
  facadeDark: string;
  /** Наличники, светлые детали фасада. */
  facadeLight: string;
  /** Дерево (ламели, полки ларька). */
  wood: string;
  /** Рамы окон и дверей. */
  trim: string;
  signBg: string;
  signText: string;
  signStroke: string;
  accent: string;
  /** Полосы маркизы: [основная, светлая]. */
  awning: [string, string];
  /** Корпус ларька. */
  body: string;
  bodyDark: string;
  /** Стеллажи зала: фон, стойки, шапка с категорией, полки. */
  rack: string;
  rackPost: string;
  rackHead: string;
  rackBoard: string;
  /** Интерьер: стена, нижняя панель (плитка), линии плитки, потолок, пол. */
  wall: string;
  wallLow: string;
  wallLine: string;
  ceiling: string;
  floor: string;
  /** Кассовая стойка. */
  counter: string;
  counterTop: string;
  glass: string;
}

export const PALETTES: readonly Palette[] = [
  {
    name: 'Кирпич и хвоя',
    facade: '#a8644a',
    facadeDark: '#8f523c',
    facadeLight: '#e9dfcd',
    wood: '#9c6a44',
    trim: '#6b5a48',
    signBg: '#35523b',
    signText: '#f4e9cf',
    signStroke: '#e7d9b5',
    accent: '#e0b347',
    awning: ['#c8553d', '#efe6d2'],
    body: '#4f7a6e',
    bodyDark: '#3b5d54',
    rack: '#ddd2bd',
    rackPost: '#7f878e',
    rackHead: '#3b4b55',
    rackBoard: '#8c949b',
    wall: '#efe4cf',
    wallLow: '#e3d7c0',
    wallLine: '#d3c6ad',
    ceiling: '#d6cab3',
    floor: '#b9a184',
    counter: '#8a6a4a',
    counterTop: '#c9b18a',
    glass: '#cfe0e6',
  },
  {
    name: 'Силикат и синь',
    facade: '#d8d2c4',
    facadeDark: '#b3ab9a',
    facadeLight: '#f3efe6',
    wood: '#b59a78',
    trim: '#3f5468',
    signBg: '#2d4a6b',
    signText: '#f3efe4',
    signStroke: '#9fc1dc',
    accent: '#e7a83a',
    awning: ['#2d5d8b', '#f1ede4'],
    body: '#3f6585',
    bodyDark: '#2f4e68',
    rack: '#e3e6e8',
    rackPost: '#5d6b78',
    rackHead: '#2d4a6b',
    rackBoard: '#7b8894',
    wall: '#eef0ee',
    wallLow: '#dfe4e3',
    wallLine: '#c8cfcf',
    ceiling: '#d3d9da',
    floor: '#a9b0b2',
    counter: '#56687a',
    counterTop: '#d5dade',
    glass: '#d3e4ec',
  },
  {
    name: 'Охра и брусника',
    facade: '#c99a52',
    facadeDark: '#a67a3a',
    facadeLight: '#f2e3c4',
    wood: '#b07a46',
    trim: '#5a3f2a',
    signBg: '#7a2f2a',
    signText: '#f7e7c4',
    signStroke: '#e9c27a',
    accent: '#f0c35a',
    awning: ['#8f3a2f', '#f3e3c3'],
    body: '#a8743a',
    bodyDark: '#865a2b',
    rack: '#ead9b9',
    rackPost: '#8a6a4a',
    rackHead: '#6b2f28',
    rackBoard: '#a07a52',
    wall: '#f5ead5',
    wallLow: '#ead9bb',
    wallLine: '#d8c4a0',
    ceiling: '#e0cfae',
    floor: '#b08b5c',
    counter: '#7a5536',
    counterTop: '#d9be8e',
    glass: '#d8e2dc',
  },
  {
    name: 'Панель и апельсин',
    facade: '#8f9ca5',
    facadeDark: '#6f7c86',
    facadeLight: '#dfe3e5',
    wood: '#8d7b66',
    trim: '#3c4650',
    signBg: '#c9632a',
    signText: '#fffaf0',
    signStroke: '#f8d2ae',
    accent: '#2f6a8f',
    awning: ['#d9702c', '#f4efe6'],
    body: '#5f6f7a',
    bodyDark: '#4a5862',
    rack: '#dadfe2',
    rackPost: '#4e5862',
    rackHead: '#3c4650',
    rackBoard: '#6f7a84',
    wall: '#eeedea',
    wallLow: '#dcdad4',
    wallLine: '#c6c3bb',
    ceiling: '#d1d0cb',
    floor: '#9c9a94',
    counter: '#4e5862',
    counterTop: '#cdd2d5',
    glass: '#cde0e8',
  },
  {
    name: 'Бордо и золото',
    facade: '#8a4234',
    facadeDark: '#6c3127',
    facadeLight: '#ecdcc0',
    wood: '#7a4a32',
    trim: '#4a2a22',
    signBg: '#efe3c6',
    signText: '#6c3127',
    signStroke: '#c9a45a',
    accent: '#c9a45a',
    awning: ['#6c3127', '#ecdcc0'],
    body: '#7d3a30',
    bodyDark: '#622d25',
    rack: '#ece2cf',
    rackPost: '#6b4a3a',
    rackHead: '#6c3127',
    rackBoard: '#8d6a50',
    wall: '#f4ecdc',
    wallLow: '#dcc7a4',
    wallLine: '#c7ae86',
    ceiling: '#e6d9c0',
    floor: '#9c7650',
    counter: '#5e3a2a',
    counterTop: '#d8c08e',
    glass: '#d9e1df',
  },
  {
    name: 'Шалфей и лимон',
    facade: '#9db5a2',
    facadeDark: '#7b9482',
    facadeLight: '#eef2e6',
    wood: '#a8987c',
    trim: '#2f4d47',
    signBg: '#24433f',
    signText: '#f0e6a8',
    signStroke: '#86b8aa',
    accent: '#d9c24a',
    awning: ['#3f7f73', '#eef0e2'],
    body: '#5d8f84',
    bodyDark: '#46736a',
    rack: '#e3e8de',
    rackPost: '#62786b',
    rackHead: '#2f5a52',
    rackBoard: '#7d9186',
    wall: '#f1f3ea',
    wallLow: '#dfe5d6',
    wallLine: '#c8d1bf',
    ceiling: '#d8dfcf',
    floor: '#a3ad98',
    counter: '#3f5f57',
    counterTop: '#d6dccb',
    glass: '#d6e8e4',
  },
];

/** Корпус ларька: профнастил с рёбрами / сэндвич-панели с заклёпками / гладкий корпус со скруглённой рамой. */
export type KioskBody = 'rib' | 'panel' | 'round';
/** Фасад магазина у дома: кирпич / штукатурка с рустом / панель с мелкой плиткой. */
export type ShopFacade = 'brick' | 'plaster' | 'tile';
/** Фасадная полоса супермаркета: стекло и металл / облицовка камнем / деревянные ламели. */
export type SuperFacade = 'glass' | 'stone' | 'wood';
/** Вывеска: прямоугольный короб / скруглённая плашка / объёмные буквы на рейке. */
export type SignShape = 'board' | 'pill' | 'letters';
/** Маркиза ларька: фестоны / прямая наклонная / жёсткий козырёк. */
export type AwningKind = 'scallop' | 'straight' | 'canopy';

export interface StoreLook {
  /** Нормализованный номер варианта 0..LOOK_VARIANTS-1. */
  look: number;
  kind: SceneKind;
  p: Palette;
  kioskBody: KioskBody;
  shopFacade: ShopFacade;
  superFacade: SuperFacade;
  sign: SignShape;
  awning: AwningKind;
}

const BODIES: readonly KioskBody[] = ['rib', 'panel', 'round'];
const SHOP_FACADES: readonly ShopFacade[] = ['brick', 'plaster', 'tile'];
const SUPER_FACADES: readonly SuperFacade[] = ['glass', 'stone', 'wood'];
const SIGNS: readonly SignShape[] = ['board', 'pill', 'letters'];
const AWNINGS: readonly AwningKind[] = ['scallop', 'straight', 'canopy'];

/** Номер варианта в диапазоне 0..LOOK_VARIANTS-1 (старые или битые сохранения → 0). */
export function normLook(look: unknown): number {
  const n = typeof look === 'number' && Number.isFinite(look) ? Math.trunc(look) : 0;
  return ((n % LOOK_VARIANTS) + LOOK_VARIANTS) % LOOK_VARIANTS;
}

/**
 * Профиль оформления точки. Чистая функция: материал фасада = look % 3, форма вывески и маркизы =
 * floor(look / 2) % 3 — у шести вариантов все пары (материал, вывеска) различны, палитра своя у каждого.
 */
export function storeLook(store: Pick<Store, 'look' | 'locationId' | 'format'>): StoreLook {
  const look = normLook(store.look);
  const m = look % 3;
  const s = Math.floor(look / 2) % 3;
  return {
    look,
    kind: sceneKind(store),
    p: PALETTES[look % PALETTES.length]!,
    kioskBody: BODIES[m]!,
    shopFacade: SHOP_FACADES[m]!,
    superFacade: SUPER_FACADES[m]!,
    sign: SIGNS[s]!,
    awning: AWNINGS[s]!,
  };
}

/** Уникальный id для defs (паттерны, градиенты, clipPath) варианта: смена точки не путает определения. */
export function lookId(l: Pick<StoreLook, 'look' | 'kind'>, part: string): string {
  return `w-${part}-${l.kind}-${l.look}`;
}

// ───── Окружение по локации ─────

export type DecorKind = 'start' | 'metro' | 'sleep' | 'mall' | 'campus' | 'river';
const DECOR_KINDS: readonly DecorKind[] = ['start', 'metro', 'sleep', 'mall', 'campus', 'river'];

export function decorKind(locationId: string): DecorKind {
  return (DECOR_KINDS as readonly string[]).includes(locationId) ? (locationId as DecorKind) : 'start';
}

/**
 * Свободные места для уличного декора каждой сцены (координаты мира):
 *  yard — промежуток двора за зданием справа (основание y ≈ 688, выше зоны поставок, она начинается с y = 690);
 *  left / right — края тротуара за остановкой/парковкой и за фонарём (декор уходит наружу от этих x).
 * Числа согласованы с LAYOUTS: здание, остановка, фонари, рампа и deliveryRect не перекрываются.
 */
export const DECOR_SPOTS: Record<SceneKind, { yard: [number, number]; left: number; right: number }> = {
  kiosk: { yard: [1056, 1268], left: 44, right: 1364 },
  shop: { yard: [1262, 1428], left: -254, right: 1512 },
  super: { yard: [1486, 1736], left: -716, right: 1794 },
};
