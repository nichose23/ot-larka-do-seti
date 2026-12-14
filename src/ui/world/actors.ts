// Движок акторов сцены: покупатели, фургон, коробки. Живёт вне React: свои виртуальные часы
// (идут только при game.speed > 0), позиции пишутся прямо в DOM через transform.
// React перерисовывает только список фигур (появление/исчезновение), не каждый кадр.
import type { Camera } from './camera';
import { STREET_Y, type Layout, type Pt } from './layouts';

export type ActorKind = 'person' | 'van' | 'box';

type Target = Pt | (() => Pt);
type Step =
  | { k: 'move'; to: Target; v?: number; ease?: boolean }
  | { k: 'queue'; ci: number }
  | { k: 'wait'; t: number }
  | { k: 'do'; fn: () => void }
  | { k: 'fade'; t: number };

export interface Actor {
  id: number;
  kind: ActorKind;
  look: number;
  x: number;
  y: number;
  dir: 1 | -1;
  steps: Step[];
  si: number;
  st: number; // время в текущем шаге
  age: number;
  walking: boolean;
  bag: boolean;
  opacity: number;
  customer: boolean;
  dead: boolean;
  queue: number; // индекс кассы, в очереди которой стоит (-1 — нет)
  el: SVGGElement | null;
  legs: Element | null;
  bob: Element | null;
  bagEl: Element | null;
  shown: { walking: boolean; bag: boolean; t: string; o: string };
  ref: (el: SVGGElement | null) => void;
}

export interface FxSpec {
  kind: 'slip' | 'bubble';
  x: number;
  y: number;
  text: string;
  neg?: boolean;
  big?: boolean;
  pid?: string;
}

const WALK = 150; // единиц мира в секунду
const VAN_V = 420;

export function chequeWord(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'чек';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'чека';
  return 'чеков';
}

export class ActorEngine {
  actors: Actor[] = [];
  vt = 0;
  layout: Layout | null = null;
  cam: Camera | null = null;
  reduced = false;
  /** точка у полки товара (x центра слота) */
  slotPoint: (pid: string | undefined) => Pt = () => ({ x: 800, y: 600 });
  fmt: (k: number) => string = (k) => String(k);
  onList: () => void = () => {};
  onFx: (fx: FxSpec) => void = () => {};

  private seq = 0;
  private queues: Actor[][] = [[], []];
  private agg = { sum: 0, n: 0, t: 0 };
  private van = { count: 0, unshown: 0, last: -99, active: null as Actor | null };
  private timers: { at: number; fn: () => void }[] = [];
  private bubbleAt = new Map<string, number>();

  // ───── жизненный цикл ─────

  clear(): void {
    this.actors = [];
    this.queues = [[], []];
    this.agg = { sum: 0, n: 0, t: this.vt };
    this.van = { count: 0, unshown: 0, last: -99, active: null };
    this.timers = [];
    this.onList();
  }

  customers(): number {
    let n = 0;
    for (const a of this.actors) if (a.customer && !a.dead) n++;
    return n;
  }

  private edges(): { L: number; R: number } {
    const f = this.layout!.focus;
    const c = this.cam;
    const L = c ? Math.max(c.x - 60, f.x - 640) : f.x - 200;
    const R = c ? Math.min(c.x + c.w + 60, f.x + f.w + 640) : f.x + f.w + 200;
    return { L, R };
  }

  private make(kind: ActorKind, x: number, y: number, steps: Step[], customer: boolean): Actor {
    const a: Actor = {
      id: ++this.seq,
      kind,
      look: Math.floor(Math.random() * 1000),
      x,
      y,
      dir: 1,
      steps,
      si: 0,
      st: 0,
      age: 0,
      walking: false,
      bag: false,
      opacity: this.reduced ? 1 : 0,
      customer,
      dead: false,
      queue: -1,
      el: null,
      legs: null,
      bob: null,
      bagEl: null,
      shown: { walking: false, bag: false, t: '', o: '' },
      ref: () => {},
    };
    a.ref = (el) => {
      a.el = el;
      if (el) {
        a.legs = el.querySelector('.p-legs');
        a.bob = el.querySelector('.p-bob');
        a.bagEl = el.querySelector('.p-bag');
        a.shown = { walking: false, bag: false, t: '', o: '' };
        this.paint(a);
      }
    };
    this.actors.push(a);
    return a;
  }

  private spawned(): void {
    this.onList();
  }

  // ───── сценарии ─────

  private queueSpot(a: Actor, ci: number): Pt {
    const L = this.layout!;
    const base = L.counters[ci] ?? L.counters[0]!;
    const idx = Math.max(0, this.queues[ci]!.indexOf(a));
    return { x: base.x + idx * L.queueGap * L.queueDir, y: base.y };
  }

  private pickCounter(): number {
    const L = this.layout!;
    let best = 0;
    for (let i = 1; i < L.counters.length; i++) if (this.queues[i]!.length < this.queues[best]!.length) best = i;
    return best;
  }

  private enterSteps(): Step[] {
    const L = this.layout!;
    if (L.door === null) return [];
    return [
      { k: 'move', to: { x: L.door, y: STREET_Y } },
      { k: 'move', to: { x: L.door, y: L.counters[0]!.y } },
    ];
  }

  private exitSteps(a: Actor, toX: number): Step[] {
    const L = this.layout!;
    const out: Step[] = [];
    if (L.door !== null) {
      out.push({ k: 'move', to: { x: L.door, y: L.counters[0]!.y } });
      out.push({ k: 'move', to: { x: L.door, y: STREET_Y } });
    }
    out.push({ k: 'move', to: { x: toX, y: STREET_Y + ((a.id % 3) - 1) * 6 } });
    out.push({ k: 'fade', t: 0.3 });
    return out;
  }

  /** Покупка: с края улицы → (дверь) → полка товара → очередь в кассу → чек → выход с пакетом. */
  sale(productIds: string[], amount: number): void {
    const L = this.layout;
    if (!L) return;
    if (this.customers() >= L.limit) {
      this.agg.sum += amount;
      this.agg.n++;
      return;
    }
    const { L: le, R: re } = this.edges();
    const fromLeft = Math.random() < (L.door !== null ? 0.6 : 0.5);
    const sx = fromLeft ? le : re;
    const ex = Math.random() < 0.5 ? le : re;
    const shelf = this.slotPoint(productIds[0]);
    const floorY = L.door === null ? STREET_Y : L.counters[0]!.y;
    const ci = this.pickCounter();
    const a = this.make('person', sx, STREET_Y + ((this.seq % 3) - 1) * 6, [], true);
    const steps: Step[] = [
      ...this.enterSteps(),
      { k: 'move', to: { x: shelf.x + ((a.id % 3) - 1) * 8, y: floorY } },
      { k: 'wait', t: 0.6 },
      { k: 'do', fn: () => this.joinQueue(a, ci) },
      { k: 'queue', ci },
      { k: 'wait', t: 0.7 },
      {
        k: 'do',
        fn: () => {
          this.leaveQueue(a);
          a.bag = true;
          const p = L.slipAt[ci] ?? L.slipAt[0]!;
          this.onFx({ kind: 'slip', x: p.x, y: p.y, text: `+${this.fmt(amount)}` });
        },
      },
      ...this.exitSteps(a, ex),
    ];
    a.steps = steps;
    this.spawned();
  }

  /** Нет товара: подходит к пустому слоту, пузырь «Нет: …», уходит без пакета. */
  stockout(pid: string | undefined, short: string): void {
    const L = this.layout;
    if (!L) return;
    const shelf = this.slotPoint(pid);
    if (this.customers() >= L.limit - 1) {
      // фигур слишком много — показываем только пузырь над полкой (не чаще раза в 1,5 с на товар)
      const key = pid ?? '';
      const last = this.bubbleAt.get(key) ?? -99;
      if (this.vt - last < 1.5) return;
      this.bubbleAt.set(key, this.vt);
      this.onFx({ kind: 'bubble', x: shelf.x, y: shelf.y - 4, text: `Нет: ${short}`, neg: true, pid });
      return;
    }
    const { L: le, R: re } = this.edges();
    const fromLeft = Math.random() < 0.55;
    const sx = fromLeft ? le : re;
    const floorY = L.door === null ? STREET_Y : L.counters[0]!.y;
    const a = this.make('person', sx, STREET_Y, [], true);
    a.steps = [
      ...this.enterSteps(),
      { k: 'move', to: { x: shelf.x, y: floorY } },
      { k: 'wait', t: 0.3 },
      { k: 'do', fn: () => this.onFx({ kind: 'bubble', x: a.x, y: a.y - 118, text: `Нет: ${short}`, neg: true, pid }) },
      { k: 'wait', t: 1.7 },
      ...this.exitSteps(a, fromLeft ? le : re),
    ];
    this.spawned();
  }

  /** Очередь: подходит, видит очередь, пузырь «Очередь…», уходит. */
  queueLeave(): void {
    const L = this.layout;
    if (!L) return;
    if (this.customers() >= L.limit - 1) return;
    const { L: le, R: re } = this.edges();
    const fromLeft = Math.random() < 0.6;
    const sx = fromLeft ? le : re;
    const near = L.door !== null ? L.door + (fromLeft ? -46 : 46) : L.counters[0]!.x + (fromLeft ? -120 : 150);
    const a = this.make('person', sx, STREET_Y, [], true);
    a.steps = [
      { k: 'move', to: { x: near, y: STREET_Y + 4 } },
      { k: 'wait', t: 0.2 },
      { k: 'do', fn: () => this.onFx({ kind: 'bubble', x: a.x, y: a.y - 118, text: 'Очередь…', neg: true }) },
      { k: 'wait', t: 1.5 },
      { k: 'move', to: { x: sx, y: STREET_Y + 4 } },
      { k: 'fade', t: 0.3 },
    ];
    this.spawned();
  }

  /** Продажа игрока через панель: покупатель у кассы с чеком, затем уходит. */
  playerSale(amount: number): void {
    const L = this.layout;
    if (!L) return;
    const p = L.slipAt[0]!;
    this.onFx({ kind: 'slip', x: p.x, y: p.y, text: `+${this.fmt(amount)}`, big: true });
    if (this.customers() >= L.limit) return;
    const c = L.counters[0]!;
    const { L: le } = this.edges();
    const a = this.make('person', c.x + L.queueGap * 0.5 * L.queueDir, c.y, [], true);
    a.bag = true;
    a.opacity = 1;
    a.dir = (-L.queueDir) as 1 | -1;
    a.steps = [{ k: 'wait', t: 1.4 }, ...this.exitSteps(a, le)];
    this.spawned();
  }

  /** Поставка: суммы копятся, фургон приезжает не чаще раза в 3 с. immediate — показать чек сразу (пауза). */
  delivery(amount: number, immediate: boolean): void {
    const L = this.layout;
    if (!L) return;
    this.van.count++;
    if (immediate) {
      this.onFx({ kind: 'slip', x: L.bay.x, y: L.bay.y - 150, text: this.fmt(amount), neg: true, big: true });
    } else this.van.unshown += amount;
  }

  private spawnVan(): void {
    const L = this.layout!;
    const c = this.cam;
    const sx = c ? Math.min(c.x + c.w + 280, L.bay.x + 1100) : L.bay.x + 900;
    const ex = c ? Math.max(c.x - 300, L.bay.x - 1300) : L.bay.x - 1100;
    const sum = this.van.unshown;
    this.van.unshown = 0;
    this.van.count = 0;
    this.van.last = this.vt;
    const v = this.make('van', sx, L.bay.y, [], false);
    v.dir = 1;
    v.steps = [
      { k: 'move', to: { x: L.bay.x, y: L.bay.y }, v: VAN_V, ease: true },
      {
        k: 'do',
        fn: () => {
          if (sum !== 0) this.onFx({ kind: 'slip', x: L.bay.x, y: L.bay.y - 150, text: this.fmt(sum), neg: true, big: true });
          for (let i = 0; i < 3; i++) this.later(0.25 + i * 0.55, () => this.carryBox());
        },
      },
      { k: 'wait', t: 2.1 },
      { k: 'move', to: { x: ex, y: L.bay.y }, v: VAN_V },
      { k: 'fade', t: 0.2 },
    ];
    this.van.active = v;
    this.spawned();
  }

  private carryBox(): void {
    const L = this.layout;
    if (!L) return;
    const b = this.make('box', L.bay.x + 100, L.bay.y - 46, [], false);
    b.steps = [
      { k: 'move', to: { x: L.bay.x + 30, y: STREET_Y - 30 }, v: 170 },
      { k: 'move', to: { x: L.storage.x, y: L.storage.y }, v: 170 },
      { k: 'fade', t: 0.25 },
    ];
    this.spawned();
  }

  private later(dt: number, fn: () => void): void {
    this.timers.push({ at: this.vt + dt, fn });
  }

  private joinQueue(a: Actor, ci: number): void {
    const q = this.queues[ci] ?? this.queues[0]!;
    if (!q.includes(a)) q.push(a);
    a.queue = ci;
  }

  private leaveQueue(a: Actor): void {
    if (a.queue < 0) return;
    const q = this.queues[a.queue]!;
    const i = q.indexOf(a);
    if (i >= 0) q.splice(i, 1);
    a.queue = -1;
  }

  // ───── кадр ─────

  /** dtReal — секунды реального времени; speed — скорость игры (0 — пауза). */
  step(dtReal: number, speed: number): void {
    if (!this.layout) return;
    if (speed > 0) {
      const mult = speed >= 5 ? 1.6 : speed >= 2 ? 1.3 : 1;
      const dt = Math.min(0.1, dtReal) * mult;
      this.vt += dt;
      if (this.timers.length) {
        const due = this.timers.filter((t) => t.at <= this.vt);
        if (due.length) {
          this.timers = this.timers.filter((t) => t.at > this.vt);
          for (const t of due) t.fn();
        }
      }
      // агрегированные чеки (продажи сверх лимита фигур)
      if (this.agg.n > 0 && this.vt - this.agg.t >= 1.2) {
        const p = this.layout.slipAt[0]!;
        const n = this.agg.n;
        this.onFx({ kind: 'slip', x: p.x, y: p.y - 26, text: n > 1 ? `+${this.fmt(this.agg.sum)} · ${n} ${chequeWord(n)}` : `+${this.fmt(this.agg.sum)}`, big: n > 1 });
        this.agg = { sum: 0, n: 0, t: this.vt };
      } else if (this.agg.n === 0) this.agg.t = this.vt;
      // фургон: не чаще раза в 3 с
      const va = this.van.active;
      if (va && va.dead) this.van.active = null;
      if (!this.van.active && this.van.count > 0 && this.vt - this.van.last >= 3) this.spawnVan();

      let removed = false;
      for (const a of this.actors) {
        if (a.dead) continue;
        this.advance(a, dt);
        if (a.dead) {
          removed = true;
          this.leaveQueue(a);
        }
      }
      if (removed) {
        this.actors = this.actors.filter((a) => !a.dead);
        this.onList();
      }
    }
    for (const a of this.actors) this.paint(a);
  }

  private advance(a: Actor, dt: number): void {
    a.age += dt;
    if (a.opacity < 1 && a.steps[a.si]?.k !== 'fade') a.opacity = Math.min(1, a.opacity + dt / 0.35);
    let budget = 6;
    a.walking = false;
    while (budget-- > 0) {
      const s = a.steps[a.si];
      if (!s) {
        a.dead = true;
        return;
      }
      if (s.k === 'do') {
        s.fn();
        this.next(a);
        continue;
      }
      if (s.k === 'wait') {
        a.st += dt;
        if (a.st >= s.t) {
          this.next(a);
          continue;
        }
        return;
      }
      if (s.k === 'fade') {
        a.st += dt;
        a.opacity = Math.max(0, 1 - a.st / s.t);
        if (a.st >= s.t) a.dead = true;
        return;
      }
      if (s.k === 'move' || s.k === 'queue') {
        const tgt = s.k === 'queue' ? this.queueSpot(a, s.ci) : typeof s.to === 'function' ? s.to() : s.to;
        const dx = tgt.x - a.x;
        const dy = tgt.y - a.y;
        const dist = Math.hypot(dx, dy);
        let v = s.k === 'move' && s.v ? s.v : WALK;
        if (s.k === 'move' && s.ease) v = Math.min(v, 50 + dist * 2.4);
        const stepLen = v * dt;
        if (this.reduced || dist <= stepLen) {
          a.x = tgt.x;
          a.y = tgt.y;
          if (s.k === 'queue') {
            if (this.queues[s.ci]!.indexOf(a) === 0) {
              a.dir = (-this.layout!.queueDir) as 1 | -1;
              this.next(a);
              continue;
            }
            a.dir = (-this.layout!.queueDir) as 1 | -1;
            return;
          }
          this.next(a);
          if (this.reduced) continue;
          return;
        }
        a.x += (dx / dist) * stepLen;
        a.y += (dy / dist) * stepLen;
        if (Math.abs(dx) > 0.5 && a.kind === 'person') a.dir = dx > 0 ? 1 : -1;
        a.walking = a.kind === 'person';
        return;
      }
    }
  }

  private next(a: Actor): void {
    a.si++;
    a.st = 0;
  }

  private paint(a: Actor): void {
    const el = a.el;
    if (!el) return;
    const t = a.kind === 'person' ? `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) scale(${a.dir} 1)` : `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)})`;
    if (t !== a.shown.t) {
      el.setAttribute('transform', t);
      a.shown.t = t;
    }
    const o = a.opacity.toFixed(2);
    if (o !== a.shown.o) {
      el.setAttribute('opacity', o);
      a.shown.o = o;
    }
    const walking = a.walking && !this.reduced;
    if (walking !== a.shown.walking) {
      a.legs?.classList.toggle('legs-walk', walking);
      a.bob?.classList.toggle('actor-bob', walking);
      a.shown.walking = walking;
    }
    if (a.bag !== a.shown.bag) {
      if (a.bagEl) (a.bagEl as SVGGElement).style.display = a.bag ? '' : 'none';
      a.shown.bag = a.bag;
    }
  }
}
