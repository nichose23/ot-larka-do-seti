// Трекер текущей цели (слева под HUD; на узких экранах — кнопка «Цель: 2/3»), строка «Совет» и баннер нового этапа.
import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_STORES, OPEN_MINUTE, STAGE_NAMES } from '../../engine/catalog';
import { computeMetrics } from '../../engine/finance';
import { absMinute, getStore, shortName, stockUnits } from '../../engine/game';
import { openStoreCost, stageGoal, staffCount, type Requirement } from '../../engine/progression';
import type { GameState, StageId, Store } from '../../engine/types';
import { fmtMoney, fmtMoneyShort, fmtNum } from '../../engine/util';
import { useGame } from '../../state/gameStore';
import { Icon } from '../components/Icon';
import { Progress } from '../components/common';
import { ui, useUi } from '../uiStore';
import './guide.css';

const PREFIX = 'ot-larka-do-seti:';
const TOTAL_STAGES = 3;

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* хранилище недоступно */
  }
}

/** Значение из localStorage, привязанное к текущей игре (createdAt). */
function useGameLocal(name: string, createdAt: number, fallback: string): [string, (v: string) => void] {
  const key = `${PREFIX}${name}:${createdAt}`;
  const [state, setState] = useState(() => ({ key, value: lsGet(key) ?? fallback }));
  const current = state.key === key ? state.value : lsGet(key) ?? fallback;
  if (state.key !== key) setState({ key, value: current });
  const set = (v: string) => {
    lsSet(key, v);
    setState({ key, value: v });
  };
  return [current, set];
}

// ───── Модель цели ─────

interface GoalReq {
  id: string;
  label: string;
  hint: string;
  current: number;
  target: number;
  kind: 'money' | 'count';
  done: boolean;
  go: () => void;
}

interface GoalModel {
  stage: StageId;
  kicker: string;
  title: string;
  reqs: GoalReq[];
  ready: boolean;
  complete: boolean; // сеть построена — целей больше нет
  action: string | null;
  runAction: (() => void) | null;
  unlocks: string[];
  cost: number;
  cashDone: boolean;
  pill: string;
}

function reqTarget(r: Requirement): () => void {
  switch (r.id) {
    case 'rev':
    case 'cust':
      return () => ui.close(); // торговля идёт в мире
    case 'cash':
    case 'net7':
      return () => ui.go('finance');
    case 'staff':
      return () => ui.go('staff');
    default:
      return () => ui.go('growth');
  }
}

function lowerFirst(t: string): string {
  return t ? t[0]!.toLowerCase() + t.slice(1) : t;
}

function buildGoal(s: GameState): GoalModel {
  const kicker = `Этап ${s.stage} из ${TOTAL_STAGES} · ${STAGE_NAMES[s.stage]}`;
  const goal = stageGoal(s);
  if (goal) {
    const reqs: GoalReq[] = goal.requirements.map((r) => ({ ...r, go: reqTarget(r) }));
    const done = reqs.filter((r) => r.done).length;
    return {
      stage: s.stage,
      kicker,
      title: `Следующая цель — ${lowerFirst(goal.title)}`,
      reqs,
      ready: goal.ready,
      complete: false,
      action: goal.action,
      // Этап 1 — экран развития с подтверждением переезда; этап 2 — сразу окно открытия точки
      runAction: () => ui.openGrowth(s.stage === 1 ? {} : { openStore: true }),
      unlocks: goal.unlocks,
      cost: goal.cost,
      cashDone: reqs.find((r) => r.id === 'cash')?.done ?? false,
      pill: `Цель: ${done}/${reqs.length}`,
    };
  }
  // Этап 3: цель сети — магазины до MAX_STORES
  const main = s.stores[0]!;
  const n = s.stores.length;
  const complete = n >= MAX_STORES;
  const cost = openStoreCost(s);
  const reqs: GoalReq[] = [
    {
      id: 'stores',
      label: 'Магазинов в сети',
      hint: `Открой до ${MAX_STORES} точек в разных районах`,
      current: n,
      target: MAX_STORES,
      kind: 'count',
      done: complete,
      go: () => ui.go('growth'),
    },
  ];
  if (!complete)
    reqs.push({
      id: 'cash',
      label: 'Деньги на открытие точки',
      hint: `Деньги главного магазина: ремонт, оборудование и вывеска новой точки`,
      current: main.cash,
      target: cost,
      kind: 'money',
      done: main.cash >= cost,
      go: () => ui.go('finance'),
    });
  const ready = !complete && main.cash >= cost;
  return {
    stage: s.stage,
    kicker,
    title: complete ? 'Сеть построена' : 'Следующая цель — новая точка',
    reqs,
    ready,
    complete,
    action: complete ? null : 'Открыть точку',
    runAction: complete ? null : () => ui.openGrowth({ openStore: true }),
    unlocks: [],
    cost,
    cashDone: !complete && main.cash >= cost,
    pill: `Магазинов: ${n}/${MAX_STORES}`,
  };
}

// ───── Советы ─────

interface Advice {
  id: string;
  key: string; // меняется со сменой ситуации — скрытый совет снова появится
  text: string;
  run: () => void;
}

/** Инкрементальный индекс закупок по магазинам (журнал только дописывается). */
let restockIdx = { createdAt: -1, upTo: 0, manual: {} as Record<string, number>, any: {} as Record<string, number> };
function restockInfo(s: GameState, storeId: string): { lastManualAbs: number | null; lastAnySeq: number } {
  if (restockIdx.createdAt !== s.createdAt || restockIdx.upTo > s.operations.length) restockIdx = { createdAt: s.createdAt, upTo: 0, manual: {}, any: {} };
  const ops = s.operations;
  for (let i = restockIdx.upTo; i < ops.length; i++) {
    const op = ops[i]!;
    if (op.type !== 'purchase') continue;
    restockIdx.any[op.storeId] = op.seq;
    if (op.source === 'player' || op.source === 'automation' || op.source === 'buyer') restockIdx.manual[op.storeId] = op.day * 1440 + op.minute;
  }
  restockIdx.upTo = ops.length;
  return { lastManualAbs: restockIdx.manual[storeId] ?? null, lastAnySeq: restockIdx.any[storeId] ?? 0 };
}

function buildAdvice(s: GameState, st: Store, goal: GoalModel, yesterdayNet: number | null): Advice[] {
  const out: Advice[] = [];
  const { lastManualAbs, lastAnySeq } = restockInfo(s, st.id);
  const multi = s.stores.length > 1;
  const where = multi ? ` (${st.name})` : '';

  // 1. Полки пустые
  if (stockUnits(st) === 0) {
    out.push({ id: 'empty', key: `empty:${st.id}:${lastAnySeq}`, text: `Полки пустые${where}: закажи товар в Поставках`, run: () => ui.openTrade({ tab: 'buy' }) });
  } else {
    // 2. Товар на нуле
    const zero = st.assortment.filter((pid) => (st.inventory[pid]?.qty ?? 0) <= 0);
    if (zero.length) {
      const first = zero[0]!;
      const more = zero.length > 1 ? ` и ещё ${zero.length - 1}` : '';
      out.push({
        id: 'out',
        key: `out:${st.id}:${zero.join(',')}`,
        text: `Пополни: ${shortName(first)}${more} — товар закончился`,
        run: () => ui.openTrade({ tab: 'buy', productId: first }),
      });
    }
  }

  // 3. Больше игрового дня без закупок игрока и автозаказа
  const since = lastManualAbs ?? st.openedDay * 1440 + OPEN_MINUTE;
  if (absMinute(s) - since > 1440) {
    const hasRules = s.rules.some((r) => r.storeId === st.id && r.enabled);
    out.push({
      id: 'noorder',
      key: `noorder:${st.id}:${since}`,
      text: hasRules ? 'Закупок не было больше дня: проверь правила автозаказа' : 'Настрой автозаказ — товар будет приходить сам',
      run: () => ui.go('automation'),
    });
  }

  // 4. Вчера работали в минус
  if (yesterdayNet != null && yesterdayNet < 0) {
    out.push({
      id: 'loss',
      key: `loss:${s.day}`,
      text: `${multi ? 'Сеть работает' : 'Магазин работает'} в минус: проверь цены и расходы`,
      run: () => ui.go('analytics'),
    });
  }

  // 5. Этап 2: команда нужна для цели (на этапе 1 найм недоступен — не советуем)
  if (s.stage === 2 && staffCount(s) === 0) {
    out.push({ id: 'hire', key: 'hire', text: 'Найми первого сотрудника — это условие цели', run: () => ui.go('staff') });
  }

  // 6. Свободные деньги — реклама
  const main = s.stores[0]!;
  if (!goal.complete && goal.cashDone && main.cash > goal.cost * 2 && main.marketingUntilDay < s.day) {
    out.push({
      id: 'ads',
      key: `ads:${main.id}:${main.marketingUntilDay}`,
      text: 'Свободные деньги: можно запустить рекламу',
      run: () => {
        if (st.id !== main.id) ui.setStore(main.id);
        ui.go('home');
      },
    });
  }
  return out;
}

// ───── Компоненты ─────

function doneCount(g: GoalModel): string {
  const d = g.reqs.filter((r) => r.done).length;
  return `Выполнено ${d} из ${g.reqs.length}`;
}

function ReqValue({ r }: { r: GoalReq }) {
  if (r.kind === 'money') {
    return (
      <span className="goal-req-val num">
        {fmtMoneyShort(r.current)} / {fmtMoneyShort(r.target)}
      </span>
    );
  }
  return (
    <span className="goal-req-val num">
      {fmtNum(r.current)} / {fmtNum(r.target)}
    </span>
  );
}

function reqTitle(r: GoalReq): string {
  const v = r.kind === 'money' ? `${fmtMoney(r.current)} из ${fmtMoney(r.target)}` : `${fmtNum(r.current)} из ${fmtNum(r.target)}`;
  return `${r.label}: ${v}. ${r.hint}`;
}

export function GoalTracker() {
  const s = useGame();
  const { storeId } = useUi();
  const [open, setOpen] = useState(false); // узкие экраны: трекер раскрыт из кнопки-таблетки
  const goal = buildGoal(s);
  const store = getStore(s, storeId) ?? s.stores[0]!;

  // Подсветка только что выполненных требований — один раз на переход «не выполнено → выполнено»
  const prevDone = useRef<{ stage: number; done: Record<string, boolean> } | null>(null);
  const [justDone, setJustDone] = useState<string[]>([]);
  const doneSig = goal.reqs.map((r) => `${r.id}:${r.done ? 1 : 0}`).join('|');
  useEffect(() => {
    const now: Record<string, boolean> = {};
    for (const r of goal.reqs) now[r.id] = r.done;
    const prev = prevDone.current;
    prevDone.current = { stage: goal.stage, done: now };
    if (!prev || prev.stage !== goal.stage) return;
    const fresh = goal.reqs.filter((r) => r.done && prev.done[r.id] === false).map((r) => r.id);
    if (!fresh.length) return;
    setJustDone((j) => [...j, ...fresh]);
    setTimeout(() => setJustDone((j) => j.filter((x) => !fresh.includes(x))), 1300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneSig, goal.stage]);

  // Сворачиваемый список «Что откроется» и скрытый совет — в localStorage текущей игры
  const [unlocksOpen, setUnlocksOpen] = useGameLocal('goal-unlocks', s.createdAt, '0');
  const [tipHidden, setTipHidden] = useGameLocal('tip-hidden', s.createdAt, '');

  // Вчерашняя чистая прибыль (по всей сети): операции прошедшего дня уже не меняются
  const yesterdayNet = useMemo(
    () => (s.day > 1 ? computeMetrics(s.operations, null, s.day - 1, s.day - 1).net : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.createdAt, s.day],
  );
  const advice = buildAdvice(s, store, goal, yesterdayNet);
  // Скрыт только совет с той же ситуацией; первым показывается первый не скрытый по приоритету
  const tip = advice.find((a) => a.key !== tipHidden) ?? null;

  const go = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <>
      <button
        type="button"
        className={`plate goal-pill${goal.ready ? ' ready' : ''}`}
        aria-expanded={open}
        aria-controls="goal-tracker"
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name={goal.ready || goal.complete ? 'trophy' : 'target'} size={16} />
        <span className="goal-pill-text">
          <span className="num">{goal.pill}</span>
        </span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={14} />
      </button>
      <section id="goal-tracker" className={`plate goal-tracker${open ? ' open' : ''}`} data-tut="goal" aria-label="Текущая цель">
        <div className="goal-head">
          <div className="goal-head-text">
            <span className="goal-kicker">{goal.kicker}</span>
            <span className="goal-title">{goal.title}</span>
          </div>
          <button className="icon-btn ghost goal-close" aria-label="Свернуть цель" title="Свернуть" onClick={() => setOpen(false)}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="goal-reqs">
          {goal.reqs.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`goal-req${r.done ? ' done' : ''}${justDone.includes(r.id) ? ' just-done' : ''}`}
              title={reqTitle(r)}
              onClick={() => go(r.go)}
            >
              <span className="check" aria-hidden="true">
                <Icon name="check" size={12} strokeWidth={2.6} />
              </span>
              <span className="goal-req-label">
                <span>{r.label}</span>
                <ReqValue r={r} />
              </span>
              <Progress value={r.current} max={r.target} />
            </button>
          ))}
        </div>

        <div className="goal-actions">
          {goal.complete ? (
            <span className="goal-done">
              <Icon name="trophy" size={16} /> Сеть построена: {MAX_STORES} магазинов
            </span>
          ) : goal.ready && goal.action && goal.runAction ? (
            <button className="btn green sm" onClick={() => go(goal.runAction!)}>
              {goal.action}
            </button>
          ) : (
            <span className="goal-note">{doneCount(goal)}</span>
          )}
          {!goal.ready && (
            <button className="btn ghost xs" onClick={() => go(() => ui.go('growth'))}>
              Подробнее <Icon name="chevronRight" size={14} />
            </button>
          )}
        </div>

        {goal.unlocks.length > 0 && (
          <div className="goal-unlocks">
            <button type="button" className="goal-unlocks-toggle" aria-expanded={unlocksOpen === '1'} onClick={() => setUnlocksOpen(unlocksOpen === '1' ? '0' : '1')}>
              <span>Что откроется</span>
              <Icon name={unlocksOpen === '1' ? 'chevronUp' : 'chevronDown'} size={14} />
            </button>
            {unlocksOpen === '1' && (
              <ul>
                {goal.unlocks.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tip && (
          <div className="goal-tip" role="note">
            <Icon name="info" size={14} />
            <button type="button" className="goal-tip-text" title={tip.text} onClick={() => go(tip.run)}>
              <b>Совет</b>
              {tip.text}
            </button>
            <button type="button" className="icon-btn ghost" aria-label="Скрыть совет" title="Скрыть" onClick={() => setTipHidden(tip.key)}>
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
      </section>
    </>
  );
}

// ───── Баннер нового этапа ─────

const STAGE_HEADLINE: Record<StageId, string> = {
  1: 'Ларёк открыт',
  2: 'Магазин у дома открыт',
  3: 'Торговая сеть запущена',
};

function readSeenStage(s: GameState): number {
  const key = `${PREFIX}stage-seen:${s.createdAt}`;
  const raw = lsGet(key);
  const v = raw == null ? NaN : Number(raw);
  if (!Number.isFinite(v)) {
    // Первый запуск этой игры: просто запомнить текущий этап
    lsSet(key, String(s.stage));
    return s.stage;
  }
  return v;
}

export function StageBanner() {
  const s = useGame();
  const [seen, setSeen] = useState(() => ({ createdAt: s.createdAt, stage: readSeenStage(s) }));
  const current = seen.createdAt === s.createdAt ? seen : { createdAt: s.createdAt, stage: readSeenStage(s) };
  if (current !== seen) setSeen(current);

  const show = s.stage > current.stage;
  const stage = s.stage;

  const close = () => {
    lsSet(`${PREFIX}stage-seen:${s.createdAt}`, String(stage));
    setSeen({ createdAt: s.createdAt, stage });
  };

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, stage, s.createdAt]);

  const unlocks = useMemo(() => {
    if (!show || stage <= 1) return [];
    // Что открыл переход: список «откроется» цели предыдущего этапа
    return stageGoal({ ...s, stage: (stage - 1) as StageId })?.unlocks ?? [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, stage, s.createdAt]);

  if (!show) return null;
  return (
    <div className="stage-banner-back" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="plate stage-banner" role="dialog" aria-modal="true" aria-labelledby="stage-banner-title">
        <div className="stage-icon" aria-hidden="true">
          <Icon name="trophy" size={24} />
        </div>
        <div className="stage-num">
          Этап {stage} из {TOTAL_STAGES}
        </div>
        <h2 id="stage-banner-title">{STAGE_HEADLINE[stage]}</h2>
        {unlocks.length > 0 && (
          <ul>
            {unlocks.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        )}
        <div className="stage-actions">
          {stage === 2 && (
            <button
              className="btn"
              onClick={() => {
                close();
                ui.go('staff');
              }}
            >
              Нанять сотрудников
            </button>
          )}
          <button className="btn primary" autoFocus onClick={close}>
            Продолжить
          </button>
        </div>
      </div>
    </div>
  );
}
