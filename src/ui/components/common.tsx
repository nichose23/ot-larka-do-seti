import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { fmtMoney } from '../../engine/util';
import { ui, useUi } from '../uiStore';
import { Icon, type IconName } from './Icon';

export function Money({ k, sign, className = '', colored }: { k: number; sign?: boolean; className?: string; colored?: boolean }) {
  const cls = colored ? (k > 0 ? 'pos' : k < 0 ? 'neg' : '') : '';
  return <span className={`money ${cls} ${className}`}>{fmtMoney(k, { sign })}</span>;
}

/**
 * Вступление игровой панели: короткое пояснение и действия. Название и иконку раздела показывает шапка панели,
 * поэтому icon, kicker и title здесь не рисуются (оставлены в сигнатуре для совместимости разделов).
 */
export function PageHeader({
  children,
  actions,
}: {
  icon?: IconName;
  kicker?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  if (!children && !actions) return null;
  return (
    <div className="panel-intro">
      {children && <p className="grow">{children}</p>}
      {actions && <div className="row wrap">{actions}</div>}
    </div>
  );
}

export function Card({ title, sub, actions, children, className = '' }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h2>{title}</h2>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {actions && <div className="row wrap">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({
  label,
  value,
  sub,
  accent,
  onClick,
  title,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  accent?: string;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <div className={`kpi ${onClick ? 'clickable' : ''}`} style={{ ['--accent' as string]: accent }} onClick={onClick} title={title}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    // Esc закрывает сначала окно, а не панель под ним
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [onClose]);
  // Окно рисуется в body: игровые панели создают свой контекст (контейнерные запросы, прокрутка)
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn ghost" onClick={onClose} aria-label="Закрыть" title="Закрыть (Esc)">
            <Icon name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

const TOAST_ICON: Record<'ok' | 'err' | 'warn' | 'info', IconName> = { ok: 'check', err: 'alert', warn: 'alert', info: 'info' };

export function Toasts() {
  const { toasts } = useUi();
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => ui.dismiss(t.id)} role={t.kind === 'err' ? 'alert' : 'status'}>
          <span className="toast-ico">
            <Icon name={TOAST_ICON[t.kind]} size={16} />
          </span>
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={String(o.value)} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} type="button">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, title, label }: { on: boolean; onChange: (v: boolean) => void; title?: string; label?: string }) {
  return <button type="button" className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} title={title} aria-label={label ?? title} aria-pressed={on} />;
}

export function Progress({ value, max }: { value: number; max: number }) {
  const p = max > 0 ? Math.max(0, Math.min(1, value / max)) : 1;
  return (
    <div className={`progress ${p >= 1 ? 'done' : ''}`}>
      <div style={{ width: `${p * 100}%` }} />
    </div>
  );
}

export type SortDir = 'asc' | 'desc';
export interface SortState<K extends string> {
  key: K;
  dir: SortDir;
}

export function SortTh<K extends string>({ k, sort, setSort, children, right }: { k: K; sort: SortState<K>; setSort: (s: SortState<K>) => void; children: ReactNode; right?: boolean }) {
  const active = sort.key === k;
  return (
    <th className={`sortable ${right ? 'r' : ''}`} onClick={() => setSort({ key: k, dir: active && sort.dir === 'desc' ? 'asc' : 'desc' })}>
      {children} {active ? (sort.dir === 'desc' ? '▼' : '▲') : <span className="dim">↕</span>}
    </th>
  );
}

export function usePaged<T>(items: T[], pageSize = 50, resetKey?: unknown) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [resetKey]);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const safe = Math.min(page, pages - 1);
  const slice = useMemo(() => items.slice(safe * pageSize, safe * pageSize + pageSize), [items, safe, pageSize]);
  return { page: safe, pages, setPage, slice, total: items.length, pageSize };
}

export function Pager({ page, pages, setPage, total, pageSize }: { page: number; pages: number; setPage: (p: number) => void; total: number; pageSize: number }) {
  const from = total ? page * pageSize + 1 : 0;
  const to = Math.min(total, (page + 1) * pageSize);
  return (
    <div className="pager">
      <span className="muted small">
        Показано {from.toLocaleString('ru-RU')}–{to.toLocaleString('ru-RU')} из {total.toLocaleString('ru-RU')}
      </span>
      <div className="row">
        <button className="btn sm" disabled={page === 0} onClick={() => setPage(0)}>
          «
        </button>
        <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
          ‹ Назад
        </button>
        <span className="small num">
          {page + 1} / {pages}
        </span>
        <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
          Вперёд ›
        </button>
        <button className="btn sm" disabled={page >= pages - 1} onClick={() => setPage(pages - 1)}>
          »
        </button>
      </div>
    </div>
  );
}

// Простая столбчатая диаграмма на SVG (несколько серий).
export function BarChart({
  labels,
  series,
  height = 220,
  format,
}: {
  labels: string[];
  series: { name: string; color: string; values: number[] }[];
  height?: number;
  format: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 800;
  const H = height;
  const padL = 64;
  const padB = 26;
  const padT = 12;
  const all = series.flatMap((s) => s.values);
  const max = Math.max(1, ...all);
  const min = Math.min(0, ...all);
  const range = max - min || 1;
  const n = labels.length || 1;
  const groupW = (W - padL - 8) / n;
  const barW = Math.max(2, (groupW * 0.78) / series.length);
  const y = (v: number) => padT + ((max - v) / range) * (H - padT - padB);
  const ticks = 4;
  const step = Math.ceil(n / 14);
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }} onMouseLeave={() => setHover(null)}>
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const v = min + (range * i) / ticks;
          return (
            <g key={i}>
              <line className="grid-line" x1={padL} x2={W} y1={y(v)} y2={y(v)} strokeDasharray="3 4" />
              <text className="axis" x={padL - 6} y={y(v) + 4} textAnchor="end">
                {format(v)}
              </text>
            </g>
          );
        })}
        {min < 0 && <line className="zero-line" x1={padL} x2={W} y1={y(0)} y2={y(0)} />}
        {labels.map((lab, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <rect className={hover === i ? 'hover-col' : undefined} x={padL + i * groupW} y={padT} width={groupW} height={H - padT - padB} fill={hover === i ? undefined : 'transparent'} rx={4} />
            {series.map((s, j) => {
              const v = s.values[i] ?? 0;
              const top = y(Math.max(v, 0));
              const h = Math.abs(y(v) - y(0));
              return <rect key={j} x={padL + i * groupW + groupW * 0.11 + j * barW} y={top} width={barW - 1} height={Math.max(1, h)} rx={3} style={{ fill: s.color }} opacity={0.92} />;
            })}
            {i % step === 0 && (
              <text className="axis" x={padL + i * groupW + groupW / 2} y={H - 8} textAnchor="middle">
                {lab}
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="row between wrap small">
        <div className="legend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
        {hover !== null && (
          <span className="muted">
            {labels[hover]}: {series.map((s) => `${s.name} ${format(s.values[hover] ?? 0)}`).join(' · ')}
          </span>
        )}
      </div>
    </div>
  );
}

export function useDebounced<T>(value: T, ms = 200): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function moneyInputToKopecks(s: string): number {
  const v = Number(s.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(v)) return NaN;
  return Math.round(v * 100);
}

export function shortMoneyAxis(k: number): string {
  const r = k / 100;
  const a = Math.abs(r);
  if (a >= 1_000_000) return `${(r / 1_000_000).toFixed(1)}м`;
  if (a >= 1000) return `${Math.round(r / 1000)}к`;
  return `${Math.round(r)}`;
}
