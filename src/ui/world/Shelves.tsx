// Полки с реальными остатками: слот на каждый товар ассортимента, 1–3 упаковки по остатку,
// призрак и красный ценник при нуле, жёлтый ценник с числом при малом остатке, значок автозаказа.
import { memo, useEffect, useRef, useState } from 'react';
import { CATEGORIES, PRODUCT_MAP } from '../../engine/catalog';
import type { GameState, Store } from '../../engine/types';
import { ProductShape } from '../components/ProductIcon';
import { ui } from '../uiStore';
import { shelfPlan, type Layout, type Pt, type SlotGeom } from './layouts';
import { activateKeys, useWorld, Zone } from './parts';
import { storeLook } from './storeLooks';

export function packsFor(qty: number): number {
  return qty >= 20 ? 3 : qty >= 6 ? 2 : qty >= 1 ? 1 : 0;
}

const OFFSETS: Record<number, number[]> = { 1: [0], 2: [-6.5, 6.5], 3: [-11, 11, 0] };

export function priceTag(k: number): string {
  if (k % 100 === 0) return `${k / 100} ₽`;
  return (k / 100).toFixed(2).replace('.', ',');
}

interface SlotProps {
  pid: string;
  qty: number;
  price: number;
  auto: boolean;
  g: SlotGeom;
  ps: number;
  font: number;
  tagText: boolean;
  onOpen: (pid: string, anchor: Pt) => void;
}

const Slot = memo(function Slot({ pid, qty, price, auto, g, ps, font, tagText, onOpen }: SlotProps) {
  const n = packsFor(qty);
  const prev = useRef(n);
  const born = useRef<number[]>([0, 0, 0]);
  const [leaving, setLeaving] = useState<{ from: number; to: number; stamp: number } | null>(null);
  const now = performance.now();
  if (prev.current !== n) {
    if (n > prev.current) for (let i = prev.current; i < n; i++) born.current[i] = now;
    // уходящие упаковки рисуются ещё ~0,4 с с анимацией исчезновения
  }
  useEffect(() => {
    const p = prev.current;
    prev.current = n;
    if (n < p) {
      setLeaving({ from: n, to: p, stamp: performance.now() });
      const t = setTimeout(() => setLeaving(null), 450);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [n]);

  const cx = g.x + g.w / 2;
  const bottom = g.y + g.h - 21;
  const pw = 24 * ps;
  const ph = 32 * ps;
  const name = PRODUCT_MAP[pid]?.name ?? pid;
  const out = qty === 0;
  const low = !out && qty < 6;
  const tagW = g.w - 8;
  const tagH = font + 4;
  const tagY = g.y + g.h - 19;
  const open = () => onOpen(pid, { x: cx, y: g.y + 2 });
  const packAt = (off: number) => `translate(${(cx + off - pw / 2).toFixed(1)} ${(bottom - ph).toFixed(1)}) scale(${ps})`;
  const order = n === 3 ? [0, 1, 2] : n === 2 ? [0, 1] : n === 1 ? [0] : [];
  const offs = OFFSETS[n] ?? [];

  return (
    <g
      className={`slot${out ? ' out' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`${name}: ${out ? 'нет в наличии' : `${qty} шт.`}, цена ${priceTag(price)}${auto ? ', автозаказ' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        open();
      }}
      onKeyDown={activateKeys(open)}
    >
      {out ? (
        <g transform={packAt(0)}>
          <g className="ghost">
            <ProductShape id={pid} />
          </g>
        </g>
      ) : (
        order.map((i) => (
          <g key={i} transform={packAt(offs[i]!)}>
            <g className={now - (born.current[i] ?? 0) < 600 ? 'w-pack-in' : undefined}>
              <ProductShape id={pid} />
            </g>
          </g>
        ))
      )}
      {leaving &&
        Array.from({ length: leaving.to - leaving.from }, (_, j) => {
          const i = leaving.from + j;
          const o = OFFSETS[leaving.to]?.[i] ?? 0;
          return (
            <g key={`out-${i}-${leaving.stamp}`} transform={packAt(o)}>
              <g className="w-pack-out">
                <ProductShape id={pid} />
              </g>
            </g>
          );
        })}
      {/* ценник */}
      <rect
        x={cx - tagW / 2}
        y={tagY}
        width={tagW}
        height={tagH}
        rx={2}
        fill={out ? '#c9483b' : low ? '#f2c14e' : '#fbf7ec'}
        stroke={out ? '#9b2a1f' : low ? '#b88a1e' : '#cbbfa6'}
        strokeWidth={1}
      />
      {tagText && (
        <text className="w-num w-tag" x={cx} y={tagY + tagH - 4} textAnchor="middle" fontSize={font} fill={out ? '#fff' : '#2a2620'}>
          {out ? 'нет' : priceTag(price)}
        </text>
      )}
      {low && (
        <g>
          <circle cx={cx + tagW / 2 - 1} cy={tagY - 1} r={font * 0.62} fill="#2a2620" />
          <text className="w-num" x={cx + tagW / 2 - 1} y={tagY - 1 + font * 0.34} textAnchor="middle" fontSize={font * 0.85} fontWeight={700} fill="#fff">
            {qty}
          </text>
        </g>
      )}
      {auto && (
        <g>
          <title>Автозаказ включён</title>
          <circle cx={cx - tagW / 2 + 1} cy={tagY - 1} r={font * 0.58} fill="#2d5d8b" stroke="#fff" strokeWidth={1} />
          <path
            d={`M${cx - tagW / 2 + 1 - font * 0.28} ${tagY - 1} a${font * 0.28} ${font * 0.28} 0 1 1 ${font * 0.12} ${font * 0.22}`}
            stroke="#fff"
            strokeWidth={1.4}
            fill="none"
            strokeLinecap="round"
          />
        </g>
      )}
      <rect className="slot-hit" x={g.x + 1} y={g.y + 1} width={g.w - 2} height={g.h - 4} rx={4} />
    </g>
  );
});

/** Полки целиком: зона (клик мимо слотов → «Товары»), каркасы стеллажей, слоты и табличка «+K». */
export function Shelves({ s, store, layout }: { s: GameState; store: Store; layout: Layout }) {
  const { tagText, openSlot } = useWorld();
  const { shown, more } = shelfPlan(store.assortment, layout.slots.length);
  const xs = layout.slots.map((g) => g.x);
  const ys = layout.slots.map((g) => g.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...layout.slots.map((g) => g.x + g.w));
  const minY = Math.min(...ys);
  const maxY = Math.max(...layout.slots.map((g) => g.y + g.h));
  const racks = [...new Set(layout.slots.map((g) => g.rack))];
  const kiosk = layout.kind === 'kiosk';
  // цвета и материал стеллажей — из визуального профиля точки
  const { p } = storeLook(store);
  const autoSet = new Set(s.rules.filter((r) => r.storeId === store.id && r.enabled).map((r) => r.productId));

  return (
    <g data-tut="shelves">
      <Zone
        label="Полки"
        hint="товары и цены"
        rect={{ x: minX - 10, y: minY - (kiosk ? 8 : 30), w: maxX - minX + 20, h: maxY - minY + (kiosk ? 14 : 50) }}
        onActivate={() => ui.go('products')}
      >
        {racks.map((r) => {
          const gs = layout.slots.filter((g) => g.rack === r);
          const x0 = Math.min(...gs.map((g) => g.x));
          const x1 = Math.max(...gs.map((g) => g.x + g.w));
          const y0 = Math.min(...gs.map((g) => g.y));
          const rows = [...new Set(gs.map((g) => g.y + g.h))];
          const firstIdx = layout.slots.indexOf(gs[0]!);
          const firstPid = shown[firstIdx];
          const cat = firstPid ? CATEGORIES[PRODUCT_MAP[firstPid]!.category].name : '';
          return (
            <g key={r}>
              {!kiosk && (
                <g>
                  <rect x={x0 - 6} y={y0 - 6} width={x1 - x0 + 12} height={718 - y0 + 6} fill={p.rack} />
                  <rect x={x0 - 8} y={y0 - 26} width={x1 - x0 + 16} height={22} rx={3} fill={p.rackHead} />
                  {cat && (
                    <text x={(x0 + x1) / 2} y={y0 - 10.5} textAnchor="middle" fontSize={12} fontWeight={700} fill="#f3ead8">
                      {cat.length > 18 ? `${cat.slice(0, 17)}…` : cat}
                    </text>
                  )}
                  <rect x={x0 - 10} y={y0 - 6} width={6} height={718 - y0 + 6} fill={p.rackPost} />
                  <rect x={x1 + 4} y={y0 - 6} width={6} height={718 - y0 + 6} fill={p.rackPost} />
                  <rect x={x0 - 10} y={702} width={x1 - x0 + 20} height={16} fill={p.rackPost} />
                  <rect x={x0 - 10} y={702} width={x1 - x0 + 20} height={16} fill="#000" opacity={0.12} />
                </g>
              )}
              {rows.map((y) => (
                <rect key={y} x={x0 - (kiosk ? 2 : 4)} y={y - 4} width={x1 - x0 + (kiosk ? 4 : 8)} height={5} fill={kiosk ? p.wood : p.rackBoard} />
              ))}
            </g>
          );
        })}
      </Zone>
      {shown.map((pid, i) => {
        const g = layout.slots[i]!;
        const qty = store.inventory[pid]?.qty ?? 0;
        return (
          <Slot
            key={pid}
            pid={pid}
            qty={qty}
            price={s.prices[pid] ?? PRODUCT_MAP[pid]?.baseRetail ?? 0}
            auto={autoSet.has(pid)}
            g={g}
            ps={layout.ps}
            font={layout.tagFont}
            tagText={tagText}
            onOpen={openSlot}
          />
        );
      })}
      {more > 0 && <MorePlate g={layout.slots[layout.slots.length - 1]!} more={more} />}
    </g>
  );
}

function MorePlate({ g, more }: { g: SlotGeom; more: number }) {
  const go = () => ui.go('products');
  return (
    <g
      className="slot"
      role="button"
      tabIndex={0}
      aria-label={`Ещё ${more} товаров в ассортименте`}
      onClick={(e) => {
        e.stopPropagation();
        go();
      }}
      onKeyDown={activateKeys(go)}
    >
      <rect x={g.x + 5} y={g.y + 10} width={g.w - 10} height={g.h - 26} rx={4} fill="#fbf7ec" stroke="#cbbfa6" />
      <text className="w-num" x={g.x + g.w / 2} y={g.y + g.h / 2 + 2} textAnchor="middle" fontSize={15} fontWeight={800} fill="#2a2620">
        +{more}
      </text>
      <rect className="slot-hit" x={g.x + 1} y={g.y + 1} width={g.w - 2} height={g.h - 4} rx={4} />
    </g>
  );
}

/** Точка у полки товара (для маршрута покупателя): x центра слота. */
export function slotPoint(layout: Layout, assortment: string[], pid: string | undefined): Pt {
  const { shown } = shelfPlan(assortment, layout.slots.length);
  const i = pid ? shown.indexOf(pid) : -1;
  const g = i >= 0 ? layout.slots[i]! : layout.slots[layout.slots.length - 1]!;
  return { x: g.x + g.w / 2, y: g.y };
}
