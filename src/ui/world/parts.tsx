// Общие детали сцены: кликабельные зоны, фигуры людей, фургон, коробки, остановка с рекламным щитом.
import { createContext, useContext, type KeyboardEvent, type ReactNode } from 'react';
import type { Pt, Rect } from './layouts';

export interface WorldCtxValue {
  /** масштаб подписей зон, чтобы на экране они были ~15 px */
  ls: number;
  /** показывать ли текст на ценниках (на мелком масштабе — только цвет) */
  tagText: boolean;
  winter: boolean;
  openSlot: (pid: string, anchor: Pt) => void;
}

export const WorldCtx = createContext<WorldCtxValue>({ ls: 1, tagText: true, winter: false, openSlot: () => {} });

export function useWorld(): WorldCtxValue {
  return useContext(WorldCtx);
}

export function activateKeys(fn: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      fn();
    }
  };
}

export function ZoneLabel({ x, y, text }: { x: number; y: number; text: string }) {
  const { ls } = useWorld();
  const w = text.length * 8.1 + 22;
  return (
    <g className="zone-label" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${ls.toFixed(3)})`}>
      <rect x={-w / 2} y={-28} width={w} height={26} rx={6} />
      <text x={0} y={-10} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

/** Кликабельная зона сцены: подсветка при наведении/фокусе, подпись, Enter/Space. */
export function Zone({
  label,
  hint,
  rect,
  onActivate,
  tut,
  labelAt,
  children,
  className = '',
  path,
}: {
  path?: string;
  label: string;
  hint?: string;
  rect: Rect;
  onActivate: () => void;
  tut?: string;
  labelAt?: Pt;
  children?: ReactNode;
  className?: string;
}) {
  const text = hint ? `${label}: ${hint}` : label;
  return (
    <g
      className={`zone ${className}`}
      role="button"
      tabIndex={0}
      aria-label={text}
      data-tut={tut}
      onClick={(e) => {
        e.stopPropagation();
        onActivate();
      }}
      onKeyDown={activateKeys(onActivate)}
    >
      {children}
      {path ? <path className="zone-hit" d={path} /> : <rect className="zone-hit" x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={6} />}
      <ZoneLabel x={labelAt?.x ?? rect.x + rect.w / 2} y={labelAt?.y ?? rect.y - 4} text={text} />
    </g>
  );
}

// ───── Люди ─────

export interface Look {
  coat: string;
  coatDark: string;
  pants: string;
  skin: string;
  hair: string;
  hat: string | null;
}

const COATS: [string, string][] = [
  ['#5f7389', '#4c5e71'],
  ['#8a5a44', '#714836'],
  ['#56705a', '#455b48'],
  ['#9a4a3c', '#7e3b30'],
  ['#b8955a', '#987a47'],
  ['#4e5560', '#3e444d'],
  ['#3f5f7a', '#324c62'],
  ['#7d6a55', '#665645'],
  ['#c2b49b', '#a2957e'],
];
const PANTS = ['#2f3540', '#3b3a36', '#454b57', '#2b3a4a', '#4a4038'];
const SKIN = ['#f1c9a5', '#e0b08a', '#c99572', '#f3d3b8', '#d9a57f'];
const HAIR = ['#3a2a20', '#6b4a2e', '#1f1d1b', '#a07a4a', '#8a8580'];
const HATS = ['#b4493a', '#2f4f6b', '#d1a94e', '#5a6b4f', '#6b4a3a', '#d9d4c8'];

export function lookOf(n: number, winter: boolean): Look {
  const [coat, coatDark] = COATS[n % COATS.length]!;
  return {
    coat,
    coatDark,
    pants: PANTS[(n >> 1) % PANTS.length]!,
    skin: SKIN[(n * 7) % SKIN.length]!,
    hair: HAIR[(n * 3) % HAIR.length]!,
    hat: winter || n % 4 === 0 ? HATS[(n * 5) % HATS.length]! : null,
  };
}

/**
 * Фигура человека лицом вправо, ступни в (0,0), рост ~100.
 * Классы p-bob / p-legs / p-bag переключает движок акторов напрямую в DOM.
 */
export function PersonBody({ look, apron, cap, bag = false }: { look: Look; apron?: string; cap?: string; bag?: boolean }) {
  return (
    <g>
      <ellipse cx={0} cy={0} rx={17} ry={3.6} fill="#000" opacity={0.18} />
      <g className="p-bob">
        <g className="p-legs">
          <g className="leg-b">
            <rect x={-8} y={-46} width={8} height={44} rx={3} fill={look.pants} />
            <rect x={-9} y={-6} width={12} height={6} rx={2.5} fill="#24211e" />
          </g>
          <g className="leg-a">
            <rect x={0} y={-46} width={8} height={44} rx={3} fill={look.pants} />
            <rect x={-1} y={-6} width={13} height={6} rx={2.5} fill="#2c2825" />
          </g>
        </g>
        <path d="M-12 -76 q0 -9 9 -9 h7 q9 0 9 9 l3 36 h-31 z" fill={look.coat} />
        {apron && <path d="M-3 -78 h13 l3 36 h-18 z" fill={apron} />}
        {apron && <rect x={0} y={-74} width={7} height={4} rx={1} fill="#f4efe4" />}
        <rect x={-2} y={-80} width={8} height={32} rx={4} fill={look.coatDark} />
        <circle cx={2} cy={-47} r={3.6} fill={look.skin} />
        <rect x={-3} y={-88} width={10} height={6} rx={2} fill={look.skin} />
        <circle cx={2} cy={-95} r={10.5} fill={look.skin} />
        <circle cx={8} cy={-96} r={1.3} fill="#2a2620" />
        {cap ? (
          <g>
            <path d="M-9 -99 a11 11 0 0 1 22 0 z" fill={cap} />
            <rect x={6} y={-101} width={11} height={3.5} rx={1.5} fill={cap} />
          </g>
        ) : look.hat ? (
          <g>
            <path d="M-9.5 -97 a11.5 12 0 0 1 23 0 z" fill={look.hat} />
            <rect x={-10} y={-99} width={24} height={5} rx={2.5} fill={look.hat} opacity={0.85} />
            <circle cx={2} cy={-110} r={4} fill={look.hat} />
          </g>
        ) : (
          <path d="M-9 -96 a11 11 0 0 1 21 -3 q-6 -3 -12 1 q-4 2 -9 2 z" fill={look.hair} />
        )}
        <g className="p-bag" style={bag ? undefined : { display: 'none' }}>
          <path d="M6 -50 q3 -9 8 0" stroke="#b9ae98" strokeWidth={1.6} fill="none" />
          <path d="M2 -50 h16 l-2 22 h-12 z" fill="#efe7d6" stroke="#c9bfa9" strokeWidth={1} />
          <rect x={5} y={-44} width={10} height={3} fill="#c8553d" opacity={0.8} />
        </g>
      </g>
    </g>
  );
}

export const OWNER_LOOK: Look = { coat: '#3f6b5a', coatDark: '#33574a', pants: '#2f3540', skin: '#eac3a0', hair: '#4a3626', hat: null };
const STAFF_LOOKS: Record<'cashier' | 'consultant' | 'stockkeeper' | 'buyer', Look[]> = {
  cashier: [
    { coat: '#e9e2d4', coatDark: '#d3cab8', pants: '#3b3a36', skin: '#f1c9a5', hair: '#6b4a2e', hat: null },
    { coat: '#e9e2d4', coatDark: '#d3cab8', pants: '#2f3540', skin: '#d9a57f', hair: '#1f1d1b', hat: null },
  ],
  consultant: [
    { coat: '#e9e2d4', coatDark: '#d3cab8', pants: '#454b57', skin: '#e0b08a', hair: '#3a2a20', hat: null },
    { coat: '#e9e2d4', coatDark: '#d3cab8', pants: '#3b3a36', skin: '#f3d3b8', hair: '#a07a4a', hat: null },
  ],
  stockkeeper: [
    { coat: '#5a6b4f', coatDark: '#4a5841', pants: '#2b3a4a', skin: '#c99572', hair: '#1f1d1b', hat: null },
    { coat: '#5a6b4f', coatDark: '#4a5841', pants: '#2f3540', skin: '#f1c9a5', hair: '#6b4a2e', hat: null },
  ],
  buyer: [
    { coat: '#3f5f86', coatDark: '#334e70', pants: '#2f3540', skin: '#e7bd98', hair: '#3a2a20', hat: null },
    { coat: '#3f5f86', coatDark: '#334e70', pants: '#3b3a36', skin: '#d9a57f', hair: '#1f1d1b', hat: null },
  ],
};
const APRON = '#b8652a';

export function StaffFigure({ role, i, at, flip }: { role: 'owner' | 'cashier' | 'consultant' | 'stockkeeper' | 'buyer'; i: number; at: Pt; flip?: boolean }) {
  const look = role === 'owner' ? OWNER_LOOK : STAFF_LOOKS[role][i % 2]!;
  const apron = role === 'cashier' || role === 'consultant' ? APRON : undefined;
  const cap = role === 'stockkeeper' ? '#3e4a37' : undefined;
  return (
    <g transform={`translate(${at.x} ${at.y}) scale(${flip ? -1 : 1} 1)`}>
      <g className="idle-breathe">
        <PersonBody look={look} apron={apron} cap={cap} />
        {role === 'buyer' && (
          <g>
            {/* планшет с заказом у закупщика */}
            <rect x={5} y={-72} width={13} height={17} rx={1.5} fill="#8a6a4a" />
            <rect x={6.5} y={-69} width={10} height={12.5} fill="#fbf7ec" />
            <rect x={9} y={-74} width={5} height={3} rx={1} fill="#59616a" />
            <path d="M8 -66h7 M8 -63h7 M8 -60h5" stroke="#9c9384" strokeWidth={0.9} />
          </g>
        )}
      </g>
    </g>
  );
}

// ───── Транспорт и коробки ─────

/** Фургон лицом влево, колёса на линии y = 0, длина ~240. */
export function VanBody() {
  return (
    <g>
      <ellipse cx={0} cy={2} rx={128} ry={7} fill="#000" opacity={0.22} />
      <rect x={-58} y={-124} width={178} height={104} rx={7} fill="#ebe8e1" stroke="#c4beb2" strokeWidth={1.5} />
      <path d="M-58 -96 h-30 q-8 0 -13 7 l-17 26 q-3 5 -3 11 v32 h63 z" fill="#e3dfd6" stroke="#c4beb2" strokeWidth={1.5} />
      <path d="M-62 -90 h-24 q-5 0 -8 4 l-14 22 h46 z" fill="#8fa9ba" />
      <rect x={-58} y={-64} width={178} height={10} fill="#3f6b8a" />
      <rect x={-120} y={-64} width={62} height={10} fill="#3f6b8a" />
      <text x={32} y={-80} textAnchor="middle" fontSize={17} fontWeight={800} fill="#3f6b8a" letterSpacing="0.06em">
        ДОСТАВКА
      </text>
      <rect x={-124} y={-30} width={22} height={9} rx={3} fill="#9c968b" />
      <rect x={-120} y={-48} width={7} height={6} rx={2} fill="#f6e3a8" />
      <rect x={112} y={-42} width={8} height={10} rx={2} fill="#c8553d" />
      <line x1={-68} y1={-48} x2={-58} y2={-48} stroke="#9c968b" strokeWidth={2} />
      {[-82, 74].map((x) => (
        <g key={x}>
          <circle cx={x} cy={-17} r={18} fill="#2a2826" />
          <circle cx={x} cy={-17} r={7} fill="#a8a39a" />
        </g>
      ))}
    </g>
  );
}

export function BoxBody() {
  return (
    <g>
      <rect x={-13} y={-21} width={26} height={21} rx={1.5} fill="#c8955a" stroke="#9c6d3c" strokeWidth={1} />
      <rect x={-2.5} y={-21} width={5} height={21} fill="#e1c48f" opacity={0.8} />
    </g>
  );
}

/** Штабель коробок: n коробок, по cols в ряд, нижний ряд стоит на y. */
export function BoxStack({ n, x, y, cols, size = 34 }: { n: number; x: number; y: number; cols: number; size?: number }) {
  const items: Pt[] = [];
  let row = 0;
  let left = n;
  let perRow = cols;
  while (left > 0 && perRow > 0) {
    const cnt = Math.min(left, perRow);
    const off = ((cols - perRow) * size) / 2;
    for (let i = 0; i < cnt; i++) items.push({ x: x + off + i * size, y: y - (row + 1) * size * 0.82 });
    left -= cnt;
    row++;
    perRow = Math.max(1, perRow - 1);
    if (row > 6) break;
  }
  return (
    <g>
      {items.map((p, i) => (
        <g key={i}>
          <rect x={p.x} y={p.y} width={size - 2} height={size * 0.82} rx={1.5} fill={i % 3 === 1 ? '#bd8a52' : '#c8955a'} stroke="#94683a" strokeWidth={1} />
          <rect x={p.x + size / 2 - 3.5} y={p.y} width={5} height={size * 0.82} fill="#e1c48f" opacity={0.7} />
        </g>
      ))}
    </g>
  );
}

// ───── Остановка «Ул. Ленина» и рекламные щиты ─────

interface AdProps {
  adActive: boolean;
  adUntil: number;
  onAd: () => void;
}

const adHint = (active: boolean, until: number) => (active ? `акция до дня ${until}` : 'запустить рекламу');

export function BusStop({ x, adActive, adUntil, onAd, ad = true }: AdProps & { x: number; ad?: boolean }) {
  const ax = x + 238;
  return (
    <g>
      {/* знак остановки */}
      <rect x={x - 12} y={470} width={5} height={328} fill="#59616a" />
      <circle cx={x - 9.5} cy={470} r={17} fill="#f3f1ea" stroke="#2f6a8f" strokeWidth={4} />
      <text x={x - 9.5} y={476} textAnchor="middle" fontSize={17} fontWeight={800} fill="#2f6a8f">
        А
      </text>
      <rect x={x - 62} y={494} width={106} height={26} rx={3} fill="#2f6a8f" />
      <text x={x - 9} y={512} textAnchor="middle" fontSize={14} fontWeight={700} fill="#fff">
        Ул. Ленина
      </text>
      {/* павильон */}
      <rect x={x + 14} y={520} width={6} height={278} fill="#4b5d6a" />
      <rect x={x + 212} y={520} width={6} height={278} fill="#4b5d6a" />
      <rect x={x + 22} y={536} width={188} height={196} fill="#cfe0e6" opacity={0.32} stroke="#8aa0aa" strokeWidth={2} />
      <path d={`M${x + 4} 510 h224 l-6 16 h-212 z`} fill="#4b5d6a" />
      <rect x={x + 40} y={722} width={152} height={9} rx={2} fill="#8a6a4a" />
      <rect x={x + 52} y={731} width={5} height={30} fill="#59616a" />
      <rect x={x + 176} y={731} width={5} height={30} fill="#59616a" />
      {/* рекламный щит */}
      {ad && (
        <Zone label="Реклама" hint={adHint(adActive, adUntil)} rect={{ x: ax - 6, y: 540, w: 104, h: 230 }} onActivate={onAd}>
          <rect x={ax + 14} y={712} width={6} height={86} fill="#3e4a52" />
          <rect x={ax + 72} y={712} width={6} height={86} fill="#3e4a52" />
          <rect x={ax} y={546} width={92} height={170} rx={4} fill="#3e4a52" />
          {adActive ? (
            <g>
              <rect x={ax + 6} y={552} width={80} height={158} rx={2} fill="#f2c14e" />
              <rect x={ax + 6} y={552} width={80} height={36} fill="#c8553d" />
              <text x={ax + 46} y={577} textAnchor="middle" fontSize={19} fontWeight={800} fill="#fff6e4">
                АКЦИЯ
              </text>
              <text x={ax + 46} y={612} textAnchor="middle" fontSize={12} fontWeight={700} fill="#5a3a1a">
                Копеечка
              </text>
              <CartMark x={ax + 30} y={618} />
              <rect x={ax + 12} y={664} width={68} height={34} rx={3} fill="#fff6e4" />
              <text x={ax + 46} y={678} textAnchor="middle" fontSize={10} fill="#5a3a1a">
                до дня
              </text>
              <text x={ax + 46} y={693} textAnchor="middle" fontSize={13} fontWeight={800} fill="#5a3a1a" className="w-num">
                {adUntil}
              </text>
            </g>
          ) : (
            <g>
              <rect x={ax + 6} y={552} width={80} height={158} rx={2} fill="#e4ddd0" />
              <text textAnchor="middle" fontSize={12} fill="#80786b">
                <tspan x={ax + 46} y={616}>
                  Место
                </tspan>
                <tspan x={ax + 46} y={632}>
                  для
                </tspan>
                <tspan x={ax + 46} y={648}>
                  рекламы
                </tspan>
              </text>
            </g>
          )}
        </Zone>
      )}
    </g>
  );
}

function CartMark({ x, y, color = '#8a2f1f' }: { x: number; y: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 2h5l4 20h18l4 -14h-24" />
      <circle cx={12} cy={28} r={2} fill={color} />
      <circle cx={24} cy={28} r={2} fill={color} />
    </g>
  );
}

/** Щит на крыше (супермаркет): та же зона «Реклама», но в кадре при любой ширине экрана. */
export function RoofAd({ x, y, w, h, roofY, adActive, adUntil, onAd }: AdProps & { x: number; y: number; w: number; h: number; roofY: number }) {
  const cx = x + w / 2;
  return (
    <Zone label="Реклама" hint={adHint(adActive, adUntil)} rect={{ x: x - 6, y: y - 6, w: w + 12, h: roofY - y + 6 }} onActivate={onAd}>
      {[x + 40, x + w - 46].map((lx) => (
        <g key={lx}>
          <rect x={lx} y={y + h} width={6} height={roofY - y - h} fill="#4a545c" />
          <path d={`M${lx + 3} ${y + h + 4} L${lx + 24} ${roofY}`} stroke="#4a545c" strokeWidth={3} />
        </g>
      ))}
      <rect x={x} y={y} width={w} height={h} rx={4} fill="#3e4a52" />
      {adActive ? (
        <g>
          <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx={2} fill="#f2c14e" />
          <rect x={x + 6} y={y + 6} width={112} height={h - 12} fill="#c8553d" />
          <text x={x + 62} y={y + h / 2 + 7} textAnchor="middle" fontSize={21} fontWeight={800} fill="#fff6e4">
            АКЦИЯ
          </text>
          <CartMark x={x + 132} y={y + h / 2 - 16} />
          <text x={x + 222} y={y + 36} textAnchor="middle" fontSize={13} fontWeight={700} fill="#5a3a1a">
            Копеечка
          </text>
          <text x={x + 222} y={y + 64} textAnchor="middle" fontSize={14} fontWeight={800} fill="#5a3a1a" className="w-num">
            {`до дня ${adUntil}`}
          </text>
        </g>
      ) : (
        <g>
          <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx={2} fill="#e4ddd0" />
          <text x={cx} y={y + h / 2 + 6} textAnchor="middle" fontSize={17} fill="#80786b">
            Место для рекламы
          </text>
        </g>
      )}
    </Zone>
  );
}
