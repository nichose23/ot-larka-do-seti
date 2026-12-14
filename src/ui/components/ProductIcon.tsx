// Векторные упаковки товаров вместо эмодзи. Одна и та же фигура рисуется на полках сцены
// (как <g> в координатах 24×32) и в панелях (как маленький <svg>).
import { memo } from 'react';
import { PRODUCT_MAP } from '../../engine/catalog';
import type { CategoryId } from '../../engine/types';

type Shape =
  | 'bottle'
  | 'bigbottle'
  | 'can'
  | 'carton'
  | 'bag'
  | 'net'
  | 'bar'
  | 'pack'
  | 'pie'
  | 'bun'
  | 'croissant'
  | 'cup'
  | 'tub'
  | 'cone'
  | 'wedge'
  | 'box'
  | 'jar'
  | 'dispenser'
  | 'rolls'
  | 'soap'
  | 'banana'
  | 'apple'
  | 'cucumber';

interface Spec {
  shape: Shape;
  body: string;
  accent: string;
  cap?: string;
}

// Цвета подобраны под реальные упаковки соответствующих товаров
const SPECS: Record<string, Spec> = {
  water: { shape: 'bottle', body: '#cfe8f3', accent: '#2f7fd1', cap: '#2f7fd1' },
  cola: { shape: 'bottle', body: '#4a1d12', accent: '#d22f27', cap: '#d22f27' },
  juice: { shape: 'carton', body: '#f4c542', accent: '#6fa83a' },
  icetea: { shape: 'bottle', body: '#d9a441', accent: '#3d8b3d', cap: '#f2d43b' },
  energy: { shape: 'can', body: '#1f2a36', accent: '#c8e632' },
  kvass: { shape: 'bigbottle', body: '#6b3b12', accent: '#e0a44a', cap: '#8a1c1c' },
  chips: { shape: 'bag', body: '#f2b632', accent: '#c0392b' },
  choco: { shape: 'bar', body: '#5d3a1a', accent: '#c9a227' },
  gum: { shape: 'pack', body: '#2aa198', accent: '#e8f6f4' },
  croutons: { shape: 'bag', body: '#8d5a2b', accent: '#ecc98a' },
  bar: { shape: 'bar', body: '#d35400', accent: '#ffd08a' },
  seeds: { shape: 'bag', body: '#2b2b2b', accent: '#f4c430' },
  pie: { shape: 'pie', body: '#d4914a', accent: '#f3e3c3' },
  bun: { shape: 'bun', body: '#e0a96d', accent: '#3a3a3a' },
  croissant: { shape: 'croissant', body: '#e7a94b', accent: '#b8732a' },
  milk: { shape: 'carton', body: '#fbfbf8', accent: '#3b7dd8' },
  kefir: { shape: 'carton', body: '#f2f5f3', accent: '#3f9a4a' },
  yogurt: { shape: 'cup', body: '#fbfbf8', accent: '#e0457b' },
  tvorog: { shape: 'tub', body: '#fbfbf8', accent: '#2f6db5' },
  cheese: { shape: 'wedge', body: '#f6cf55', accent: '#d9a92e' },
  buckwheat: { shape: 'bag', body: '#a8743f', accent: '#f5efe2' },
  pasta: { shape: 'bag', body: '#f1dfa8', accent: '#1f5fae' },
  rice: { shape: 'bag', body: '#f4f2ea', accent: '#c62828' },
  tea: { shape: 'box', body: '#7b1f1f', accent: '#d4a017' },
  coffee: { shape: 'jar', body: '#6d4c41', accent: '#d7a86e', cap: '#2e1f1a' },
  sugar: { shape: 'bag', body: '#fdfdfb', accent: '#1e88e5' },
  dish: { shape: 'dispenser', body: '#4caf50', accent: '#f1f8e9', cap: '#2e7d32' },
  paper: { shape: 'rolls', body: '#f4f7fa', accent: '#7fb2e5' },
  soap: { shape: 'soap', body: '#f3b7cc', accent: '#ffffff' },
  powder: { shape: 'box', body: '#1d6fc4', accent: '#ff9f1c' },
  banana: { shape: 'banana', body: '#f4cf2f', accent: '#7a5c12' },
  apple: { shape: 'apple', body: '#cf3b2f', accent: '#4f8f2f' },
  potato: { shape: 'net', body: '#c9a06b', accent: '#8a6a3a' },
  cucumber: { shape: 'cucumber', body: '#4f8a2b', accent: '#9cc46a' },
  pelmeni: { shape: 'bag', body: '#1d4e89', accent: '#ffffff' },
  icecream: { shape: 'cone', body: '#d9a45b', accent: '#fbf7ee' },
  vareniki: { shape: 'bag', body: '#2e7d32', accent: '#fff59d' },
};

const EDGE = 'rgba(0,0,0,.28)';

function ShapeBody({ sp }: { sp: Spec }) {
  const { body, accent, cap } = sp;
  const sw = 0.7;
  switch (sp.shape) {
    case 'bottle':
      return (
        <g>
          <rect x="10" y="2" width="4" height="3" rx="0.8" fill={cap ?? accent} />
          <path d="M10.5 5h3l.5 3c2.8 1 4 2.6 4 5v16.2a1.8 1.8 0 0 1-1.8 1.8H7.8A1.8 1.8 0 0 1 6 29.2V13c0-2.4 1.2-4 4-5z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="6" y="16" width="12" height="7" fill={accent} />
          <rect x="6" y="18.6" width="12" height="1.6" fill="#fff" opacity=".55" />
          <path d="M8 12.5v15" stroke="#fff" strokeOpacity=".35" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      );
    case 'bigbottle':
      return (
        <g>
          <rect x="9.5" y="1" width="5" height="3" rx="0.8" fill={cap ?? accent} />
          <path d="M10 4h4l.5 2.6c3.4 1.2 5 3.2 5 6.2v16.4a1.8 1.8 0 0 1-1.8 1.8H6.3a1.8 1.8 0 0 1-1.8-1.8V12.8c0-3 1.6-5 5-6.2z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="4.5" y="15" width="15" height="9" fill={accent} />
          <rect x="7" y="17.5" width="10" height="4" rx="1" fill={body} opacity=".7" />
          <path d="M7 11.5v16" stroke="#fff" strokeOpacity=".25" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      );
    case 'can':
      return (
        <g>
          <rect x="6.5" y="6" width="11" height="25" rx="2" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="7.5" y="5" width="9" height="2" rx="1" fill="#b8bcc2" />
          <path d="M13.5 10.5 10 17h3l-2 6.5 4.5-8h-3l1.5-5z" fill={accent} />
          <rect x="6.5" y="26" width="11" height="2" fill={accent} opacity=".8" />
        </g>
      );
    case 'carton':
      return (
        <g>
          <path d="M6 10 9 5h6l3 5v20.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M9 5h6v-2H9z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M6 10h12" stroke={EDGE} strokeWidth={sw} />
          <rect x="6" y="17" width="12" height="7" fill={accent} />
          <circle cx="12" cy="13.5" r="2" fill={accent} opacity=".85" />
        </g>
      );
    case 'bag':
      return (
        <g>
          <path d="M5 6.5c4.5-1.4 9.5-1.4 14 0l-.8 23c-4.1 1.3-8.3 1.3-12.4 0z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M5 6.5c4.5-1.4 9.5-1.4 14 0l-.1 2.2c-4.6-1.2-9.2-1.2-13.8 0z" fill="#000" opacity=".15" />
          <ellipse cx="12" cy="18" rx="5" ry="4.2" fill={accent} />
          <rect x="7" y="25" width="10" height="1.6" rx=".8" fill={accent} opacity=".7" />
        </g>
      );
    case 'net':
      return (
        <g>
          <path d="M6 9c0-1.5 2.5-3 6-3s6 1.5 6 3l1 19c0 1.6-3 3-7 3s-7-1.4-7-3z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M6 13h12.2 M5.6 18h12.9 M5.3 23h13.4 M9 6.5 8 30.5 M12 6v25 M15 6.5l1 24" stroke={accent} strokeWidth=".7" opacity=".8" />
          <path d="M9.5 6.2 12 3l2.5 3.2" fill="none" stroke={accent} strokeWidth="1" />
        </g>
      );
    case 'bar':
      return (
        <g>
          <rect x="2" y="19" width="20" height="11" rx="1" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="2" y="19" width="4" height="11" fill="#c9ccd1" opacity=".85" />
          <rect x="8" y="21.5" width="11.5" height="6" rx="1" fill={accent} />
        </g>
      );
    case 'pack':
      return (
        <g>
          <rect x="5" y="18" width="14" height="13" rx="1.5" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="5" y="22" width="14" height="3" fill={accent} />
          <rect x="5" y="27" width="14" height="1" fill={accent} opacity=".6" />
        </g>
      );
    case 'pie':
      return (
        <g>
          <rect x="2" y="27" width="20" height="4" rx="1" fill="#f1e6d0" stroke={EDGE} strokeWidth=".5" />
          <path d="M3 27.5c0-5 4-8.5 9-8.5s9 3.5 9 8.5z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M6 24.5c2-1 4-1.4 6-1.4s4 .4 6 1.4" fill="none" stroke={accent} strokeWidth="1" />
        </g>
      );
    case 'bun':
      return (
        <g>
          <rect x="2" y="27" width="20" height="4" rx="1" fill="#f1e6d0" stroke={EDGE} strokeWidth=".5" />
          <ellipse cx="12" cy="24" rx="8.5" ry="5.5" fill={body} stroke={EDGE} strokeWidth={sw} />
          {[
            [9, 22],
            [12, 21],
            [15, 22.4],
            [10.5, 24.5],
            [13.6, 24.2],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r=".55" fill={accent} />
          ))}
        </g>
      );
    case 'croissant':
      return (
        <g>
          <rect x="2" y="27" width="20" height="4" rx="1" fill="#f1e6d0" stroke={EDGE} strokeWidth=".5" />
          <path d="M2.5 26c1-5 5-7.5 9.5-7.5s8.5 2.5 9.5 7.5c-2 .8-3.5.3-4.5-.7-1.2 1-3 1.4-5 1.4s-3.8-.4-5-1.4c-1 1-2.5 1.5-4.5.7z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M8 20.5 9.5 26 M12 19.5V26.5 M16 20.5 14.5 26" stroke={accent} strokeWidth=".8" />
        </g>
      );
    case 'cup':
      return (
        <g>
          <path d="M6.5 16h11l-1.2 15h-8.6z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="6" y="14.5" width="12" height="2" rx=".6" fill={accent} />
          <circle cx="12" cy="23" r="2.6" fill={accent} opacity=".9" />
        </g>
      );
    case 'tub':
      return (
        <g>
          <rect x="4" y="21" width="16" height="10" rx="1.2" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="4" y="21" width="16" height="2.4" fill={accent} />
          <rect x="7" y="25.5" width="10" height="3" rx="1" fill={accent} opacity=".75" />
        </g>
      );
    case 'cone':
      return (
        <g>
          <path d="M7 17h10l-2 14H9z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M8 20.5h8 M8.5 24h7 M9 27.5h6" stroke="#a8742f" strokeWidth=".6" />
          <path d="M6.5 17.5c0-3.5 2.5-6 5.5-6s5.5 2.5 5.5 6z" fill={accent} stroke={EDGE} strokeWidth={sw} />
        </g>
      );
    case 'wedge':
      return (
        <g>
          <path d="M3 30.5h18V19.5z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M3 30.5h18v-2.5H5.6z" fill={accent} opacity=".6" />
          <circle cx="15" cy="25" r="1.3" fill={accent} />
          <circle cx="18.3" cy="23.3" r=".8" fill={accent} />
        </g>
      );
    case 'box':
      return (
        <g>
          <rect x="4.5" y="9" width="15" height="22" rx="1" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="4.5" y="9" width="15" height="2.5" fill="#000" opacity=".15" />
          <rect x="4.5" y="16" width="15" height="6" fill={accent} />
          <rect x="7" y="25" width="10" height="2" rx="1" fill={accent} opacity=".6" />
        </g>
      );
    case 'jar':
      return (
        <g>
          <rect x="7" y="8" width="10" height="3.5" rx="1" fill={cap ?? '#333'} />
          <rect x="5.5" y="11" width="13" height="20" rx="2" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="5.5" y="16" width="13" height="8.5" fill={accent} />
          <path d="M8 14v15" stroke="#fff" strokeOpacity=".25" strokeWidth="1" strokeLinecap="round" />
        </g>
      );
    case 'dispenser':
      return (
        <g>
          <path d="M10 2.5h4v3h-4z" fill={cap ?? accent} />
          <path d="M9 5.5h6l1.5 3V30a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1V8.5z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <rect x="7.5" y="15" width="9" height="8" rx="1" fill={accent} />
          <circle cx="12" cy="19" r="1.8" fill={body} opacity=".7" />
        </g>
      );
    case 'rolls':
      return (
        <g>
          <rect x="3" y="14" width="18" height="17" rx="2" fill={body} stroke={EDGE} strokeWidth={sw} />
          <circle cx="8" cy="18.5" r="3" fill="none" stroke={accent} strokeWidth="1" />
          <circle cx="16" cy="18.5" r="3" fill="none" stroke={accent} strokeWidth="1" />
          <circle cx="8" cy="26.5" r="3" fill="none" stroke={accent} strokeWidth="1" />
          <circle cx="16" cy="26.5" r="3" fill="none" stroke={accent} strokeWidth="1" />
        </g>
      );
    case 'soap':
      return (
        <g>
          <rect x="4" y="23" width="16" height="8" rx="3" fill={body} stroke={EDGE} strokeWidth={sw} />
          <ellipse cx="12" cy="27" rx="4.5" ry="1.8" fill={accent} opacity=".8" />
        </g>
      );
    case 'banana':
      return (
        <g>
          <path d="M5 16c2 8 8 12.5 15 12.5-1-2-3-2.4-4.5-3-5-2-7.5-5.5-8.5-10z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M3.5 18c2.5 7 8 11.5 14.5 12-1-1.7-2.6-2.2-4-2.8C9 25 6.8 22 5.5 17.5z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M5 15.5l1.6-1" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
        </g>
      );
    case 'apple':
      return (
        <g>
          <path d="M12 21c-1.6-1.4-6-1.6-6.5 3 0 4 3 7 4.6 7 .9 0 1.2-.5 1.9-.5s1 .5 1.9.5c1.6 0 4.6-3 4.6-7-.5-4.6-4.9-4.4-6.5-3z" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M12 21v-2.5" stroke="#5d4037" strokeWidth="1" strokeLinecap="round" />
          <path d="M12.3 19.3c1-1.6 2.6-2 3.7-1.6-.6 1.4-2.2 2-3.7 1.6z" fill={accent} />
        </g>
      );
    case 'cucumber':
      return (
        <g>
          <rect x="3" y="21" width="18" height="5" rx="2.5" fill={body} stroke={EDGE} strokeWidth={sw} transform="rotate(-14 12 23.5)" />
          <rect x="4" y="26" width="17" height="4.6" rx="2.3" fill={body} stroke={EDGE} strokeWidth={sw} />
          <path d="M7 28h.01 M11 27.6h.01 M15 28.2h.01 M18 27.8h.01" stroke={accent} strokeWidth="1.2" strokeLinecap="round" />
        </g>
      );
  }
}

/** Фигура упаковки в координатах 24×32 (для вставки в SVG-сцену). */
export const ProductShape = memo(function ProductShape({ id }: { id: string }) {
  const sp = SPECS[id] ?? { shape: 'box', body: '#9aa0a6', accent: '#e0e0e0' };
  return <ShapeBody sp={sp} />;
});

/** Значок товара для панелей и таблиц. */
export function ProductIcon({ id, size = 22, className = '' }: { id: string; size?: number; className?: string }) {
  const name = PRODUCT_MAP[id]?.name;
  return (
    <svg className={`product-ico ${className}`} width={Math.round(size * 0.75)} height={size} viewBox="0 0 24 32" role="img" aria-label={name} focusable="false">
      <ProductShape id={id} />
    </svg>
  );
}

// Представитель категории — для фильтров и заголовков категорий
const CATEGORY_REP: Record<CategoryId, string> = {
  drinks: 'cola',
  snacks: 'chips',
  bakery: 'pie',
  dairy: 'milk',
  grocery: 'buckwheat',
  household: 'dish',
  produce: 'apple',
  frozen: 'pelmeni',
};

export function CategoryIcon({ id, size = 20 }: { id: CategoryId; size?: number }) {
  return <ProductIcon id={CATEGORY_REP[id]} size={size} />;
}
