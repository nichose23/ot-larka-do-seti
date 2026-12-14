// Карта района (этап 3): стилизованный Новосибирск — Обь и Обское море, кварталы, проспекты, мосты
// и шесть точек LOCATIONS. Свои магазины — табличка с выручкой за сегодня и пульсом при продаже,
// свободные места — пунктирная метка «Свободно: …». Подложка рисуется в координатах карты,
// метки — в пикселях экрана (не масштабируются вместе с картой и не искажаются).
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { LOCATIONS, MAX_STORES } from '../../engine/catalog';
import { firstIndexOfDay } from '../../engine/finance';
import type { GameState } from '../../engine/types';
import { fmtMoney } from '../../engine/util';
import { game } from '../../state/gameStore';
import { ui } from '../uiStore';
import { fitCamera, toScreen, viewBoxOf, type Camera } from './camera';
import type { Pt, Rect } from './layouts';
import type { Light } from './light';
import { activateKeys } from './parts';
import type { Insets } from './World';

/** Позиции точек в координатах карты (альбомная раскладка). */
const POS: Record<string, Pt> = {
  start: { x: 980, y: 400 },
  metro: { x: 430, y: 470 },
  sleep: { x: 1180, y: 170 },
  mall: { x: 720, y: 250 },
  campus: { x: 1100, y: 790 },
  river: { x: 770, y: 560 },
};
const MAP_FOCUS: Rect = { x: 330, y: 92, w: 960, h: 790 };
const CX = 800;
const CY = 480;

/** На узком портретном экране карта сжимается по горизонтали и растягивается по вертикали. */
interface Squeeze {
  sx: number;
  sy: number;
}

function sq(q: Squeeze, p: Pt): Pt {
  return { x: CX + (p.x - CX) * q.sx, y: CY + (p.y - CY) * q.sy };
}

function sqRect(q: Squeeze, r: Rect): Rect {
  const a = sq(q, r);
  return { x: a.x, y: a.y, w: r.w * q.sx, h: r.h * q.sy };
}

/** Гладкая кривая через точки (Catmull-Rom → кубические Безье). */
function smooth(pts: Pt[]): string {
  let d = `M${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x} ${p2.y}`;
  }
  return d;
}

const P = (x: number, y: number): Pt => ({ x, y });

const RIVER = [P(430, -1600), P(470, -800), P(520, -260), P(560, 60), P(600, 250), P(640, 420), P(690, 600), P(760, 760), P(860, 930)];
const RIVER_D = smooth(RIVER);
/** Иня — правый приток. */
const INYA_D = smooth([P(1700, 640), P(1460, 700), P(1250, 640), P(1040, 690), P(900, 700), P(760, 740)]);

interface Road {
  d: string;
  major?: boolean;
}

const ROADS: Road[] = [
  // Красный проспект — главная ось с севера на юг
  { d: smooth([P(1000, -900), P(992, -300), P(985, 150), P(980, 400), P(965, 640), P(990, 760)]), major: true },
  // Вокзальная магистраль к вокзалу и ТЦ
  { d: smooth([P(980, 400), P(860, 330), P(720, 250), P(640, 230)]), major: true },
  // Димитровский мост на левый берег
  { d: smooth([P(640, 230), P(560, 215), P(420, 190), P(120, 160), P(-600, 140)]), major: true },
  // Коммунальный мост к площади Маркса
  { d: smooth([P(980, 400), P(820, 445), P(660, 470), P(430, 470), P(140, 500), P(-600, 520)]), major: true },
  // Бердское шоссе к Академгородку
  { d: smooth([P(980, 400), P(1050, 540), P(1110, 680), P(1100, 790), P(1060, 1000), P(1020, 1500)]), major: true },
  // Октябрьский мост и набережная
  { d: smooth([P(1300, 560), P(1000, 600), P(770, 560), P(620, 600), P(380, 700), P(-200, 760)]) },
  { d: smooth([P(660, -120), P(700, 120), P(720, 250), P(735, 420), P(770, 560), P(850, 720), P(980, 860)]) },
  // Калининский район
  { d: smooth([P(985, 150), P(1180, 170), P(1420, 130), P(2200, 60)]) },
  { d: smooth([P(1180, 170), P(1190, -100), P(1210, -800)]) },
  // левый берег, Ленинский район
  { d: smooth([P(420, 190), P(430, 470), P(400, 800), P(360, 1400)]) },
  { d: smooth([P(1240, 380), P(1500, 420), P(2200, 420)]) },
];

const RAIL_D = smooth([P(1800, -260), P(1300, -60), P(940, 110), P(780, 200), P(600, 300), P(300, 330), P(-700, 380)]);

const PARKS: { cx: number; cy: number; rx: number; ry: number; rot: number }[] = [
  { cx: 760, cy: -320, rx: 150, ry: 210, rot: -10 }, // Заельцовский бор
  { cx: 1180, cy: 880, rx: 330, ry: 190, rot: 8 }, // лес вокруг Академгородка
  { cx: 1430, cy: 1000, rx: 260, ry: 170, rot: -6 },
  { cx: 1060, cy: 330, rx: 46, ry: 34, rot: 0 }, // сквер в центре
  { cx: 270, cy: 640, rx: 90, ry: 60, rot: 12 },
  { cx: 1430, cy: 250, rx: 80, ry: 52, rot: -8 },
];

const DISTRICTS: { name: string; at: Pt }[] = [
  { name: 'ЦЕНТРАЛЬНЫЙ', at: P(1095, 300) },
  { name: 'ЛЕНИНСКИЙ', at: P(255, 590) },
  { name: 'КАЛИНИНСКИЙ', at: P(1330, 70) },
  { name: 'ЖЕЛЕЗНОДОРОЖНЫЙ', at: P(830, 70) },
  { name: 'СОВЕТСКИЙ', at: P(1290, 960) },
  { name: 'ОКТЯБРЬСКИЙ', at: P(950, 660) },
];

/** Подложка карты: земля, кварталы, парки, реки, дороги. Перерисовывается только при смене сжатия. */
const MapBase = memo(function MapBase({ sx, sy }: { sx: number; sy: number }) {
  const m = `matrix(${sx} 0 0 ${sy} ${CX - CX * sx} ${CY - CY * sy})`;
  return (
    <g aria-hidden="true">
      <defs>
        <pattern id="w-blocks" x={0} y={0} width={86} height={72} patternUnits="userSpaceOnUse">
          <rect x={8} y={8} width={70} height={56} rx={5} fill="#dfd5c1" />
          <rect x={8} y={8} width={70} height={56} rx={5} fill="none" stroke="#d0c4ab" strokeWidth={1} />
        </pattern>
      </defs>
      <g transform={m}>
        <rect x={-3200} y={-3200} width={8000} height={7600} fill="#ebe5d6" />
        <rect x={-3200} y={-3200} width={8000} height={7600} fill="url(#w-blocks)" />
        {PARKS.map((p, i) => (
          <ellipse key={i} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} transform={`rotate(${p.rot} ${p.cx} ${p.cy})`} fill="#c9d6ad" />
        ))}
        {/* набережные (без кварталов), берег, вода */}
        <path d={RIVER_D} stroke="#ebe5d6" strokeWidth={128} fill="none" strokeLinecap="round" />
        <path d={INYA_D} stroke="#ebe5d6" strokeWidth={46} fill="none" strokeLinecap="round" />
        <ellipse cx={980} cy={1140} rx={470} ry={290} transform="rotate(-18 980 1140)" fill="#ebe5d6" />
        <path d={RIVER_D} stroke="#8fb0c2" strokeWidth={88} fill="none" strokeLinecap="round" />
        <path d={INYA_D} stroke="#8fb0c2" strokeWidth={26} fill="none" strokeLinecap="round" />
        <ellipse cx={980} cy={1140} rx={440} ry={262} transform="rotate(-18 980 1140)" fill="#8fb0c2" />
        <path d={RIVER_D} stroke="#a9c5d4" strokeWidth={80} fill="none" strokeLinecap="round" />
        <path d={INYA_D} stroke="#a9c5d4" strokeWidth={20} fill="none" strokeLinecap="round" />
        <ellipse cx={980} cy={1140} rx={434} ry={256} transform="rotate(-18 980 1140)" fill="#a9c5d4" />
        <path d={RIVER_D} stroke="#c4d8e2" strokeWidth={2} fill="none" strokeDasharray="26 40" opacity={0.8} transform="translate(-14 0)" />
        <path d={RIVER_D} stroke="#c4d8e2" strokeWidth={2} fill="none" strokeDasharray="18 52" opacity={0.7} transform="translate(16 0)" />
        {/* железная дорога */}
        <path d={RAIL_D} stroke="#857b6e" strokeWidth={6} fill="none" />
        <path d={RAIL_D} stroke="#efe9dc" strokeWidth={2.6} fill="none" strokeDasharray="12 10" />
        {/* дороги: обводка, затем полотно (над водой выглядят как мосты) */}
        {ROADS.map((r, i) => (
          <path key={`c${i}`} d={r.d} stroke="#bcae95" strokeWidth={r.major ? 24 : 16} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {ROADS.map((r, i) => (
          <path key={`r${i}`} d={r.d} stroke={r.major ? '#f8f1df' : '#f6f2e9'} strokeWidth={r.major ? 17 : 10} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {ROADS.filter((r) => r.major).map((r, i) => (
          <path key={`m${i}`} d={r.d} stroke="#e7c873" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.75} />
        ))}
      </g>
    </g>
  );
});

interface MarkerBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlap(a: MarkerBox, b: MarkerBox): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

interface MarkerSpec {
  key: string;
  own: boolean;
  storeId?: string;
  locationId: string;
  pin: Pt;
  lines: [string, string];
  w: number;
  h: number;
  selected: boolean;
  label: string;
}

/** Таблички не наезжают друг на друга и на булавки: для каждой выбираем первую свободную сторону. */
function placePlates(specs: MarkerSpec[], bounds: MarkerBox): Map<string, MarkerBox> {
  const out = new Map<string, MarkerBox>();
  const obstacles: MarkerBox[] = specs.map((m) => ({ x: m.pin.x - 19, y: m.pin.y - 19, w: 38, h: 38 }));
  const midX = bounds.x + bounds.w / 2;
  for (const m of specs) {
    const { pin, w, h } = m;
    const right = { x: pin.x + 24, y: pin.y - h / 2, w, h };
    const left = { x: pin.x - 24 - w, y: pin.y - h / 2, w, h };
    const above = { x: pin.x - w / 2, y: pin.y - 26 - h, w, h };
    const below = { x: pin.x - w / 2, y: pin.y + 26, w, h };
    const cands = pin.x > midX ? [left, right, above, below] : [right, left, above, below];
    let best: MarkerBox | null = null;
    let bestScore = Infinity;
    for (const c of cands) {
      const outside =
        Math.max(0, bounds.x - c.x) + Math.max(0, c.x + c.w - (bounds.x + bounds.w)) + Math.max(0, bounds.y - c.y) + Math.max(0, c.y + c.h - (bounds.y + bounds.h));
      let hit = 0;
      for (const o of obstacles) hit += overlap(c, o);
      for (const p of out.values()) hit += overlap(c, p);
      const score = hit + outside * 40;
      if (score < bestScore - 0.5) {
        best = c;
        bestScore = score;
      }
      if (score === 0) break;
    }
    const b = best ?? right;
    // в пределах видимой области
    b.x = Math.min(Math.max(b.x, bounds.x), bounds.x + bounds.w - b.w);
    b.y = Math.min(Math.max(b.y, bounds.y), bounds.y + bounds.h - b.h);
    out.set(m.key, b);
  }
  return out;
}

const textW = (s: string, px: number) => s.length * px * 0.6 + 22;

function cut(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function DistrictMap({ s, storeId, W, H, insets, light }: { s: GameState; storeId: string; W: number; H: number; insets: Insets; light: Light }) {
  // сжатие под портретный экран
  const fw = Math.max(1, W - Math.max(0, insets.left) - Math.max(0, insets.right));
  const fh = Math.max(1, H - Math.max(0, insets.top) - Math.max(0, insets.bottom));
  const base = MAP_FOCUS.w / MAP_FOCUS.h;
  const aspect = fw / fh;
  const sx = aspect >= base ? 1 : Math.max(0.6, Math.round(Math.sqrt(aspect / base) * 100) / 100);
  const sy = aspect >= base ? 1 : Math.min(1.6, Math.round((1 / sx) * 100) / 100);
  const q = { sx, sy };
  const cam: Camera = useMemo(() => fitCamera(W, H, insets, sqRect({ sx, sy }, MAP_FOCUS), 1.35), [W, H, insets.top, insets.right, insets.bottom, insets.left, sx, sy]); // eslint-disable-line react-hooks/exhaustive-deps

  // выручка за сегодня по магазинам (пересчёт только при новых операциях)
  const revenue = useMemo(() => {
    const out: Record<string, number> = {};
    const ops = s.operations;
    for (let i = firstIndexOfDay(ops, s.day); i < ops.length; i++) {
      const op = ops[i]!;
      if (op.type === 'sale') out[op.storeId] = (out[op.storeId] ?? 0) + op.total;
    }
    return out;
  }, [s.day, s.operations.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // пульс маркера при продаже в магазине
  const [pulses, setPulses] = useState<Record<string, number>>({});
  const lastPulse = useRef<Record<string, number>>({});
  useEffect(
    () =>
      game.onVisual((evs) => {
        const now = performance.now();
        const hit: string[] = [];
        for (const e of evs) {
          if (e.type !== 'sale') continue;
          if (now - (lastPulse.current[e.storeId] ?? 0) < 450) continue;
          lastPulse.current[e.storeId] = now;
          hit.push(e.storeId);
        }
        if (hit.length)
          setPulses((p) => {
            const n = { ...p };
            for (const id of hit) n[id] = (n[id] ?? 0) + 1;
            return n;
          });
      }),
    [],
  );

  const specs: MarkerSpec[] = [];
  const taken = new Set<string>();
  const ordered = [...s.stores].sort((a, b) => (a.id === storeId ? -1 : b.id === storeId ? 1 : 0));
  for (const st of ordered) {
    const at = POS[st.locationId];
    if (!at) continue;
    taken.add(st.locationId);
    const p = sq(q, at);
    const pin = toScreen(cam, p.x, p.y);
    const name = cut(st.name, 24);
    const rev = `Сегодня ${fmtMoney(revenue[st.id] ?? 0)}`;
    specs.push({
      key: st.id,
      own: true,
      storeId: st.id,
      locationId: st.locationId,
      pin: { x: pin.left, y: pin.top },
      lines: [name, rev],
      w: Math.min(220, Math.max(textW(name, 12.5), textW(rev, 12))),
      h: 42,
      selected: st.id === storeId,
      label: `${st.name}: выручка сегодня ${fmtMoney(revenue[st.id] ?? 0)}. Открыть магазин`,
    });
  }
  if (s.stores.length < MAX_STORES) {
    for (const loc of LOCATIONS) {
      if (taken.has(loc.id)) continue;
      const at = POS[loc.id];
      if (!at) continue;
      const p = sq(q, at);
      const pin = toScreen(cam, p.x, p.y);
      const name = cut(loc.name, 26);
      specs.push({
        key: `free-${loc.id}`,
        own: false,
        locationId: loc.id,
        pin: { x: pin.left, y: pin.top },
        lines: ['Свободно:', name],
        w: Math.min(230, Math.max(textW('Свободно:', 11.5), textW(name, 12))),
        h: 40,
        selected: false,
        label: `Свободно: ${loc.name}. Открыть новую точку`,
      });
    }
  }
  const bounds = { x: cam.free.x + 6, y: cam.free.y + 6, w: cam.free.w - 12, h: cam.free.h - 12 };
  const plates = placePlates(specs, bounds);

  // подписи районов и рек — тоже в пикселях, чтобы не искажались при сжатии
  const label = (p: Pt) => {
    const t = sq(q, p);
    const sp = toScreen(cam, t.x, t.y);
    return { x: sp.left, y: sp.top };
  };
  const r1 = label(P(560, 60));
  const r2 = label(P(600, 250));
  let ang = (Math.atan2(r2.y - r1.y, r2.x - r1.x) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  const riverAt = label(P(578, 150));
  const seaAt = label(P(1000, 1090));
  const fs = Math.max(10, Math.min(13, 11 * Math.sqrt(cam.k)));

  return (
    <svg data-tut="world" className="scene-svg w-map" viewBox={viewBoxOf(cam)} preserveAspectRatio="none" role="group" aria-label="Карта района: Новосибирск">
      <MapBase sx={sx} sy={sy} />
      {light.shade > 0.01 && <rect x={-6000} y={-6000} width={14000} height={14000} fill="#0f1a33" opacity={light.shade * 0.5} pointerEvents="none" />}
      <g transform={`translate(${cam.x} ${cam.y}) scale(${1 / cam.k})`}>
        <g className="w-map-labels" aria-hidden="true">
          {DISTRICTS.map((d) => {
            const p = label(d.at);
            return (
              <text key={d.name} x={p.x} y={p.y} textAnchor="middle" fontSize={fs} fontWeight={700} letterSpacing="0.14em" fill="#7d725f" opacity={0.62}>
                {d.name}
              </text>
            );
          })}
          <text x={riverAt.x} y={riverAt.y} textAnchor="middle" fontSize={fs + 1} fontStyle="italic" fontWeight={600} fill="#4f7387" transform={`rotate(${ang.toFixed(1)} ${riverAt.x} ${riverAt.y})`} dy={-10}>
            р. Обь
          </text>
          <text x={seaAt.x} y={seaAt.y} textAnchor="middle" fontSize={fs + 1} fontStyle="italic" fontWeight={600} fill="#4f7387">
            Обское море
          </text>
        </g>
        {specs.map((m) => {
          const b = plates.get(m.key)!;
          const act = m.own
            ? () => {
                ui.setStore(m.storeId!);
                ui.setView('store');
              }
            : () => ui.openGrowth({ locationId: m.locationId, openStore: true });
          return (
            <g
              key={m.key}
              className={`map-marker${m.own ? ' own' : ' free'}${m.selected ? ' sel' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={m.label}
              onClick={(e) => {
                e.stopPropagation();
                act();
              }}
              onKeyDown={activateKeys(act)}
            >
              {/* булавка */}
              <g transform={`translate(${m.pin.x.toFixed(1)} ${m.pin.y.toFixed(1)})`}>
                {m.own ? (
                  <g>
                    {m.selected && <circle r={22} fill="none" stroke="#f2c14e" strokeWidth={3} />}
                    {(pulses[m.storeId!] ?? 0) > 0 && <circle key={pulses[m.storeId!]} className="marker-pulse" r={16} fill="none" stroke="#f2b052" strokeWidth={3} />}
                    <circle r={16} fill="#c8553d" stroke="#fff" strokeWidth={2.5} />
                    <path d="M-9 -2 l3 -6 h12 l3 6 z" fill="#fff" />
                    <rect x={-7} y={-1} width={14} height={8} rx={1} fill="#fff" />
                    <rect x={-2} y={2} width={4} height={5} fill="#c8553d" />
                  </g>
                ) : (
                  <g>
                    <circle r={13} fill="rgba(251,249,244,0.8)" stroke="#6c655b" strokeWidth={2} strokeDasharray="4 3" />
                    <path d="M-5 0 h10 M0 -5 v10" stroke="#6c655b" strokeWidth={2} strokeLinecap="round" />
                  </g>
                )}
              </g>
              {/* табличка */}
              <rect x={b.x} y={b.y + 2} width={b.w} height={b.h} rx={8} fill="#000" opacity={0.16} />
              <rect
                className="marker-plate"
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={8}
                fill={m.own ? '#fbf9f4' : 'rgba(251,249,244,0.86)'}
                stroke={m.own ? (m.selected ? '#c8553d' : '#c6bcaa') : '#8a8174'}
                strokeWidth={m.own && m.selected ? 2 : 1.2}
                strokeDasharray={m.own ? undefined : '5 4'}
              />
              {m.own ? (
                <g>
                  <text x={b.x + 11} y={b.y + 17} fontSize={12.5} fontWeight={700} fill="#221f1b">
                    {m.lines[0]}
                  </text>
                  <text className="w-num" x={b.x + 11} y={b.y + 34} fontSize={12} fontWeight={600} fill="#2e6a38">
                    {m.lines[1]}
                  </text>
                </g>
              ) : (
                <g>
                  <text x={b.x + 11} y={b.y + 16} fontSize={11.5} fontWeight={600} fill="#6c655b">
                    {m.lines[0]}
                  </text>
                  <text x={b.x + 11} y={b.y + 32} fontSize={12} fontWeight={700} fill="#3a352e">
                    {m.lines[1]}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </g>
    </svg>
  );
}
