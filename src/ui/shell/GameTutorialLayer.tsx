// Слой обучения: рамка вокруг цели шага (.tut-shade, не блокирует мир) и одна карточка (.tut-card) рядом с ней.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { game, useGame } from '../../state/gameStore';
import { ui, useUi } from '../uiStore';
import { Icon } from '../components/Icon';
import { CLOSE_MINUTE, OPEN_MINUTE } from '../../engine/catalog';
import { TUT_TOTAL, firstPlayerPurchaseSeq, hasSaleAfter, tutorial, useTutorial, type TutStepId } from './tutorialStore';
import './guide.css';

interface StepDef {
  title: string;
  text: string;
  /** CSS-селекторы цели по приоритету: берётся первый видимый элемент */
  targets: string[];
}

const tut = (name: string) => `[data-tut="${name}"]`;

const STEPS: Record<TutStepId, StepDef> = {
  world: {
    title: 'Твой первый ларёк',
    text: 'Это твой первый ларёк. Здесь приходят покупатели, идут продажи и растёт бизнес.',
    targets: [tut('world')],
  },
  purchase: {
    title: 'Первая закупка',
    text: 'Открой Поставки и закажи партию товара. Покупатели берут только то, что лежит на полках.',
    targets: [tut('dock-trade'), tut('dock-more')],
  },
  speed: {
    title: 'Запусти время',
    text: 'Запусти время — покупатели начнут приходить. Если ждать долго, ускорь его.',
    targets: [tut('speed'), tut('speed-mobile')],
  },
  stock: {
    title: 'Следи за остатками',
    text: 'Пустая полка — потерянный покупатель. Остатки видны на Складе, а о нехватке товара сообщат уведомления в колокольчике.',
    targets: [tut('dock-products'), tut('dock-more')],
  },
  goal: {
    title: 'Выполняй цели',
    text: 'Выполняй цели — откроешь магазин, а потом и сеть. Нажми на требование, чтобы перейти к делу.',
    targets: [tut('goal'), '.goal-pill'],
  },
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MARGIN = 8;
const GAP = 14;
const MOBILE_MAX = 899;

function visibleRect(el: Element | null): DOMRect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null; // скрыт CSS (display: none) или свернут
  const W = window.innerWidth;
  const H = window.innerHeight;
  if (r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return null;
  return r;
}

function findTarget(selectors: string[]): Box | null {
  for (const sel of selectors) {
    const els = document.querySelectorAll(sel);
    for (const el of Array.from(els)) {
      const r = visibleRect(el);
      if (!r) continue;
      // Рамка не выходит за экран (цель «мир» занимает весь экран)
      const x = Math.max(4, r.left);
      const y = Math.max(4, r.top);
      const right = Math.min(window.innerWidth - 4, r.right);
      const bottom = Math.min(window.innerHeight - 4, r.bottom);
      return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
    }
  }
  return null;
}

function dockTop(): number {
  const d = visibleRect(document.querySelector('.dock'));
  return d ? d.top : window.innerHeight - 72;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Позиция карточки: рядом с целью, не выходя за экран; без цели — внизу по центру над dock. */
function placeCard(target: Box | null, cw: number, ch: number, drawerOpen: boolean): { left: number; top: number } {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const maxLeft = Math.max(MARGIN, W - cw - MARGIN);
  const maxTop = Math.max(MARGIN, H - ch - MARGIN);
  const bottomCenter = () => {
    // При открытой панели справа (десктоп) карточка уходит влево, чтобы не закрывать панель
    const left = drawerOpen && W > MOBILE_MAX ? MARGIN + 4 : (W - cw) / 2;
    return { left: clamp(left, MARGIN, maxLeft), top: clamp(dockTop() - ch - GAP, MARGIN, maxTop) };
  };
  if (!target) return bottomCenter();
  // Крупная цель (весь мир) — карточка поверх неё внизу
  if (target.w * target.h > W * H * 0.45) return bottomCenter();
  const cx = target.x + target.w / 2;
  const hLeft = clamp(cx - cw / 2, MARGIN, maxLeft);
  const below = target.y + target.h + GAP;
  const above = target.y - GAP - ch;
  const preferBelow = target.y + target.h / 2 < H / 2;
  const fitsBelow = below + ch <= H - MARGIN;
  const fitsAbove = above >= MARGIN;
  if (preferBelow && fitsBelow) return { left: hLeft, top: below };
  if (fitsAbove) return { left: hLeft, top: above };
  if (fitsBelow) return { left: hLeft, top: below };
  const vTop = clamp(target.y + target.h / 2 - ch / 2, MARGIN, maxTop);
  if (target.x + target.w + GAP + cw <= W - MARGIN) return { left: target.x + target.w + GAP, top: vTop };
  if (target.x - GAP - cw >= MARGIN) return { left: target.x - GAP - cw, top: vTop };
  return bottomCenter();
}

function sameBox(a: Box | null, b: Box | null): boolean {
  if (!a || !b) return a === b;
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
}

export function TutorialLayer() {
  const t = useTutorial();
  if (!t.active) return null;
  return <TutorialCard step={t.step} id={t.id} completed={t.completed} />;
}

function TutorialCard({ step, id, completed }: { step: number; id: TutStepId; completed: TutStepId[] }) {
  const s = useGame();
  const { screen } = useUi();
  const def = STEPS[id];
  const cardRef = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [mobile, setMobile] = useState(() => window.innerWidth <= MOBILE_MAX);

  // ── Автоматическое выполнение шагов по реальному состоянию игры ──
  const purchaseSeq = firstPlayerPurchaseSeq(s);
  const purchased = purchaseSeq != null;
  const running = game.speed > 0;
  const soldAfter = purchased && hasSaleAfter(s, purchaseSeq);
  const stepDone =
    completed.includes(id) || (id === 'purchase' && purchased) || (id === 'speed' && running && soldAfter);

  useEffect(() => {
    if (id === 'purchase' && purchased) tutorial.complete('purchase');
    if (id === 'speed' && running && soldAfter) tutorial.complete('speed');
  }, [id, purchased, running, soldAfter]);

  // Шаг 2 при открытых Поставках: подсказка в карточке без подсветки dock
  const tradeOpen = id === 'purchase' && screen === 'trade';
  const drawerOpen = screen !== null;
  // На телефоне открытая панель занимает почти весь экран — карточка сворачивается в полоску сверху
  const compact = mobile && drawerOpen;
  const selectors = tradeOpen || compact ? [] : def.targets;
  const selKey = selectors.join('|');

  // ── Позиционирование: RAF пока шаг активен + resize + ResizeObserver карточки ──
  const stateRef = useRef({ target: null as Box | null, pos: null as { left: number; top: number } | null });
  useLayoutEffect(() => {
    let raf = 0;
    const update = () => {
      const isMobile = window.innerWidth <= MOBILE_MAX;
      setMobile((m) => (m === isMobile ? m : isMobile));
      const tg = selectors.length ? findTarget(selectors) : null;
      const card = cardRef.current;
      const cw = card ? card.offsetWidth : 360;
      const ch = card ? card.offsetHeight : 180;
      const p = compact ? { left: clamp((window.innerWidth - cw) / 2, MARGIN, Math.max(MARGIN, window.innerWidth - cw - MARGIN)), top: 6 } : placeCard(tg, cw, ch, drawerOpen);
      const prev = stateRef.current;
      if (!sameBox(prev.target, tg)) {
        prev.target = tg;
        setTarget(tg);
      }
      if (!prev.pos || Math.abs(prev.pos.left - p.left) > 0.5 || Math.abs(prev.pos.top - p.top) > 0.5) {
        prev.pos = p;
        setPos(p);
      }
    };
    const loop = () => {
      update();
      raf = requestAnimationFrame(loop);
    };
    loop();
    window.addEventListener('resize', update);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && cardRef.current) {
      ro = new ResizeObserver(update);
      ro.observe(cardRef.current);
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey, compact, drawerOpen, step]);

  // ── Текст и действия шага ──
  let text = def.text;
  let wait: string | null = null;
  let action: { label: string; run: () => void } | null = null;
  if (id === 'purchase') {
    if (purchased) wait = null;
    else if (tradeOpen) {
      text = 'Выбери поставщика, отметь товары и количество, затем оформи заказ.';
      wait = 'Ждём первую закупку';
    } else {
      wait = 'Ждём первую закупку';
      action = { label: 'Открыть поставки', run: () => ui.openTrade({ tab: 'buy' }) };
    }
  } else if (id === 'speed') {
    if (!running) {
      action = { label: 'Запустить время', run: () => game.setSpeed(1) };
      wait = 'Время на паузе';
    } else if (!soldAfter && !stepDone) wait = s.minute < OPEN_MINUTE || s.minute >= CLOSE_MINUTE ? 'Ларёк закрыт — ждём утра' : 'Ждём первого покупателя';
  } else if (id === 'stock') {
    if (!document.querySelector(tut('dock-products')) && document.querySelector(tut('dock-more'))) text += ' Склад — в меню «Ещё».';
    action = { label: 'Открыть склад', run: () => ui.go('products') };
  }

  const last = step >= TUT_TOTAL - 1;
  const auto = id === 'purchase' || id === 'speed';
  const nextLabel = last ? 'Готово' : 'Далее';
  // Пока автоматический шаг не выполнен, главная кнопка — действие шага; иначе — «Далее»
  const actionPrimary = !!action && auto && !stepDone;
  const showAction = !!action && (!auto || !stepDone);

  const cardStyle: CSSProperties = {
    position: 'fixed',
    left: pos ? pos.left : -9999,
    top: pos ? pos.top : -9999,
    visibility: pos ? 'visible' : 'hidden',
  };

  return (
    <>
      {target && (
        <div
          className="tut-shade tut-fixed"
          aria-hidden="true"
          style={{ position: 'fixed', left: target.x, top: target.y, width: target.w, height: target.h }}
        />
      )}
      <div
        ref={cardRef}
        className={`plate tut-card${compact ? ' tut-compact' : ''}`}
        style={cardStyle}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tut-title"
      >
        {compact ? (
          <div className="tut-compact-row">
            <span className="tut-step">
              {step + 1}/{TUT_TOTAL}
            </span>
            <span id="tut-title" className="tut-compact-text">
              {tradeOpen ? 'Отметь товары и оформи заказ' : def.title}
            </span>
            {stepDone || !auto ? (
              <button className="btn primary xs" onClick={() => tutorial.next()}>
                {nextLabel}
              </button>
            ) : (
              <span className="tut-dot" aria-hidden="true" />
            )}
            <button className="icon-btn ghost tut-x" title="Пропустить обучение" aria-label="Пропустить обучение" onClick={() => tutorial.skip()}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ) : (
          <>
            <div className="tut-step">
              Шаг {step + 1} из {TUT_TOTAL}
            </div>
            <h3 id="tut-title">{def.title}</h3>
            <p>{text}</p>
            {stepDone && auto ? (
              <div className="tut-wait tut-ok">
                <Icon name="check" size={14} /> Готово
              </div>
            ) : wait ? (
              <div className="tut-wait">
                <span className="tut-dot" aria-hidden="true" /> {wait}
              </div>
            ) : null}
            <div className="tut-progress" aria-hidden="true">
              {Array.from({ length: TUT_TOTAL }, (_, i) => (
                <i key={i} className={i <= step ? 'on' : ''} />
              ))}
            </div>
            <div className="tut-actions">
              <button className="btn ghost xs" onClick={() => tutorial.skip()}>
                Пропустить обучение
              </button>
              <span className="tut-spacer" />
              {step > 0 && (
                <button className="btn sm" onClick={() => tutorial.back()}>
                  Назад
                </button>
              )}
              {showAction && action && (
                <button className={`btn sm ${actionPrimary ? 'primary' : ''}`} onClick={action.run}>
                  {action.label}
                </button>
              )}
              <button className={`btn sm ${actionPrimary ? '' : 'primary'}`} onClick={() => (last ? tutorial.finish() : tutorial.next())}>
                {nextLabel}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
