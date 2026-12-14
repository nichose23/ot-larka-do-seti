// Фон сцены: небо по времени суток, панельные дома Новосибирска, берёзы, тротуар и дорога.
// Тяжёлая статичная геометрия мемоизирована и не перерисовывается на каждом тике игры.
import { memo, useMemo } from 'react';
import type { Camera } from './camera';
import type { Light, Season } from './light';

// Сцена рисуется в широком диапазоне координат: при любом соотношении сторон по краям всегда есть фон
export const X0 = -3600;
export const X1 = 5200;
const Y_TOP = -2600;
const Y_BOTTOM = 3200;

const HOUSE_BASE = 652;
const FLOOR_H = 28;
const COL = 26;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface House {
  x: number;
  w: number;
  floors: number;
  color: string;
  roof: string;
  cols: number;
  margin: number;
  lit: { x: number; y: number }[];
  doors: number[];
}

const HOUSE_COLORS: [string, string][] = [
  ['#d9cfbd', '#b9ae9b'],
  ['#cfc9bc', '#aaa498'],
  ['#d7c4a6', '#b3a185'],
  ['#c8ccc5', '#a5aaa3'],
  ['#ded4c2', '#bcb29f'],
  ['#cbb99d', '#a8987e'],
];

const HOUSES: House[] = (() => {
  const r = rng(20270301);
  const out: House[] = [];
  let x = X0 + 40;
  while (x < X1 - 300) {
    const cols = 8 + Math.floor(r() * 8);
    const w = cols * COL + 24;
    const floors = [9, 9, 10, 12, 14, 9, 5, 16][Math.floor(r() * 8)]!;
    const [color, roof] = HOUSE_COLORS[Math.floor(r() * HOUSE_COLORS.length)]!;
    const margin = (w - cols * COL) / 2;
    const lit: { x: number; y: number }[] = [];
    for (let f = 0; f < floors; f++)
      for (let c = 0; c < cols; c++)
        if (r() < 0.24) lit.push({ x: x + margin + c * COL + 6, y: HOUSE_BASE - (f + 1) * FLOOR_H + 7 });
    const doors: number[] = [];
    for (let c = 2; c < cols - 1; c += 4) doors.push(x + margin + c * COL + 4);
    out.push({ x, w, floors, color, roof, cols, margin, lit, doors });
    x += w + 50 + Math.floor(r() * 160);
  }
  return out;
})();

const FAR: { x: number; w: number; h: number }[] = (() => {
  const r = rng(54);
  const out: { x: number; w: number; h: number }[] = [];
  let x = X0;
  while (x < X1) {
    const w = 140 + Math.floor(r() * 220);
    out.push({ x, w, h: 260 + Math.floor(r() * 260) });
    x += w + 30 + Math.floor(r() * 120);
  }
  return out;
})();

const BIRCHES: { x: number; h: number; lean: number }[] = (() => {
  const r = rng(7);
  const out: { x: number; h: number; lean: number }[] = [];
  let x = X0 + 100;
  while (x < X1) {
    out.push({ x, h: 190 + Math.floor(r() * 90), lean: (r() - 0.5) * 16 });
    x += 160 + Math.floor(r() * 260);
  }
  return out;
})();

const GROUND: Record<Season, string> = {
  snow: '#e4e8ea',
  bare: '#a7a189',
  spring: '#a2b27d',
  summer: '#8ea56c',
  autumn: '#aaa26c',
};
const CROWN: Record<Season, string[] | null> = {
  snow: null,
  bare: null,
  spring: ['#b6cb7d', '#a6bf6c', '#c3d58f'],
  summer: ['#6f9a4e', '#628c44', '#7ea65a'],
  autumn: ['#d8b24c', '#c9a03e', '#e0c066'],
};

/** Небо: градиент, солнце, луна и звёзды. Перерисовывается при смене освещения. */
export function Sky({ light }: { light: Light }) {
  const sunX = light.sun === null ? 0 : -300 + light.sun * 2200;
  const sunY = light.sun === null ? 0 : 330 - Math.sin(light.sun * Math.PI) * 260;
  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id="w-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light.skyTop} />
          <stop offset="1" stopColor={light.skyBottom} />
        </linearGradient>
        <radialGradient id="w-sun">
          <stop offset="0" stopColor="#fff3d1" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#ffe2a3" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={X0} y={Y_TOP} width={X1 - X0} height={-Y_TOP + 100} fill={light.skyTop} />
      <rect x={X0} y={-200} width={X1 - X0} height={900} fill="url(#w-sky)" />
      {light.stars > 0 && <Stars opacity={light.stars} />}
      {light.sun !== null && (
        <g>
          <circle cx={sunX} cy={sunY} r={120} fill="url(#w-sun)" />
          <circle cx={sunX} cy={sunY} r={30} fill="#fff1c9" opacity={0.92} />
        </g>
      )}
      {light.stars > 0 && (
        <g opacity={light.stars}>
          <circle cx={1310} cy={120} r={26} fill="#f1ead2" />
          <circle cx={1322} cy={112} r={22} fill={light.skyTop} opacity={0.9} />
        </g>
      )}
    </g>
  );
}

const STAR_PTS = (() => {
  const r = rng(99);
  return Array.from({ length: 140 }, () => ({ x: X0 + r() * (X1 - X0), y: -900 + r() * 1300, r: 0.8 + r() * 1.6 }));
})();

const Stars = memo(function Stars({ opacity }: { opacity: number }) {
  return (
    <g fill="#f3efe2" opacity={opacity}>
      {STAR_PTS.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={p.r} />
      ))}
    </g>
  );
});

function Birch({ x, h, lean, season }: { x: number; h: number; lean: number; season: Season }) {
  const base = 714;
  const top = base - h;
  const crown = CROWN[season];
  const tx = x + lean;
  return (
    <g>
      {crown ? (
        <g opacity={0.95}>
          <ellipse cx={tx - 22} cy={top + 46} rx={34} ry={44} fill={crown[1]} />
          <ellipse cx={tx + 24} cy={top + 58} rx={32} ry={40} fill={crown[1]} />
          <ellipse cx={tx} cy={top + 22} rx={30} ry={38} fill={crown[0]} />
          <ellipse cx={tx + 6} cy={top + 80} rx={38} ry={34} fill={crown[2]} />
          <ellipse cx={tx - 12} cy={top + 96} rx={24} ry={22} fill={crown[0]} />
        </g>
      ) : (
        <g stroke="#6a5f57" strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.85}>
          <path d={`M${tx} ${top + 40} l-30 -34 M${tx} ${top + 58} l34 -38 M${tx} ${top + 80} l-38 -26 M${tx} ${top + 96} l40 -20 M${tx} ${top + 30} l-6 -30`} />
          <path d={`M${tx - 20} ${top + 18} l-10 -14 M${tx + 22} ${top + 32} l12 -16 M${tx - 26} ${top + 62} l-14 -6 M${tx + 28} ${top + 82} l14 -8`} strokeWidth={1} />
        </g>
      )}
      <path d={`M${x - 5} ${base} L${tx - 2.5} ${top} L${tx + 2.5} ${top} L${x + 5} ${base} Z`} fill="#ebe7de" stroke="#b9b2a6" strokeWidth={0.8} />
      {[0.18, 0.32, 0.47, 0.6, 0.74].map((f, i) => (
        <rect key={i} x={x + (tx - x) * (1 - f) - (i % 2 ? 4 : 1)} y={base - h * (1 - f)} width={4 + (i % 3)} height={2.2} fill="#3d3833" />
      ))}
    </g>
  );
}

/** Статичная часть фона: дальние силуэты, панельки, двор с берёзами, тротуар и дорога. */
export const StaticBack = memo(function StaticBack({ season }: { season: Season }) {
  const snow = season === 'snow';
  return (
    <g aria-hidden="true">
      {/* дальний город и купол оперного театра */}
      <g fill="#9fabb4" opacity={0.5}>
        {FAR.map((b, i) => (
          <rect key={i} x={b.x} y={640 - b.h} width={b.w} height={b.h} />
        ))}
        <rect x={2010} y={300} width={180} height={340} />
        <rect x={2040} y={250} width={120} height={50} />
        <path d="M2030 250 a70 64 0 0 1 140 0 z" fill="#b5bec3" />
        <rect x={2096} y={168} width={8} height={22} />
      </g>
      {/* панельные дома */}
      <defs>
        {HOUSES.map((h, i) => (
          <pattern key={i} id={`w-hp${i}`} x={h.x + h.margin} y={HOUSE_BASE - h.floors * FLOOR_H} width={COL} height={FLOOR_H} patternUnits="userSpaceOnUse">
            <rect x={6} y={7} width={14} height={15} fill="#7d8c99" />
            <rect x={6} y={7} width={14} height={3} fill="#93a1ad" />
            <rect x={0} y={FLOOR_H - 1.6} width={COL} height={1.2} fill="#000" opacity={0.08} />
            <rect x={COL - 1.2} y={0} width={1} height={FLOOR_H} fill="#000" opacity={0.05} />
          </pattern>
        ))}
      </defs>
      {HOUSES.map((h, i) => {
        const top = HOUSE_BASE - h.floors * FLOOR_H;
        return (
          <g key={i}>
            <rect x={h.x} y={top - 10} width={h.w} height={HOUSE_BASE - top + 10} fill={h.color} />
            <rect x={h.x - 4} y={top - 14} width={h.w + 8} height={8} fill={h.roof} />
            <rect x={h.x + h.margin} y={top} width={h.cols * COL} height={h.floors * FLOOR_H - 4} fill={`url(#w-hp${i})`} />
            <rect x={h.x} y={top - 10} width={h.w} height={HOUSE_BASE - top + 10} fill="url(#w-house-shade)" />
            {h.doors.map((dx, j) => (
              <g key={j}>
                <rect x={dx - 4} y={HOUSE_BASE - 34} width={26} height={4} fill={h.roof} />
                <rect x={dx} y={HOUSE_BASE - 30} width={18} height={30} fill="#5d564d" />
              </g>
            ))}
          </g>
        );
      })}
      <defs>
        <linearGradient id="w-house-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      {/* двор */}
      <rect x={X0} y={HOUSE_BASE - 2} width={X1 - X0} height={724 - HOUSE_BASE} fill={GROUND[season]} />
      {snow ? (
        <g fill="#f5f7f8">
          {BIRCHES.map((b, i) => (
            <ellipse key={i} cx={b.x + 40} cy={706} rx={70} ry={9} />
          ))}
        </g>
      ) : (
        <g fill="#000" opacity={0.06}>
          {BIRCHES.map((b, i) => (
            <ellipse key={i} cx={b.x + 18} cy={712} rx={44} ry={5} />
          ))}
        </g>
      )}
      {BIRCHES.map((b, i) => (
        <Birch key={i} {...b} season={season} />
      ))}
      {/* тротуар, бордюр, дорога */}
      <defs>
        <pattern id="w-tiles" x={0} y={720} width={64} height={38} patternUnits="userSpaceOnUse">
          <rect width={64} height={38} fill="#bdb6aa" />
          <path d="M0 0.5h64 M0.5 0v38" stroke="#aaa396" strokeWidth={1.2} />
          <path d="M32 19h32 M32.5 19v19 M0 19h32" stroke="#aaa396" strokeWidth={0.6} opacity={0.6} />
        </pattern>
      </defs>
      <rect x={X0} y={720} width={X1 - X0} height={78} fill="url(#w-tiles)" />
      <rect x={X0} y={720} width={X1 - X0} height={6} fill="#000" opacity={0.08} />
      <rect x={X0} y={796} width={X1 - X0} height={10} fill="#d6d0c4" />
      <rect x={X0} y={806} width={X1 - X0} height={104} fill="#5b5f65" />
      <rect x={X0} y={806} width={X1 - X0} height={5} fill="#000" opacity={0.18} />
      <line x1={X0} y1={858} x2={X1} y2={858} stroke="#d9d5cb" strokeWidth={4} strokeDasharray="64 52" opacity={0.75} />
      <rect x={X0} y={910} width={X1 - X0} height={9} fill="#cfc9bd" />
      <rect x={X0} y={919} width={X1 - X0} height={64} fill="#aaa397" />
      <rect x={X0} y={983} width={X1 - X0} height={Y_BOTTOM - 983} fill={snow ? '#e1e6e8' : GROUND[season]} />
      <rect x={X0} y={983} width={X1 - X0} height={Y_BOTTOM - 983} fill="#000" opacity={0.05} />
      {snow && (
        <g fill="#f3f5f6">
          {Array.from({ length: 44 }, (_, i) => X0 + i * 200 + ((i * 53) % 90)).map((x, i) => (
            <g key={i}>
              <ellipse cx={x} cy={798} rx={58 + (i % 3) * 14} ry={8} />
              <ellipse cx={x + 90} cy={918} rx={50 + (i % 4) * 10} ry={7} />
            </g>
          ))}
          <rect x={X0} y={806} width={X1 - X0} height={4} fill="#b8bcbf" opacity={0.5} />
        </g>
      )}
    </g>
  );
});

/** Окна в домах, которые загораются вечером. */
const LitWindows = memo(function LitWindows() {
  return (
    <g fill="#f2cf86">
      {HOUSES.flatMap((h, i) => h.lit.map((p, j) => <rect key={`${i}-${j}`} x={p.x} y={p.y} width={14} height={15} />))}
    </g>
  );
});

export function BackLights({ lights }: { lights: number }) {
  if (lights <= 0.01) return null;
  return (
    <g className="lamp-glow" opacity={Math.min(1, lights)} aria-hidden="true">
      <LitWindows />
    </g>
  );
}

/** Затемнение сцены вечером (поверх фона, но под светом окон). */
export function Shade({ amount, color = '#0f1a33' }: { amount: number; color?: string }) {
  if (amount <= 0.005) return null;
  return <rect x={X0} y={Y_TOP} width={X1 - X0} height={Y_BOTTOM - Y_TOP} fill={color} opacity={amount} pointerEvents="none" aria-hidden="true" />;
}

/** Лёгкий снег (март): несколько снежинок поверх видимой области. */
export const Snowfall = memo(function Snowfall({ cam }: { cam: Pick<Camera, 'x' | 'y' | 'w' | 'h'> }) {
  const flakes = useMemo(() => {
    const r = rng(311);
    return Array.from({ length: 34 }, () => ({ x: r(), y: r() * 0.3, d: 7 + r() * 7, delay: -r() * 14, s: 1.6 + r() * 2.2 }));
  }, []);
  const sc = cam.h / 860;
  return (
    <g transform={`translate(${cam.x} ${cam.y}) scale(${sc})`} pointerEvents="none" aria-hidden="true">
      {flakes.map((f, i) => (
        <circle
          key={i}
          className="snowflake"
          cx={f.x * (cam.w / sc)}
          cy={f.y * 60}
          r={f.s}
          fill="#fff"
          opacity={0.8}
          style={{ animationDuration: `${f.d}s`, animationDelay: `${f.delay}s` }}
        />
      ))}
    </g>
  );
});

/** Фонари на тротуаре (столбы) и их свечение. */
export function Lamps({ xs, lights }: { xs: number[]; lights: number }) {
  return (
    <g aria-hidden="true">
      {xs.map((x) => (
        <g key={x}>
          <rect x={x - 3} y={520} width={6} height={278} fill="#4a5058" />
          <rect x={x - 6} y={786} width={12} height={12} rx={2} fill="#3e434a" />
          <path d={`M${x} 524 q0 -16 24 -16 h10`} stroke="#4a5058" strokeWidth={5} fill="none" />
          <rect x={x + 26} y={502} width={24} height={9} rx={3} fill="#3e434a" />
          <rect x={x + 29} y={510} width={18} height={4} rx={2} fill={lights > 0.05 ? '#ffe3a6' : '#cfd3d6'} />
        </g>
      ))}
      {lights > 0.05 && (
        <g className="lamp-glow" opacity={lights}>
          <defs>
            <radialGradient id="w-lamp">
              <stop offset="0" stopColor="#ffe2a0" stopOpacity="0.55" />
              <stop offset="1" stopColor="#ffe2a0" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="w-cone" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffe2a0" stopOpacity="0.28" />
              <stop offset="1" stopColor="#ffe2a0" stopOpacity="0" />
            </linearGradient>
          </defs>
          {xs.map((x) => (
            <g key={x}>
              <circle cx={x + 38} cy={514} r={60} fill="url(#w-lamp)" />
              <path d={`M${x + 30} 514 L${x - 40} 798 L${x + 116} 798 L${x + 46} 514 Z`} fill="url(#w-cone)" />
            </g>
          ))}
        </g>
      )}
    </g>
  );
}
