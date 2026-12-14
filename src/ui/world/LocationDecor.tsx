// Уличное окружение точки по локации (Store.locationId): метро, ТЦ, спальный район, Академгородок,
// набережная или остановка на Ленина. Рисуется до здания и акторов: во дворе справа от здания
// (над зоной поставок), по краям тротуара за остановкой/фонарями и на ближнем тротуаре за дорогой.
// Ничего не перекрывает: здание, кассы, вход, остановку, зону поставок и пол y≈720–770 по которому идут люди.
import type { ReactNode } from 'react';
import { X0, X1 } from './Backdrop';
import type { Layout } from './layouts';
import { useWorld } from './parts';
import { DECOR_SPOTS, decorKind, type DecorKind } from './storeLooks';

const IRON = '#2f3338';
const POST = '#59616a';
const WOOD = '#9c7350';
const SNOW = '#f5f7f8';

/** Основание декора во дворе: чуть выше зоны поставок (она начинается с y = 690). */
const YARD_Y = 688;
/** Задний край тротуара: фигуры прохожих (y 762–774) рисуются поверх. */
const WALK_Y = 726;
/** Ближний тротуар за дорогой (y 919–983). */
const NEAR_Y = 976;

interface DecorCtx {
  winter: boolean;
  lights: number;
}

// ───── Мелкие детали ─────

function Bench({ winter }: { winter: boolean }) {
  return (
    <g>
      <ellipse cx={0} cy={1} rx={50} ry={3} fill="#000" opacity={0.12} />
      <rect x={-42} y={-24} width={5} height={24} fill="#3e434a" />
      <rect x={37} y={-24} width={5} height={24} fill="#3e434a" />
      <rect x={-41} y={-48} width={4} height={26} fill="#3e434a" />
      <rect x={37} y={-48} width={4} height={26} fill="#3e434a" />
      <rect x={-48} y={-28} width={96} height={6} rx={1.5} fill={WOOD} />
      <rect x={-48} y={-38} width={96} height={5} rx={1.5} fill={WOOD} />
      <rect x={-48} y={-47} width={96} height={5} rx={1.5} fill={WOOD} />
      {winter && <rect x={-48} y={-31} width={96} height={4} rx={2} fill={SNOW} />}
    </g>
  );
}

function Urn() {
  return (
    <g>
      <path d="M-10 -30 H10 L7 0 H-7 Z" fill="#4e5560" />
      <rect x={-12} y={-33} width={24} height={4} rx={1.5} fill="#3e444d" />
    </g>
  );
}

/** Фонарь-шар (или тройной) — набережная. */
function GlobeLamp({ h, triple, lights }: { h: number; triple?: boolean; lights: number }) {
  const on = lights > 0.05;
  const globe = on ? '#fff3c8' : '#eef0ee';
  const heads = triple ? [-22, 0, 22] : [0];
  return (
    <g>
      <rect x={-7} y={-12} width={14} height={12} rx={2} fill={IRON} />
      <rect x={-2.5} y={-h} width={5} height={h - 10} fill={IRON} />
      {triple && <path d={`M-22 ${-h + 4} Q0 ${-h - 8} 22 ${-h + 4}`} stroke={IRON} strokeWidth={3} fill="none" />}
      {heads.map((dx) => (
        <g key={dx}>
          <rect x={dx - 3} y={-h - (dx ? 2 : 8)} width={6} height={6} fill={IRON} />
          <circle cx={dx} cy={-h - (dx ? 12 : 18)} r={10} fill={globe} stroke="#c9cfd2" strokeWidth={1} />
          {on && <circle cx={dx} cy={-h - (dx ? 12 : 18)} r={26} fill="#ffe2a0" opacity={0.28 * lights} className="lamp-glow" />}
        </g>
      ))}
    </g>
  );
}

/** Чугунная решётка набережной от x0 до x1 (основание y = 0). */
function Railing({ x0, x1, h = 40 }: { x0: number; x1: number; h?: number }) {
  const n = Math.max(1, Math.round((x1 - x0) / 44));
  const step = (x1 - x0) / n;
  return (
    <g>
      <rect x={x0} y={-h} width={x1 - x0} height={4} fill={IRON} />
      <rect x={x0} y={-8} width={x1 - x0} height={3} fill={IRON} />
      {Array.from({ length: n + 1 }, (_, i) => (
        <rect key={`p${i}`} x={x0 + i * step - 2.5} y={-h - 4} width={5} height={h + 4} fill={IRON} />
      ))}
      {Array.from({ length: n }, (_, i) => (
        <circle key={`c${i}`} cx={x0 + (i + 0.5) * step} cy={-h / 2 - 4} r={Math.min(9, h / 4)} fill="none" stroke={IRON} strokeWidth={2} />
      ))}
    </g>
  );
}

function Pine({ h, winter }: { h: number; winter: boolean }) {
  return (
    <g>
      <rect x={-4} y={-h} width={8} height={h} fill="#8a5a3a" />
      <g fill="#3f5f45">
        <ellipse cx={-18} cy={-h + 28} rx={30} ry={20} />
        <ellipse cx={20} cy={-h + 40} rx={28} ry={18} />
        <ellipse cx={0} cy={-h + 6} rx={26} ry={18} fill="#4f7052" />
        <ellipse cx={-6} cy={-h + 58} rx={22} ry={13} fill="#4f7052" />
      </g>
      {winter && (
        <g fill={SNOW}>
          <ellipse cx={-18} cy={-h + 14} rx={20} ry={5} />
          <ellipse cx={20} cy={-h + 27} rx={18} ry={5} />
          <ellipse cx={0} cy={-h - 7} rx={16} ry={5} />
        </g>
      )}
    </g>
  );
}

function Flag({ x, h, color }: { x: number; h: number; color: string }) {
  return (
    <g>
      <rect x={x - 2} y={-h} width={4} height={h} fill={POST} />
      <circle cx={x} cy={-h - 3} r={3.5} fill="#c9c3b6" />
      <path d={`M${x + 2} ${-h + 6} h30 v84 l-15 -10 l-15 10 z`} fill={color} />
      <rect x={x + 2} y={-h + 6} width={30} height={4} fill="#fff" opacity={0.2} />
    </g>
  );
}

// ───── Во дворе (основание 0, ширина ≈ 200, по центру 0) ─────

function PressKiosk() {
  const mags = ['#c8553d', '#e0b347', '#2f6a8f', '#7a9a62', '#b06a8a', '#e9dfcd'];
  return (
    <g>
      <rect x={-60} y={-118} width={120} height={118} fill="#5b7d93" />
      <path d="M-68 -118 H68 L62 -132 H-62 Z" fill="#2f4a5e" />
      <rect x={-58} y={-116} width={116} height={16} fill="#f3f1ea" />
      <text x={0} y={-104} textAnchor="middle" fontSize={11} fontWeight={800} fill="#2f4a5e" letterSpacing="0.14em">
        ПЕЧАТЬ
      </text>
      <rect x={-52} y={-96} width={104} height={54} fill="#cfe0e6" opacity={0.85} />
      {mags.map((c, i) => (
        <g key={i}>
          <rect x={-48 + i * 17} y={-92} width={14} height={20} fill={c} />
          <rect x={-48 + i * 17} y={-68} width={14} height={20} fill={mags[(i + 3) % mags.length]} />
        </g>
      ))}
      <rect x={-56} y={-44} width={112} height={6} fill="#a77a4a" />
      <rect x={-60} y={-38} width={120} height={38} fill="#4b6b80" />
      <rect x={-52} y={-30} width={104} height={22} fill="#fff" opacity={0.08} />
      <g transform="translate(84 0)">
        <Urn />
      </g>
    </g>
  );
}

function MetroPavilion({ lights }: { lights: number }) {
  return (
    <g>
      <rect x={-84} y={-100} width={168} height={100} fill="#cfe0e6" opacity={0.5} />
      <path d="M-70 -6 h18 v-12 h18 v-12 h18 v-12 h18 v-12" stroke="#7f878e" strokeWidth={3} fill="none" />
      <path d="M-74 -20 L10 -76" stroke="#59616a" strokeWidth={2} />
      <g fill={POST}>
        {[-84, -42, 0, 42, 81].map((x) => (
          <rect key={x} x={x} y={-100} width={3} height={100} />
        ))}
      </g>
      <rect x={-92} y={-116} width={184} height={16} fill="#3d4850" />
      <text x={0} y={-104} textAnchor="middle" fontSize={10.5} fontWeight={800} fill="#f3f1ea" letterSpacing="0.3em">
        МЕТРО
      </text>
      <rect x={-2} y={-150} width={4} height={34} fill={POST} />
      <circle cx={0} cy={-162} r={17} fill="#f3f1ea" stroke="#c0392b" strokeWidth={3} />
      <text x={0} y={-155} textAnchor="middle" fontSize={20} fontWeight={800} fill="#c0392b">
        М
      </text>
      {lights > 0.05 && <circle cx={0} cy={-162} r={30} fill="#ffe2a0" opacity={0.25 * lights} className="lamp-glow" />}
    </g>
  );
}

function MallFlags() {
  return (
    <g>
      <Flag x={-82} h={196} color="#c8553d" />
      <Flag x={-16} h={210} color="#e0b347" />
      <Flag x={50} h={196} color="#2f6a8f" />
      <rect x={-66} y={-46} width={132} height={46} rx={3} fill="#3a3f47" />
      <rect x={-66} y={-46} width={132} height={4} fill="#e0b347" />
      <text x={0} y={-24} textAnchor="middle" fontSize={12.5} fontWeight={800} fill="#f0c35a">
        ТЦ «ГАЛЕРЕЯ»
      </text>
      <text x={0} y={-10} textAnchor="middle" fontSize={8.5} fill="#cfd3d6" className="w-num">
        10:00–22:00
      </text>
    </g>
  );
}

function Playground({ winter }: { winter: boolean }) {
  return (
    <g>
      {/* качели */}
      <rect x={-100} y={-92} width={5} height={92} fill="#2f6a8f" />
      <rect x={-34} y={-92} width={5} height={92} fill="#2f6a8f" />
      <rect x={-104} y={-96} width={78} height={6} rx={2} fill="#2f6a8f" />
      <g stroke="#59616a" strokeWidth={1.5}>
        <line x1={-84} y1={-90} x2={-84} y2={-30} />
        <line x1={-62} y1={-90} x2={-62} y2={-30} />
        <line x1={-56} y1={-90} x2={-56} y2={-30} />
        <line x1={-46} y1={-90} x2={-46} y2={-30} />
      </g>
      <rect x={-88} y={-31} width={30} height={5} rx={2} fill="#e0b347" />
      <rect x={-60} y={-31} width={18} height={5} rx={2} fill="#c8553d" />
      {/* песочница */}
      <rect x={-22} y={-12} width={40} height={12} fill={winter ? SNOW : '#e3cf97'} />
      <rect x={-24} y={-14} width={44} height={4} fill="#a77a4a" />
      <rect x={-24} y={-4} width={44} height={4} fill="#a77a4a" />
      {/* горка */}
      <g stroke="#c8553d" strokeWidth={3}>
        <line x1={28} y1={0} x2={28} y2={-66} />
        <line x1={42} y1={0} x2={42} y2={-66} />
      </g>
      <g stroke="#c8553d" strokeWidth={2}>
        {[-12, -24, -36, -48].map((y) => (
          <line key={y} x1={28} y1={y} x2={42} y2={y} />
        ))}
      </g>
      <rect x={26} y={-68} width={30} height={6} fill="#e0b347" />
      <path d="M56 -64 Q70 -58 78 -30 Q84 -6 100 -4" stroke="#7a9a62" strokeWidth={8} fill="none" strokeLinecap="round" />
      {winter && <path d="M56 -68 Q70 -62 78 -34" stroke={SNOW} strokeWidth={3} fill="none" strokeLinecap="round" />}
    </g>
  );
}

function BikeIcon({ x, y, color, s = 1 }: { x: number; y: number; color: string; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
      <circle cx={-22} cy={-14} r={14} />
      <circle cx={22} cy={-14} r={14} />
      <path d="M-22 -14 L-6 -40 H16 L22 -14 M-6 -40 L2 -14 L16 -40 M-10 -46 H-2 M16 -40 L14 -50 H22" />
    </g>
  );
}

function BikeRack() {
  return (
    <g>
      <path d="M-96 0 V-24 Q-96 -32 -86 -32 Q-76 -32 -76 -24 V0 M-60 0 V-24 Q-60 -32 -50 -32 Q-40 -32 -40 -24 V0 M-24 0 V-24 Q-24 -32 -14 -32 Q-4 -32 -4 -24 V0 M12 0 V-24 Q12 -32 22 -32 Q32 -32 32 -24 V0"
        stroke="#7f878e"
        strokeWidth={3.5}
        fill="none"
      />
      <BikeIcon x={-70} y={0} color="#2f6a8f" />
      <BikeIcon x={-12} y={0} color="#c8553d" s={0.95} />
      <rect x={76} y={-96} width={4} height={96} fill={POST} />
      <rect x={60} y={-120} width={36} height={36} rx={4} fill="#2f6a8f" />
      <BikeIcon x={78} y={-91} color="#fff" s={0.5} />
    </g>
  );
}

function Promenade({ lights, winter }: { lights: number; winter: boolean }) {
  return (
    <g>
      <Railing x0={-108} x1={108} />
      <g transform="translate(-104 0)">
        <GlobeLamp h={136} lights={lights} />
      </g>
      <g transform="translate(104 0)">
        <GlobeLamp h={136} lights={lights} />
      </g>
      <g transform="translate(0 -3)">
        <Bench winter={winter} />
      </g>
    </g>
  );
}

function YardDecor({ kind, c }: { kind: DecorKind; c: DecorCtx }) {
  switch (kind) {
    case 'metro':
      return <MetroPavilion lights={c.lights} />;
    case 'mall':
      return <MallFlags />;
    case 'sleep':
      return <Playground winter={c.winter} />;
    case 'campus':
      return <BikeRack />;
    case 'river':
      return <Promenade lights={c.lights} winter={c.winter} />;
    default:
      return <PressKiosk />;
  }
}

// ───── Края тротуара: dir = 1 — вправо от x, -1 — влево ─────

function PosterStand() {
  return (
    <g>
      <rect x={-34} y={-110} width={5} height={110} fill={POST} />
      <rect x={29} y={-110} width={5} height={110} fill={POST} />
      <rect x={-40} y={-128} width={80} height={96} rx={3} fill="#3e4a52" />
      <rect x={-34} y={-122} width={34} height={46} fill="#e9dfcd" />
      <rect x={-34} y={-122} width={34} height={12} fill="#c8553d" />
      <rect x={2} y={-122} width={32} height={84} fill="#f2c14e" opacity={0.9} />
      <rect x={-34} y={-72} width={34} height={34} fill="#cfe0e6" />
      <text x={0} y={-132} textAnchor="middle" fontSize={10} fontWeight={800} fill="#3e4a52" letterSpacing="0.12em">
        АФИША
      </text>
    </g>
  );
}

function MetroPylon({ lights }: { lights: number }) {
  return (
    <g>
      <rect x={-3} y={-172} width={6} height={172} fill={POST} />
      <rect x={-22} y={-218} width={44} height={50} rx={4} fill="#f3f1ea" stroke={POST} strokeWidth={2} />
      <text x={0} y={-181} textAnchor="middle" fontSize={34} fontWeight={800} fill="#c0392b">
        М
      </text>
      <rect x={-48} y={-160} width={96} height={22} rx={3} fill="#2f6a8f" />
      <text x={0} y={-145} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">
        пл. Маркса
      </text>
      {lights > 0.05 && <rect x={-22} y={-218} width={44} height={50} rx={4} fill="#ffe2a0" opacity={0.22 * lights} className="lamp-glow" />}
    </g>
  );
}

function MetroMap() {
  return (
    <g>
      <rect x={-46} y={-96} width={5} height={96} fill={POST} />
      <rect x={41} y={-96} width={5} height={96} fill={POST} />
      <rect x={-54} y={-132} width={108} height={70} rx={3} fill="#f3f1ea" stroke={POST} strokeWidth={2} />
      <text x={0} y={-119} textAnchor="middle" fontSize={8.5} fontWeight={800} fill="#3d4850">
        СХЕМА МЕТРО
      </text>
      <path d="M-44 -96 H40" stroke="#c0392b" strokeWidth={4} />
      <path d="M-20 -110 V-82 Q-20 -74 -10 -74 H40" stroke="#3f8f5a" strokeWidth={4} fill="none" />
      <g fill="#fff" stroke="#3d4850" strokeWidth={1.2}>
        {[-36, -20, 0, 22].map((x) => (
          <circle key={x} cx={x} cy={-96} r={3} />
        ))}
        <circle cx={14} cy={-74} r={3} />
      </g>
    </g>
  );
}

function PromoTotem({ title, big, color }: { title: string; big: string; color: string }) {
  return (
    <g>
      <rect x={-26} y={-6} width={52} height={6} fill="#3a3f47" />
      <rect x={-22} y={-160} width={44} height={156} rx={6} fill="#3a3f47" />
      <rect x={-17} y={-154} width={34} height={124} rx={2} fill="#f2e6c8" />
      <rect x={-17} y={-154} width={34} height={26} fill={color} />
      <text x={0} y={-137} textAnchor="middle" fontSize={7.5} fontWeight={800} fill="#fff6e4">
        {title}
      </text>
      <text x={0} y={-96} textAnchor="middle" fontSize={12} fontWeight={800} fill="#5a3a1a" className="w-num">
        {big}
      </text>
      <rect x={-11} y={-80} width={22} height={34} rx={3} fill={color} opacity={0.35} />
    </g>
  );
}

function Planter({ winter }: { winter: boolean }) {
  return (
    <g>
      <rect x={-24} y={-24} width={48} height={24} rx={2} fill="#5a6068" />
      <rect x={-26} y={-27} width={52} height={5} rx={1.5} fill="#6f777e" />
      <path d="M0 -92 L18 -26 H-18 Z" fill="#3f5f45" />
      <path d="M0 -92 L10 -50 H-6 Z" fill="#4f7052" />
      {winter && <path d="M0 -92 L7 -66 Q0 -62 -7 -66 Z" fill={SNOW} />}
    </g>
  );
}

function TireBed({ winter }: { winter: boolean }) {
  const colors = ['#f3f1ea', '#2f6a8f', '#e0b347'];
  return (
    <g>
      {colors.map((c, i) => (
        <g key={i} transform={`translate(${(i - 1) * 40} 0)`}>
          <ellipse cx={0} cy={-10} rx={19} ry={10} fill={c} stroke="#3e434a" strokeWidth={1.2} />
          <ellipse cx={0} cy={-12} rx={11} ry={5} fill={winter ? SNOW : '#6b5240'} />
          {!winter && (
            <g>
              <circle cx={-5} cy={-16} r={3} fill="#c8553d" />
              <circle cx={3} cy={-18} r={3} fill="#f2c14e" />
              <circle cx={6} cy={-14} r={2.6} fill="#b06a8a" />
              <path d="M-5 -13 v-3 M3 -15 v-3" stroke="#5a7a4a" strokeWidth={1.5} />
            </g>
          )}
        </g>
      ))}
    </g>
  );
}

function FlowerBed({ winter }: { winter: boolean }) {
  return (
    <g>
      <ellipse cx={0} cy={-6} rx={44} ry={9} fill={winter ? SNOW : '#6b5240'} stroke="#a8a39a" strokeWidth={3} />
      {!winter &&
        [-30, -18, -6, 6, 18, 30].map((x, i) => (
          <g key={x}>
            <path d={`M${x} -8 v-10`} stroke="#5a7a4a" strokeWidth={2} />
            <circle cx={x} cy={-20} r={4} fill={['#c8553d', '#f2c14e', '#e9dfcd', '#b06a8a'][i % 4]} />
          </g>
        ))}
    </g>
  );
}

function NoticeBoard() {
  const papers: [number, number, number][] = [
    [-40, -112, -3],
    [-8, -114, 2],
    [22, -110, -2],
    [-30, -80, 3],
    [8, -82, -1],
  ];
  return (
    <g>
      <rect x={-50} y={-70} width={5} height={70} fill="#6b5240" />
      <rect x={45} y={-70} width={5} height={70} fill="#6b5240" />
      <rect x={-58} y={-134} width={116} height={76} rx={3} fill="#3e5b4a" stroke="#6b5240" strokeWidth={4} />
      <text x={0} y={-124} textAnchor="middle" fontSize={8} fontWeight={800} fill="#e9dfcd" letterSpacing="0.1em">
        ОБЪЯВЛЕНИЯ
      </text>
      {papers.map(([x, y, r], i) => (
        <g key={i} transform={`rotate(${r} ${x + 12} ${y + 12})`}>
          <rect x={x} y={y} width={24} height={26} fill="#fbf7ec" />
          <rect x={x + 3} y={y + 4} width={18} height={2} fill="#9c9384" />
          <rect x={x + 3} y={y + 9} width={14} height={2} fill="#9c9384" />
          <path d={`M${x + 2} ${y + 20} v6 M${x + 7} ${y + 20} v6 M${x + 12} ${y + 20} v6 M${x + 17} ${y + 20} v6 M${x + 22} ${y + 20} v6`} stroke="#c9bfa9" strokeWidth={1} />
        </g>
      ))}
    </g>
  );
}

function PointerSign({ text, color = '#2f6a8f' }: { text: string; color?: string }) {
  const w = text.length * 7 + 26;
  return (
    <g>
      <rect x={-3} y={-150} width={6} height={150} fill={POST} />
      <path d={`M${-w} -150 h${w - 6} v26 h${-(w - 6)} l-12 -13 z`} fill={color} />
      <text x={-w / 2 - 6} y={-132} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">
        {text}
      </text>
    </g>
  );
}

function LifeBuoy() {
  return (
    <g>
      <rect x={-3} y={-110} width={6} height={110} fill={POST} />
      <rect x={-26} y={-146} width={52} height={56} rx={3} fill="#e9dfcd" stroke={POST} strokeWidth={2} />
      <circle cx={0} cy={-118} r={18} fill="none" stroke="#d9702c" strokeWidth={9} />
      <circle cx={0} cy={-118} r={18} fill="none" stroke="#f3f1ea" strokeWidth={9} strokeDasharray="14.1 14.1" />
    </g>
  );
}

function SideDecor({ kind, c, side }: { kind: DecorKind; c: DecorCtx; side: 'left' | 'right' }) {
  const at = (x: number, node: ReactNode) => (
    <g key={x} transform={`translate(${side === 'right' ? x : -x} 0)`}>
      {node}
    </g>
  );
  const { winter, lights } = c;
  const items: ReactNode[] = [];
  switch (kind) {
    case 'metro':
      if (side === 'right') items.push(at(52, <MetroPylon lights={lights} />), at(150, <Bench winter={winter} />));
      else items.push(at(60, <MetroMap />), at(140, <Urn />));
      break;
    case 'mall':
      if (side === 'right') items.push(at(30, <PromoTotem title="СКИДКИ" big="−30%" color="#c8553d" />), at(96, <Planter winter={winter} />), at(160, <PromoTotem title="КИНО" big="3 эт." color="#2f6a8f" />));
      else items.push(at(20, <PointerSign text="ТЦ «Галерея»" color="#3a3f47" />), at(150, <Planter winter={winter} />));
      break;
    case 'sleep':
      if (side === 'right') items.push(at(56, <Bench winter={winter} />), at(160, <FlowerBed winter={winter} />), at(224, <Urn />));
      else items.push(at(70, <TireBed winter={winter} />), at(170, <Bench winter={winter} />));
      break;
    case 'campus':
      if (side === 'right') items.push(at(62, <NoticeBoard />), at(170, <Bench winter={winter} />));
      else items.push(at(16, <PointerSign text="Академгородок" color="#3f7f5a" />), at(184, <Pine h={250} winter={winter} />), at(262, <Pine h={210} winter={winter} />));
      break;
    case 'river':
      if (side === 'right') items.push(at(40, <GlobeLamp h={170} triple lights={lights} />), at(130, <Bench winter={winter} />), at(230, <GlobeLamp h={170} triple lights={lights} />));
      else items.push(at(40, <LifeBuoy />), at(120, <GlobeLamp h={170} lights={lights} />), at(210, <Bench winter={winter} />));
      break;
    default:
      if (side === 'right') items.push(at(56, <Bench winter={winter} />), at(118, <Urn />));
      else items.push(at(50, <PosterStand />), at(122, <Urn />));
  }
  return <g>{items}</g>;
}

// ───── Ближний тротуар за дорогой ─────

function NearDecor({ kind, x0, x1, winter }: { kind: DecorKind; x0: number; x1: number; winter: boolean }) {
  const xs = (step: number) => Array.from({ length: Math.max(0, Math.floor((x1 - x0) / step) + 1) }, (_, i) => x0 + i * step);
  if (kind === 'river')
    return (
      <g>
        <defs>
          <linearGradient id="w-river-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={winter ? '#e3eaed' : '#6f8f9c'} />
            <stop offset="0.25" stopColor={winter ? '#d5dfe3' : '#4f6f7e'} />
            <stop offset="1" stopColor={winter ? '#c9d4d9' : '#3a5563'} />
          </linearGradient>
        </defs>
        <rect x={X0} y={983} width={X1 - X0} height={2300} fill="url(#w-river-water)" />
        <g stroke={winter ? '#f5f7f8' : '#a9c3cc'} strokeWidth={2} opacity={0.6} strokeLinecap="round">
          {Array.from({ length: 60 }, (_, i) => X0 + i * 150 + ((i * 37) % 70)).map((x, i) => (
            <line key={i} x1={x} y1={1004 + (i % 4) * 14} x2={x + 40 + (i % 3) * 12} y2={1004 + (i % 4) * 14} />
          ))}
        </g>
        <rect x={X0} y={950} width={X1 - X0} height={33} fill="#8d8679" />
        <rect x={X0} y={946} width={X1 - X0} height={7} fill="#a39b8d" />
        <g fill="#000" opacity={0.12}>
          {Array.from({ length: Math.ceil((X1 - X0) / 120) }, (_, i) => (
            <rect key={i} x={X0 + i * 120} y={953} width={2} height={30} />
          ))}
        </g>
        {winter && <rect x={X0} y={943} width={X1 - X0} height={5} rx={2} fill={SNOW} />}
        <g transform="translate(0 946)">
          <Railing x0={x0} x1={x1} h={26} />
        </g>
      </g>
    );
  if (kind === 'metro')
    return (
      <g>
        <rect x={x0} y={928} width={x1 - x0} height={6} fill="#e0b347" opacity={0.75} />
        {xs(110).map((x) => (
          <g key={x}>
            <rect x={x - 4} y={NEAR_Y - 34} width={8} height={34} rx={3} fill="#4e5560" />
            <rect x={x - 4} y={NEAR_Y - 28} width={8} height={4} fill="#e9dfcd" />
          </g>
        ))}
      </g>
    );
  if (kind === 'mall')
    return (
      <g>
        {xs(300).map((x) => (
          <g key={x} transform={`translate(${x} ${NEAR_Y}) scale(0.55)`}>
            <Planter winter={winter} />
          </g>
        ))}
      </g>
    );
  if (kind === 'sleep')
    return (
      <g>
        <g stroke="#4f7a4e" strokeWidth={2.2} fill="none">
          {xs(36).map((x) => (
            <path key={x} d={`M${x} ${NEAR_Y} v-14 a18 12 0 0 1 36 0 v14`} />
          ))}
        </g>
        {xs(260).map((x, i) => (
          <ellipse key={x} cx={x + 90} cy={NEAR_Y - 10} rx={34 + (i % 3) * 6} ry={14} fill={winter ? SNOW : '#6f9a4e'} opacity={0.95} />
        ))}
      </g>
    );
  if (kind === 'campus')
    return (
      <g>
        <rect x={x0} y={930} width={x1 - x0} height={34} fill="#7a8f76" opacity={0.45} />
        {xs(320).map((x) => (
          <BikeIcon key={x} x={x + 140} y={961} color="#f3f1ea" s={0.55} />
        ))}
      </g>
    );
  return null;
}

/** Уличный декор локации. Цвета фиксированы для локации, от варианта точки не зависят. */
export function LocationDecor({ locationId, layout, lights }: { locationId: string; layout: Layout; lights: number }) {
  const { winter } = useWorld();
  const kind = decorKind(locationId);
  const spot = DECOR_SPOTS[layout.kind];
  const c: DecorCtx = { winter, lights };
  const [y0, y1] = spot.yard;
  const yardW = kind === 'river' ? 232 : kind === 'metro' ? 196 : 214;
  const s = Math.min(1, (y1 - y0 - 10) / yardW);
  const nx0 = layout.focus.x - 700;
  const nx1 = layout.focus.x + layout.focus.w + 700;
  return (
    <g aria-hidden="true" pointerEvents="none" className={`w-decor w-decor-${kind}`}>
      <NearDecor kind={kind} x0={nx0} x1={nx1} winter={winter} />
      <g transform={`translate(${(y0 + y1) / 2} ${YARD_Y}) scale(${s.toFixed(3)})`}>
        <YardDecor kind={kind} c={c} />
      </g>
      <g transform={`translate(${spot.right} ${WALK_Y})`}>
        <SideDecor kind={kind} c={c} side="right" />
      </g>
      <g transform={`translate(${spot.left} ${WALK_Y})`}>
        <SideDecor kind={kind} c={c} side="left" />
      </g>
    </g>
  );
}
