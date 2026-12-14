// Карточка товара у полки: остаток, цена, продажи за сегодня (по сети), автозаказ и быстрые действия.
// HTML-слой поверх сцены; позиционируется около слота и не выходит за свободную часть экрана,
// на телефоне — по центру снизу над нижней панелью.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CATEGORIES, PRODUCT_MAP } from '../../engine/catalog';
import type { GameState, Store } from '../../engine/types';
import { fmtMoney } from '../../engine/util';
import { Icon } from '../components/Icon';
import { ProductIcon } from '../components/ProductIcon';
import { ui } from '../uiStore';
import type { Insets } from './World';

export interface PopoverAnchor {
  /** центр слота по горизонтали, px контейнера */
  x: number;
  /** верх и низ слота, px контейнера */
  top: number;
  bottom: number;
  /** полуширина слота, px */
  half: number;
}

const CARD_W = 260;
const GAP = 10;
const EDGE = 8;

export function ShelfPopover({
  s,
  store,
  pid,
  anchor,
  W,
  H,
  insets,
  onClose,
}: {
  s: GameState;
  store: Store;
  pid: string;
  anchor: PopoverAnchor;
  W: number;
  H: number;
  insets: Insets;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  const p = PRODUCT_MAP[pid];
  const qty = store.inventory[pid]?.qty ?? 0;
  const price = s.prices[pid] ?? p?.baseRetail ?? 0;
  const soldToday = s.dailySales[s.day]?.[pid] ?? 0;
  const rule = s.rules.find((r) => r.storeId === store.id && r.productId === pid);

  // высота карточки нужна для размещения: меряем после отрисовки
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.offsetHeight !== h) setH(el.offsetHeight);
  });

  // закрытие: клик вне карточки и Esc (на window, в фазе всплытия — модальные окна перехватят Esc раньше)
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = ref.current;
      if (el && e.target instanceof Node && el.contains(e.target)) return;
      closeRef.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, []);

  // фокус в карточку — чтобы с клавиатуры сразу попасть на кнопки. До измерения карточка скрыта
  // (visibility: hidden не принимает фокус), поэтому фокусируем после появления; при закрытии
  // возвращаем фокус туда, откуда карточку открыли (слот), если фокус оставался в ней.
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current = document.activeElement;
    return () => {
      const el = opener.current;
      const a = document.activeElement;
      const lost = !a || a === document.body || !a.isConnected;
      if (lost && (el instanceof HTMLElement || el instanceof SVGElement) && el.isConnected) el.focus({ preventScroll: true });
    };
  }, []);
  const shown = h > 0;
  useEffect(() => {
    if (shown) ref.current?.focus({ preventScroll: true });
  }, [pid, shown]);

  const cardW = Math.min(CARD_W, W - EDGE * 2);
  const phone = W < 640;
  let left: number;
  let top: number;
  if (phone) {
    // низ над панелью; если так закроем сам слот, а сверху слот виден — верх под HUD
    left = Math.round((W - cardW) / 2);
    const low = H - Math.max(0, insets.bottom) - h - EDGE;
    const high = Math.max(0, insets.top) + EDGE;
    top = low < anchor.bottom && high + h <= anchor.top ? high : low;
  } else {
    // порядок: над слотом → под слотом → сбоку (справа/слева); всё в пределах свободной области
    const minX = Math.max(EDGE, insets.left + EDGE);
    const maxX = Math.min(W - cardW - EDGE, W - insets.right - cardW - EDGE);
    const clampX = (x: number) => (maxX >= minX ? Math.min(Math.max(x, minX), maxX) : Math.max(EDGE, Math.min(x, W - cardW - EDGE)));
    const minY = Math.max(EDGE, insets.top + EDGE);
    const maxY = H - Math.max(0, insets.bottom) - h - EDGE;
    const centered = clampX(anchor.x - cardW / 2);
    if (anchor.top - h - GAP >= minY) {
      top = anchor.top - h - GAP;
      left = centered;
    } else if (anchor.bottom + GAP <= maxY) {
      top = anchor.bottom + GAP;
      left = centered;
    } else {
      top = Math.max(minY, Math.min((anchor.top + anchor.bottom) / 2 - h / 2, maxY));
      const right = anchor.x + anchor.half + GAP;
      const leftSide = anchor.x - anchor.half - GAP - cardW;
      if (right + cardW <= W - Math.max(0, insets.right) - EDGE) left = right;
      else if (leftSide >= Math.max(0, insets.left) + EDGE) left = leftSide;
      else left = centered;
    }
  }
  top = Math.max(EDGE, top);

  const cat = p ? CATEGORIES[p.category]?.name : '';
  const stockCls = qty === 0 ? 'neg' : qty < 6 ? 'warn' : '';
  const auto = rule ? (rule.enabled ? `включён: при остатке ≤ ${rule.minStock} — заказ ${rule.orderQty} шт.` : 'выключен') : 'не настроен';
  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };

  return (
    <div
      ref={ref}
      className="plate shelf-pop w-pop"
      role="dialog"
      aria-label={`Товар: ${p?.name ?? pid}`}
      tabIndex={-1}
      style={{ left: Math.round(left), top: Math.round(top), width: cardW, visibility: h ? 'visible' : 'hidden' }}
    >
      <div className="sp-head">
        <span className="sp-ico">
          <ProductIcon id={pid} size={34} />
        </span>
        <div className="sp-title">
          <div className="sp-name">{p?.name ?? pid}</div>
          {cat && <div className="sp-cat">{cat}</div>}
        </div>
        <button type="button" className="btn ghost xs sp-close" aria-label="Закрыть" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <dl className="kv">
        <dt>Остаток</dt>
        <dd className={`num ${stockCls}`}>{qty === 0 ? 'нет в наличии' : `${qty} шт.`}</dd>
        <dt>Цена</dt>
        <dd className="num">{fmtMoney(price)}</dd>
        <dt>Продано сегодня</dt>
        <dd className="num">
          {soldToday} шт. <span className="muted">по сети</span>
        </dd>
        <dt>Автозаказ</dt>
        <dd className={rule?.enabled ? 'pos' : 'muted'}>{auto}</dd>
      </dl>
      <div className="sp-actions">
        <button type="button" className="btn sm primary wide" onClick={go(() => ui.openTrade({ tab: 'buy', productId: pid }))}>
          <Icon name="truck" size={16} />
          Закупить
        </button>
        <button type="button" className="btn sm" onClick={go(() => ui.openAutomation({ productId: pid, storeId: store.id }))}>
          <Icon name="bot" size={16} />
          Автозаказ
        </button>
        <button type="button" className="btn sm" onClick={go(() => ui.openProducts({ productId: pid }))}>
          <Icon name="tag" size={16} />
          Цена и склад
        </button>
      </div>
    </div>
  );
}
