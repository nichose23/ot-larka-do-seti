// Свет и небо по времени суток: ключевые кадры и плавная интерполяция между ними.

export interface Light {
  skyTop: string;
  skyBottom: string;
  /** затемнение фона 0..1 */
  shade: number;
  /** окна и фонари 0..1 */
  lights: number;
  /** звёзды 0..1 */
  stars: number;
  /** солнце: доля пути по небу (0..1) или null */
  sun: number | null;
}

interface Key {
  m: number;
  top: string;
  bottom: string;
  shade: number;
  lights: number;
}

// 06 рассвет, 08 тёплое утро, 11–16 голубой день, 18 закат, 20 сумерки, 22 ночь
const KEYS: Key[] = [
  { m: 0, top: '#0d1424', bottom: '#202b40', shade: 0.58, lights: 1 },
  { m: 360, top: '#1c2740', bottom: '#4e5468', shade: 0.5, lights: 1 },
  { m: 450, top: '#6f8fb0', bottom: '#e7b98c', shade: 0.2, lights: 0.55 },
  { m: 480, top: '#86a9c9', bottom: '#f0c99c', shade: 0.12, lights: 0.25 },
  { m: 570, top: '#7eaed6', bottom: '#dbe5e6', shade: 0.04, lights: 0 },
  { m: 660, top: '#6ea5d8', bottom: '#cfe2ef', shade: 0, lights: 0 },
  { m: 960, top: '#72a6d6', bottom: '#d3e2ea', shade: 0, lights: 0 },
  { m: 1020, top: '#7096c0', bottom: '#e9c9a0', shade: 0.04, lights: 0.1 },
  { m: 1080, top: '#5c7aa6', bottom: '#eea474', shade: 0.13, lights: 0.45 },
  { m: 1140, top: '#3d5079', bottom: '#cf8466', shade: 0.27, lights: 0.85 },
  { m: 1200, top: '#26324f', bottom: '#5d6482', shade: 0.4, lights: 1 },
  { m: 1320, top: '#0f1626', bottom: '#243049', shade: 0.56, lights: 1 },
  { m: 1440, top: '#0d1424', bottom: '#202b40', shade: 0.58, lights: 1 },
];

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const A = hex(a);
  const B = hex(b);
  const c = A.map((v, i) => Math.round(v + (B[i]! - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function lightAt(minute: number): Light {
  const m = ((minute % 1440) + 1440) % 1440;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1]!.m <= m) i++;
  const a = KEYS[i]!;
  const b = KEYS[i + 1]!;
  const t = b.m === a.m ? 0 : Math.min(1, Math.max(0, (m - a.m) / (b.m - a.m)));
  const shade = a.shade + (b.shade - a.shade) * t;
  const sunT = (m - 440) / (1170 - 440);
  return {
    skyTop: mix(a.top, b.top, t),
    skyBottom: mix(a.bottom, b.bottom, t),
    shade,
    lights: a.lights + (b.lights - a.lights) * t,
    stars: Math.max(0, Math.min(1, (shade - 0.3) / 0.22)),
    sun: sunT > 0 && sunT < 1 ? sunT : null,
  };
}

export type Season = 'snow' | 'bare' | 'spring' | 'summer' | 'autumn';

/** month — 0..11 (getUTCMonth). Снег только в марте: игра начинается 1 марта. */
export function seasonOf(month: number): Season {
  if (month === 2) return 'snow';
  if (month === 3 || month >= 10 || month <= 1) return 'bare';
  if (month === 4) return 'spring';
  if (month >= 8) return 'autumn';
  return 'summer';
}
