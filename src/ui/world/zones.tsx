// Зоны, общие для всех форматов: поставки, персонал, доска сотрудников.
import { capacityOf, stockUnits } from '../../engine/game';
import type { GameState, StaffRole, Store } from '../../engine/types';
import { ui } from '../uiStore';
import type { Layout, Pt, Rect } from './layouts';
import { StaffFigure, VanBody, Zone } from './parts';

export interface BuildingProps {
  s: GameState;
  store: Store;
  layout: Layout;
  lights: number;
  /** Полки пусты: в зоне поставок стоит фургон и зона подсвечена. */
  attn: boolean;
}

/** Заполненность склада 0..1 — от неё зависит число коробок. */
export function fillRatio(st: Store): number {
  const cap = capacityOf(st);
  return cap > 0 ? Math.min(1, stockUnits(st) / cap) : 0;
}

export function boxesFor(st: Store, max: number): number {
  const f = fillRatio(st);
  if (f <= 0) return 0;
  return Math.max(1, Math.round(f * max));
}

/**
 * Разгрузочная зона на дороге у бордюра: разметка, табличка, клик → закупка.
 * attn — полки пусты: ждёт припаркованный фургон, зона подсвечена (подсказка «нажмите на фургон»).
 */
/** Кликабельная область зоны поставок (мир): по ней же подсказка о пустых полках обходит фургон. */
export function deliveryRect(layout: Layout): Rect {
  const x0 = layout.bay.x - 128;
  return { x: x0 - 6, y: 690, w: 256 + 58, h: 222 };
}

export function DeliveryZone({ layout, attn = false }: { layout: Layout; attn?: boolean }) {
  const { bay } = layout;
  const x0 = bay.x - 128;
  const x1 = bay.x + 128;
  return (
    <Zone
      label="Поставки"
      hint="заказать товар"
      tut="delivery"
      className={attn ? 'w-attn' : ''}
      rect={deliveryRect(layout)}
      labelAt={{ x: bay.x, y: 686 }}
      onActivate={() => ui.openTrade({ tab: 'buy' })}
    >
      <g>
        {Array.from({ length: Math.floor((x1 - x0) / 24) }, (_, i) => (
          <path key={i} d={`M${x0 + i * 24} 822 l12 -10 l12 10`} stroke="#e0b347" strokeWidth={3} fill="none" opacity={0.85} />
        ))}
        <rect x={x0} y={890} width={x1 - x0} height={3} fill="#e0b347" opacity={0.7} />
        <rect x={x1 + 4} y={704} width={5} height={94} fill="#59616a" />
        <rect x={x1 - 37} y={698} width={86} height={26} rx={3} fill="#f3f1ea" stroke="#2f6a8f" strokeWidth={2} />
        <text x={x1 + 6} y={716} textAnchor="middle" fontSize={11} fontWeight={700} fill="#2f6a8f">
          РАЗГРУЗКА
        </text>
        {attn && (
          <g transform={`translate(${bay.x} ${bay.y})`}>
            <VanBody />
          </g>
        )}
      </g>
    </Zone>
  );
}

const ROLE_HINT: Record<StaffRole | 'owner', string> = {
  owner: 'владелец',
  cashier: 'кассир',
  consultant: 'консультант',
  stockkeeper: 'кладовщик',
  buyer: 'закупщик',
};

/** Фигуры сотрудников на своих местах (максимум 2 на роль); клик → «Персонал». */
export function StaffZones({ store, layout, roles }: { store: Store; layout: Layout; roles: StaffRole[] }) {
  const out: { role: StaffRole | 'owner'; i: number; at: Pt }[] = [];
  for (const role of roles) {
    const n = Math.min(2, store.staff[role] ?? 0);
    for (let i = 0; i < n; i++) {
      const at = layout.staff[role][i];
      if (at) out.push({ role, i, at });
    }
  }
  return (
    <g>
      {out.map(({ role, i, at }) => (
        <Zone
          key={`${role}-${i}`}
          label="Персонал"
          hint={ROLE_HINT[role]}
          rect={{ x: at.x - 18, y: at.y - 112, w: 38, h: role === 'cashier' ? 48 : 112 }}
          onActivate={() => ui.go('staff')}
        >
          <StaffFigure role={role} i={i} at={at} flip={role === 'stockkeeper' && i === 1} />
        </Zone>
      ))}
    </g>
  );
}

/** Кассир или (если не нанят) владелец за кассой. Рисуется до стойки кассы, чтобы стойка закрывала ноги. */
export function CashierSpots({ store, layout, count }: { store: Store; layout: Layout; count: number }) {
  const hired = Math.min(count, store.staff.cashier ?? 0);
  if (hired === 0)
    return (
      <Zone label="Персонал" hint="за кассой владелец" rect={{ x: layout.staff.owner.x - 18, y: layout.staff.owner.y - 112, w: 38, h: 48 }} onActivate={() => ui.go('staff')}>
        <StaffFigure role="owner" i={0} at={layout.staff.owner} />
      </Zone>
    );
  return <StaffZones store={store} layout={layout} roles={['cashier']} />;
}

/** Доска «Персонал» на стене: карточка на роль (4 роли в ряд), пустая — вакансия. Ширина доски прежняя. */
export function StaffBoard({ store, x, y, w }: { store: Store; x: number; y: number; w: number }) {
  const roles: { role: StaffRole; name: string }[] = [
    { role: 'cashier', name: 'Кассир' },
    { role: 'consultant', name: 'Конс.' },
    { role: 'stockkeeper', name: 'Склад' },
    { role: 'buyer', name: 'Закуп.' },
  ];
  const cw = (w - 12) / roles.length;
  const fs = Math.min(9.5, cw * 0.24);
  return (
    <Zone label="Персонал" hint="нанять сотрудников" rect={{ x: x - 4, y: y - 4, w: w + 8, h: 88 }} onActivate={() => ui.go('staff')}>
      <rect x={x} y={y} width={w} height={80} rx={4} fill="#c9a77a" stroke="#7a5a3a" strokeWidth={3} />
      <text x={x + w / 2} y={y + 17} textAnchor="middle" fontSize={12} fontWeight={800} fill="#4a3424">
        ПЕРСОНАЛ
      </text>
      {roles.map(({ role, name }, i) => {
        const n = store.staff[role] ?? 0;
        const cx = x + 6 + cw * i + cw / 2;
        return (
          <g key={role}>
            <title>{`${ROLE_HINT[role]}: ${n > 0 ? n : 'вакансия'}`}</title>
            <rect
              x={cx - cw / 2 + 1.5}
              y={y + 24}
              width={cw - 3}
              height={48}
              fill={n > 0 ? '#fbf7ec' : 'none'}
              stroke={n > 0 ? '#cbbfa6' : '#7a5a3a'}
              strokeDasharray={n > 0 ? undefined : '4 3'}
              strokeWidth={1.2}
            />
            <circle cx={cx} cy={y + 37} r={6} fill={n > 0 ? (role === 'buyer' ? '#3f5f86' : '#8a6a4a') : 'none'} stroke={n > 0 ? 'none' : '#7a5a3a'} strokeDasharray="3 2" />
            <text x={cx} y={y + 57} textAnchor="middle" fontSize={fs} fontWeight={700} fill="#4a3424">
              {name}
            </text>
            <text className="w-num" x={cx} y={y + 67} textAnchor="middle" fontSize={fs * 0.92} fill="#6b5240">
              {n > 0 ? `× ${n}` : 'вакан.'}
            </text>
          </g>
        );
      })}
    </Zone>
  );
}
