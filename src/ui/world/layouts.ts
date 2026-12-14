// Геометрия сцен трёх форматов в координатах мира (viewBox 1600×900, земля y = 720).
// Здания, полки, кассы и маршруты акторов читают одни и те же числа отсюда.
import type { Store } from '../../engine/types';

export interface Pt {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SlotGeom {
  x: number;
  y: number;
  w: number;
  h: number;
  rack: number;
}

export type SceneKind = 'kiosk' | 'shop' | 'super';

export interface Layout {
  kind: SceneKind;
  /** Здание + зона поставок: этот прямоугольник камера вписывает в свободную часть экрана. */
  focus: Rect;
  /** Освещённая часть интерьера (тёплое свечение вечером). */
  interior: Rect;
  /** Вывеска: вечером светится, не затемняется. */
  sign: Rect;
  /** Лимит одновременных фигур покупателей. */
  limit: number;
  /** x двери (null — ларёк, внутрь не заходят). */
  door: number | null;
  /** Где стоит первый в очереди покупатель у каждой кассы. */
  counters: Pt[];
  /** Куда тянется очередь от кассы (+1 вправо). */
  queueDir: 1 | -1;
  queueGap: number;
  /** Точка над кассовым аппаратом для бумажного чека. */
  slipAt: Pt[];
  /** Остановка фургона (центр, линия колёс). */
  bay: Pt;
  /** Куда переносят коробки. */
  storage: Pt;
  slots: SlotGeom[];
  /** Масштаб упаковки 24×32 на полке. */
  ps: number;
  tagFont: number;
  /** Левый край остановки «Ул. Ленина» (справа от неё — рекламный щит, если roofAd не задан). */
  stopX: number;
  /** Рекламный щит на крыше (левый верхний угол полотна ROOF_AD_W×ROOF_AD_H): у супермаркета остановка вне кадра. */
  roofAd: Pt | null;
  lamps: number[];
  staff: {
    owner: Pt;
    cashier: Pt[];
    consultant: Pt[];
    stockkeeper: Pt[];
    buyer: Pt[];
  };
}

export const FLOOR_Y = 720;
export const ROOF_AD_W = 300;
export const ROOF_AD_H = 92;
export const STREET_Y = 768;
export const ROAD_Y = 884;

function grid(x0: number, y0: number, cols: number, rows: number, w: number, h: number, rack: number): SlotGeom[] {
  const out: SlotGeom[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push({ x: x0 + c * w, y: y0 + r * h, w, h, rack });
  return out;
}

export const SHOP_RACKS = [520, 700, 880];
export const SUPER_RACKS = [540, 712, 884, 1056];
export const RACK_W = 150;

export const LAYOUTS: Record<SceneKind, Layout> = {
  kiosk: {
    kind: 'kiosk',
    focus: { x: 412, y: 368, w: 862, h: 540 },
    interior: { x: 604, y: 462, w: 352, h: 238 },
    sign: { x: 618, y: 376, w: 324, h: 48 },
    limit: 5,
    door: null,
    counters: [{ x: 906, y: STREET_Y }],
    queueDir: 1,
    queueGap: 40,
    slipAt: [{ x: 904, y: 552 }],
    bay: { x: 1092, y: ROAD_Y },
    storage: { x: 1004, y: 690 },
    slots: grid(622, 482, 4, 3, 54, 66, 0),
    ps: 1.05,
    tagFont: 12,
    stopX: 184,
    roofAd: null,
    lamps: [60, 1300],
    staff: { owner: { x: 902, y: 700 }, cashier: [], consultant: [], stockkeeper: [], buyer: [] },
  },
  shop: {
    kind: 'shop',
    focus: { x: 114, y: 382, w: 1320, h: 526 },
    interior: { x: 252, y: 452, w: 976, h: 268 },
    sign: { x: 410, y: 390, w: 660, h: 46 },
    limit: 9,
    door: 292,
    counters: [{ x: 494, y: FLOOR_Y }],
    queueDir: 1,
    queueGap: 34,
    slipAt: [{ x: 364, y: 598 }],
    bay: { x: 1252, y: ROAD_Y },
    storage: { x: 1140, y: 700 },
    slots: SHOP_RACKS.flatMap((x, i) => grid(x, 470, 3, 4, 50, 56, i)),
    ps: 0.95,
    tagFont: 11,
    stopX: -112,
    roofAd: null,
    lamps: [-240, 1450],
    staff: {
      owner: { x: 440, y: 712 },
      cashier: [{ x: 440, y: 712 }, { x: 404, y: 712 }],
      consultant: [{ x: 686, y: 718 }, { x: 866, y: 718 }],
      stockkeeper: [{ x: 1104, y: 714 }, { x: 1186, y: 714 }],
      buyer: [{ x: 1146, y: 714 }],
    },
  },
  super: {
    kind: 'super',
    focus: { x: 124, y: 178, w: 1620, h: 730 },
    interior: { x: 150, y: 432, w: 1262, h: 288 },
    sign: { x: 136, y: 338, w: 1288, h: 88 },
    limit: 12,
    door: 196,
    counters: [
      { x: 364, y: FLOOR_Y },
      { x: 524, y: FLOOR_Y },
    ],
    queueDir: 1,
    queueGap: 30,
    slipAt: [
      { x: 273, y: 596 },
      { x: 433, y: 596 },
    ],
    bay: { x: 1562, y: ROAD_Y },
    storage: { x: 1320, y: 700 },
    slots: SUPER_RACKS.flatMap((x, i) => grid(x, 458, 3, 4, 50, 58, i)),
    ps: 0.95,
    tagFont: 11,
    stopX: -640,
    roofAd: { x: 760, y: 186 },
    lamps: [-310, 1730],
    staff: {
      owner: { x: 326, y: 712 },
      cashier: [{ x: 326, y: 712 }, { x: 486, y: 712 }],
      consultant: [{ x: 699, y: 718 }, { x: 1043, y: 718 }],
      stockkeeper: [{ x: 1290, y: 714 }, { x: 1372, y: 714 }],
      buyer: [{ x: 1331, y: 714 }],
    },
  },
};

/**
 * Тип здания определяется только форматом самой точки (Store.format), а не этапом всей сети.
 * Этап сети открывает категории, поставщиков и сетевые функции, но не перестраивает уже открытые магазины:
 * магазин у дома остаётся магазином и после открытия второй точки-супермаркета.
 */
export function sceneKind(st: Pick<Store, 'format'>): SceneKind {
  if (st.format === 'chain') return 'super';
  if (st.format === 'shop') return 'shop';
  return 'kiosk';
}

/** Какие товары видны на полках: первые N; если не помещаются — последний слот занимает табличка «+K». */
export function shelfPlan(assortment: string[], cap: number): { shown: string[]; more: number } {
  if (assortment.length <= cap) return { shown: assortment, more: 0 };
  const shown = assortment.slice(0, cap - 1);
  return { shown, more: assortment.length - shown.length };
}
