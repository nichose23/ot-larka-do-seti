// Игровой мир — главный экран игры: SVG-сцена магазина «в разрезе» на весь экран под HUD.
// Камера вписывает здание и зону поставок в свободную от HUD часть экрана, по краям всегда фон.
// Поверх сцены — HTML-слой с чеками, пузырями и карточкой полки; на этапе 3 — карта района.
import './world.css';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { getStore, shortName } from '../../engine/game';
import type { GameState, Operation, VisualEvent } from '../../engine/types';
import { dayDate, fmtMoney } from '../../engine/util';
import { game, useGame } from '../../state/gameStore';
import { Icon } from '../components/Icon';
import { ProductIcon } from '../components/ProductIcon';
import { ui, useUi } from '../uiStore';
import { ActorEngine, type FxSpec } from './actors';
import { ActorsLayer } from './ActorsLayer';
import { BackLights, Lamps, Shade, Sky, Snowfall, StaticBack, X0, X1 } from './Backdrop';
import { fitCamera, toScreen, viewBoxOf, type Camera } from './camera';
import { DistrictMap } from './DistrictMap';
import { Kiosk } from './Kiosk';
import { LAYOUTS, ROOF_AD_H, ROOF_AD_W, sceneKind, type Layout, type Pt } from './layouts';
import { lightAt, seasonOf, type Light } from './light';
import { LocationDecor } from './LocationDecor';
import { BusStop, RoofAd, WorldCtx, type WorldCtxValue } from './parts';
import { ShelfPopover } from './ShelfPopover';
import { slotPoint } from './Shelves';
import { Shop } from './Shop';
import { Supermarket } from './Supermarket';
import { deliveryRect } from './zones';

/** Пиксели по краям контейнера, перекрытые HUD, нижней панелью и трекером цели. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface FxItem extends FxSpec {
  id: number;
}

const SkyMemo = memo(Sky);
const BUILDINGS = { kiosk: Kiosk, shop: Shop, super: Supermarket } as const;
const FX_MAX = 16;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [r, setR] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const h = () => setR(mq.matches);
    h();
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  return r;
}

function useSize(ref: RefObject<HTMLElement>): { W: number; H: number } {
  const [size, setSize] = useState({ W: 0, H: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const W = Math.round(r.width);
      const H = Math.round(r.height);
      setSize((p) => (p.W === W && p.H === H ? p : { W, H }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** Мир игры. Важное (здание + зона поставок) всегда попадает в свободный от insets прямоугольник. */
export function World({ insets }: { insets: Insets }) {
  const s = useGame() as GameState | null;
  if (!s || s.stores.length === 0) return <div className="world-root" />;
  return <WorldScene s={s} insets={insets} />;
}

function WorldScene({ s, insets }: { s: GameState; insets: Insets }) {
  const u = useUi();
  const rootRef = useRef<HTMLDivElement>(null);
  const { W, H } = useSize(rootRef);
  const reduced = useReducedMotion();
  const store = getStore(s, u.storeId) ?? s.stores[0]!;
  const mapMode = u.view === 'map' && s.stage >= 3;
  const kind = sceneKind(store);
  const layout = LAYOUTS[kind];
  const sceneKey = `${s.createdAt}:${store.id}:${kind}:${mapMode ? 'map' : 'store'}`;

  const cam = useMemo(
    () => fitCamera(W || 1, H || 1, insets, layout.focus),
    [W, H, insets.top, insets.right, insets.bottom, insets.left, layout], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // свет меняется плавно, но перерисовываем небо не чаще раза в 2 игровые минуты
  const lm = Math.floor(s.minute / 2) * 2;
  const light = useMemo(() => lightAt(lm), [lm]);
  const season = seasonOf(dayDate(s.day).getUTCMonth());
  const winter = season === 'snow';

  // ───── карточка полки ─────
  const [pop, setPop] = useState<{ pid: string; at: Pt } | null>(null);
  const openSlot = useCallback((pid: string, at: Pt) => setPop({ pid, at }), []);
  const closePop = useCallback(() => setPop(null), []);
  useEffect(() => {
    if (u.screen !== null) setPop(null);
  }, [u.screen]);
  useEffect(() => setPop(null), [sceneKey]);

  const ctx = useMemo<WorldCtxValue>(
    () => ({ ls: clamp(1 / cam.k, 0.55, 3.5), tagText: cam.k * layout.tagFont >= 6.5, winter, openSlot }),
    [cam.k, layout.tagFont, winter, openSlot],
  );

  // ───── акторы и эффекты ─────
  const engine = useMemo(() => new ActorEngine(), []);
  const [ver, setVer] = useState(0);
  const [fx, setFx] = useState<FxItem[]>([]);
  const fxSeq = useRef(0);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const removeFx = useCallback((id: number) => setFx((l) => l.filter((f) => f.id !== id)), []);

  engine.layout = layout;
  engine.cam = cam;
  engine.reduced = reduced;
  engine.slotPoint = (pid) => slotPoint(layout, store.assortment, pid);
  engine.fmt = (k) => fmtMoney(k);
  engine.onList = () => setVer((v) => v + 1);
  engine.onFx = (f) => {
    const id = ++fxSeq.current;
    // соседние чеки чуть расходятся по горизонтали, чтобы не слипаться
    const x = f.kind === 'slip' && !f.big ? f.x + ((id % 3) - 1) * 16 : f.x;
    setFx((l) => [...l.slice(-(FX_MAX - 1)), { ...f, x, id }]);
    if (reducedRef.current) setTimeout(() => removeFx(id), 1800);
  };

  useEffect(() => {
    engine.clear();
    setFx([]);
  }, [engine, sceneKey]);

  // свой цикл кадров: виртуальные часы акторов идут только когда игра не на паузе
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      acc += Math.max(0, (t - last) / 1000);
      last = t;
      if (acc < 1 / 32) return; // не чаще ~30 кадров в секунду
      const dt = acc;
      acc = 0;
      engine.step(dt, game.sim?.running ? 0 : game.speed);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine]);

  // события движка в реальном времени
  const onVisual = useRef<(evs: VisualEvent[]) => void>(() => {});
  onVisual.current = (evs) => {
    if (mapMode) return;
    for (const e of evs) {
      if (e.storeId !== store.id) continue;
      if (e.type === 'sale') engine.sale(e.productIds ?? [], e.amount ?? 0);
      else if (e.type === 'stockout') {
        const pid = e.productIds?.[0];
        engine.stockout(pid, pid ? shortName(pid) : e.label ?? 'товара');
      } else if (e.type === 'queue') engine.queueLeave();
      else if (e.type === 'delivery' && e.source !== 'player') engine.delivery(-Math.abs(e.amount ?? 0), false);
      // automation дублирует delivery, customer приходит вместе с sale — не рисуем отдельно
    }
  };
  useEffect(() => game.onVisual((evs) => onVisual.current(evs)), []);

  // хвост журнала операций: закупки и ручные продажи игрока идут без visual-событий
  const opCursor = useRef({ key: '', seq: 0 });
  useEffect(() => {
    const ops = s.operations;
    const lastSeq = ops.length ? ops[ops.length - 1]!.seq : 0;
    const cur = opCursor.current;
    if (cur.key !== sceneKey) {
      opCursor.current = { key: sceneKey, seq: lastSeq };
      return;
    }
    if (lastSeq <= cur.seq) return;
    let i = ops.length - 1;
    while (i > 0 && ops[i - 1]!.seq > cur.seq) i--;
    const fresh = ops.slice(i);
    cur.seq = lastSeq;
    if (mapMode) return;
    for (const op of fresh) {
      if (op.storeId !== store.id || op.source !== 'player') continue;
      if (op.type === 'purchase') engine.delivery(-(op.total + feeOf(op, fresh, ops)), game.speed === 0);
      else if (op.type === 'sale') engine.playerSale(op.total);
    }
  });

  const allEmpty = store.assortment.every((pid) => (store.inventory[pid]?.qty ?? 0) === 0);
  const showHint = u.screen === null && !mapMode && allEmpty;
  const paused = game.speed === 0 || !!game.sim?.running;
  const ready = W > 0 && H > 0;
  const Building = BUILDINGS[kind];
  const slotH = layout.slots[0]?.h ?? 60;
  const slotW = layout.slots[0]?.w ?? 50;
  const popOk = pop && store.assortment.includes(pop.pid);
  const adProps = { adActive: store.marketingUntilDay >= s.day, adUntil: store.marketingUntilDay, onAd: () => ui.go('home') };

  return (
    <div ref={rootRef} className={`world-root${paused ? ' paused' : ''}${reduced ? ' reduced' : ''}`}>
      {ready && mapMode && <DistrictMap s={s} storeId={store.id} W={W} H={H} insets={insets} light={light} />}
      {ready && !mapMode && (
        <WorldCtx.Provider value={ctx}>
          <svg data-tut="world" data-scene={kind} data-look={store.look} data-store={store.id} className="scene-svg" viewBox={viewBoxOf(cam)} preserveAspectRatio="none" role="group" aria-label={`Сцена: ${store.name}`}>
            <SkyMemo light={light} />
            <StaticBack season={season} />
            <Shade amount={light.shade * 0.85} />
            <BackLights lights={light.lights} />
            <BusStop x={layout.stopX} ad={!layout.roofAd} {...adProps} />
            <LocationDecor locationId={store.locationId} layout={layout} lights={light.lights} />
            <Building s={s} store={store} layout={layout} lights={light.lights} attn={allEmpty} />
            {layout.roofAd && <RoofAd x={layout.roofAd.x} y={layout.roofAd.y} w={ROOF_AD_W} h={ROOF_AD_H} roofY={layout.sign.y - 22} {...adProps} />}
            <Lamps xs={layout.lamps} lights={light.lights} />
            <ActorsLayer engine={engine} version={ver} winter={winter} />
            <NightOverlay layout={layout} light={light} />
            {season === 'snow' && <Snowfall cam={cam} />}
          </svg>
          <div className="scene-fx">
            {fx.map((f) => (
              <FxNode key={f.id} f={f} cam={cam} onDone={removeFx} />
            ))}
            {popOk && (
              <ShelfPopover
                s={s}
                store={store}
                pid={pop.pid}
                anchor={(() => {
                  const a = toScreen(cam, pop.at.x, pop.at.y);
                  return { x: a.left, top: a.top, bottom: a.top + slotH * cam.k, half: (slotW / 2) * cam.k };
                })()}
                W={W}
                H={H}
                insets={insets}
                onClose={closePop}
              />
            )}
          </div>
          {showHint && <SceneHint cam={cam} layout={layout} />}
        </WorldCtx.Provider>
      )}
    </div>
  );
}

/** Стоимость доставки, связанная с закупкой (отдельная операция-расход). */
function feeOf(op: Operation, fresh: Operation[], ops: Operation[]): number {
  if (!op.linkedOpId) return 0;
  let f = fresh.find((o) => o.id === op.linkedOpId);
  if (!f) for (let i = ops.length - 1; i >= Math.max(0, ops.length - 40) && !f; i--) if (ops[i]!.id === op.linkedOpId) f = ops[i];
  return f && f.type === 'expense' ? f.total : 0;
}

/** Вечер: всё, кроме освещённого зала и вывески, темнеет; на тротуар падает тёплый свет витрины. */
/** Подсказка «Полки пустые»: внизу свободной области, но не поверх фургона и полок (иначе слева/справа/сверху). */
function SceneHint({ cam, layout }: { cam: Camera; layout: Layout }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w !== size.w || h !== size.h) setSize({ w, h });
  });
  const { free } = cam;
  const M = 12;
  const toRect = (r: { x: number; y: number; w: number; h: number }) => {
    const a = toScreen(cam, r.x, r.y);
    return { x: a.left, y: a.top, w: r.w * cam.k, h: r.h * cam.k };
  };
  const dz = deliveryRect(layout);
  const avoid = [toRect({ ...dz, y: dz.y - 30, h: dz.h + 30 }), toRect(layout.interior)];
  const hits = (x: number, y: number) =>
    avoid.some((r) => Math.min(x + size.w, r.x + r.w) - Math.max(x, r.x) > 0 && Math.min(y + size.h, r.y + r.h) - Math.max(y, r.y) > 0);
  const bottom = free.y + free.h - size.h - M;
  const cands = [
    { x: free.x + (free.w - size.w) / 2, y: bottom },
    { x: free.x + M, y: bottom },
    { x: free.x + free.w - size.w - M, y: bottom },
    { x: free.x + (free.w - size.w) / 2, y: free.y + M },
  ];
  const pos = size.w ? (cands.find((c) => c.x >= free.x && !hits(c.x, c.y)) ?? cands[0]!) : cands[0]!;
  return (
    <div
      ref={ref}
      className="plate scene-hint w-hint"
      role="status"
      style={{ left: Math.round(Math.max(8, pos.x)), top: Math.round(Math.max(8, pos.y)), bottom: 'auto', transform: 'none', maxWidth: Math.max(200, free.w - M * 2), visibility: size.w ? 'visible' : 'hidden' }}
    >
      <Icon name="truck" size={18} />
      <span className="w-hint-text">Полки пустые — нажмите на фургон, чтобы заказать товар</span>
      <button type="button" className="btn sm primary" onClick={() => ui.openTrade({ tab: 'buy' })}>
        Заказать
      </button>
    </div>
  );
}

function NightOverlay({ layout, light }: { layout: Layout; light: Light }) {
  const a = light.shade * 0.42;
  if (a < 0.01) return null;
  const lit = [layout.interior, layout.sign];
  if (layout.roofAd) lit.push({ ...layout.roofAd, w: ROOF_AD_W, h: ROOF_AD_H });
  const holes = lit.map((r) => `M${r.x} ${r.y} h${r.w} v${r.h} h${-r.w} Z`).join(' ');
  const { interior: it } = layout;
  return (
    <g pointerEvents="none" aria-hidden="true">
      <path d={`M${X0} -3000 H${X1} V3600 H${X0} Z ${holes}`} fillRule="evenodd" fill="#0f1a33" opacity={a} />
      {light.lights > 0.05 && (
        <g className="lamp-glow" opacity={light.lights}>
          <defs>
            <linearGradient id="w-spill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffd98a" stopOpacity="0.34" />
              <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect x={it.x} y={722} width={it.w} height={76} fill="url(#w-spill)" />
          <rect x={it.x} y={it.y} width={it.w} height={it.h} fill="#ffd98a" opacity={0.06} />
        </g>
      )}
    </g>
  );
}

function FxNode({ f, cam, onDone }: { f: FxItem; cam: Camera; onDone: (id: number) => void }) {
  const p = toScreen(cam, f.x, f.y);
  const style = { left: Math.round(p.left), top: Math.round(p.top) };
  const done = () => onDone(f.id);
  if (f.kind === 'slip')
    return (
      <div className={`fx-slip w-num${f.neg ? ' neg' : ''}${f.big ? ' big' : ''}`} style={style} onAnimationEnd={done}>
        {f.text}
      </div>
    );
  return (
    <div className={`fx-bubble${f.neg ? ' neg' : ''}`} style={style} onAnimationEnd={done}>
      {f.pid ? <ProductIcon id={f.pid} size={20} /> : <Icon name="users" size={16} />}
      <span>{f.text}</span>
    </div>
  );
}
