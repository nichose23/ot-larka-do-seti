import { START_DATE } from './catalog';
import type { GameState, Kopecks } from './types';

// Детерминированный генератор (mulberry32). Состояние хранится в GameState и сохраняется вместе с игрой.
export function rand(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randInt(s: GameState, min: number, max: number): number {
  return min + Math.floor(rand(s) * (max - min + 1));
}

export function poisson(s: GameState, lambda: number): number {
  if (lambda <= 0) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gaussian(s)));
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand(s);
  } while (p > L);
  return k - 1;
}

function gaussian(s: GameState): number {
  const u = Math.max(1e-9, rand(s));
  const v = rand(s);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function weightedPick<T>(s: GameState, items: T[], weights: number[]): T | undefined {
  let total = 0;
  for (const w of weights) total += w;
  if (total <= 0) return undefined;
  let r = rand(s) * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i]!;
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

const moneyFmt = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const moneyFmt2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtMoney(k: Kopecks, opts: { sign?: boolean; exact?: boolean } = {}): string {
  const v = k / 100;
  const body = (opts.exact ? moneyFmt2 : moneyFmt).format(Math.abs(v));
  const sign = v < 0 ? '−' : opts.sign && v > 0 ? '+' : '';
  return `${sign}${body} ₽`;
}

export function fmtMoneyShort(k: Kopecks): string {
  const v = k / 100;
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(a >= 10_000_000 ? 1 : 2).replace('.', ',')} млн ₽`;
  if (a >= 10_000) return `${sign}${Math.round(a / 1000)} тыс ₽`;
  return fmtMoney(k);
}

export function fmtNum(n: number, digits = 0): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function fmtTime(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export function dayDate(day: number): Date {
  return new Date(START_DATE.getTime() + (day - 1) * 86400000);
}

export function fmtDate(day: number): string {
  const d = dayDate(day);
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
}

export function weekday(day: number): string {
  return WEEKDAYS[dayDate(day).getUTCDay()]!;
}

export function isWeekend(day: number): boolean {
  const wd = dayDate(day).getUTCDay();
  return wd === 0 || wd === 6;
}

export function fmtDayTime(day: number, minute: number): string {
  return `День ${day} · ${fmtDate(day)} (${weekday(day)}) · ${fmtTime(minute)}`;
}

export function pct(x: number, digits = 1): string {
  return `${(x * 100).toLocaleString('ru-RU', { maximumFractionDigits: digits })}%`;
}

export function clamp(x: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, x));
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
