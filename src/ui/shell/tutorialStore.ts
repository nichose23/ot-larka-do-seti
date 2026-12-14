// Обучение новой игры: 5 коротких шагов поверх мира. Состояние хранится в localStorage
// отдельно от сохранения игры (ключ с createdAt — новая игра начинает обучение заново).
import { useSyncExternalStore } from 'react';
import { game } from '../../state/gameStore';
import type { GameState } from '../../engine/types';

export type TutStepId = 'world' | 'purchase' | 'speed' | 'stock' | 'goal';
export const TUT_STEPS: TutStepId[] = ['world', 'purchase', 'speed', 'stock', 'goal'];
export const TUT_TOTAL = TUT_STEPS.length;

type TutStatus = 'active' | 'done' | 'skipped';

interface TutRecord {
  status: TutStatus;
  step: number; // 0..TUT_TOTAL-1
  completed: TutStepId[]; // шаги, засчитанные автоматически (чтобы «Назад» не перескакивал вперёд снова)
}

export interface TutorialView {
  /** Обучение показывается */
  active: boolean;
  /** Индекс шага 0..4 */
  step: number;
  id: TutStepId;
  completed: TutStepId[];
}

const PREFIX = 'ot-larka-do-seti:tutorial:';

let createdAt: number | null = null;
let record: TutRecord | null = null; // null — записи нет (обучение ещё не начиналось/не завершалось)
let view: TutorialView = { active: false, step: 0, id: 'world', completed: [] };
const listeners = new Set<() => void>();

function key(c: number): string {
  return `${PREFIX}${c}`;
}

function readRecord(c: number): TutRecord | null {
  try {
    const raw = localStorage.getItem(key(c));
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<TutRecord>;
    if (r.status !== 'active' && r.status !== 'done' && r.status !== 'skipped') return null;
    const step = Math.max(0, Math.min(TUT_TOTAL - 1, Math.floor(Number(r.step) || 0)));
    const completed = Array.isArray(r.completed) ? r.completed.filter((x): x is TutStepId => TUT_STEPS.includes(x as TutStepId)) : [];
    return { status: r.status, step, completed };
  } catch {
    return null;
  }
}

function writeRecord(): void {
  if (createdAt == null || !record) return;
  try {
    localStorage.setItem(key(createdAt), JSON.stringify(record));
  } catch {
    /* хранилище недоступно — обучение просто не запомнится */
  }
}

function computeView(s: GameState | null): TutorialView {
  const r = record;
  let active = false;
  if (r) active = r.status === 'active';
  else active = !!s && s.tutorialDismissed === false;
  const step = r?.step ?? 0;
  return { active, step, id: TUT_STEPS[step]!, completed: r?.completed ?? [] };
}

function emit(): void {
  view = computeView(game.state);
  for (const l of listeners) l();
}

/** Подхватить текущую игру: при смене createdAt (новая игра) — загрузить её запись. */
function sync(): void {
  const s = game.state;
  if (!s) return;
  if (s.createdAt !== createdAt) {
    createdAt = s.createdAt;
    record = readRecord(s.createdAt);
    view = computeView(s);
    return;
  }
  // Флаг tutorialDismissed мог измениться (например, другая часть интерфейса скрыла обучение)
  const next = computeView(s);
  if (next.active !== view.active) view = next;
}

function ensureRecord(): TutRecord {
  if (!record) record = { status: 'active', step: 0, completed: [] };
  return record;
}

function dismissInGame(): void {
  if (game.state && !game.state.tutorialDismissed) {
    game.act((st) => {
      st.tutorialDismissed = true;
    });
  }
}

export const tutorial = {
  get(): TutorialView {
    sync();
    return view;
  },
  subscribe(l: () => void): () => void {
    listeners.add(l);
    const unsub = game.subscribe(() => {
      // Обновление при смене игры или флага tutorialDismissed
      const before = view;
      sync();
      if (view !== before) l();
    });
    return () => {
      listeners.delete(l);
      unsub();
    };
  },
  /** Начать обучение заново с шага 1 (кнопка «Помощь» в HUD). */
  restart(): void {
    sync();
    if (createdAt == null) return;
    record = { status: 'active', step: 0, completed: [] };
    writeRecord();
    emit();
  },
  /** Пропустить обучение. */
  skip(): void {
    sync();
    if (createdAt == null) return;
    const r = ensureRecord();
    r.status = 'skipped';
    writeRecord();
    dismissInGame();
    emit();
  },
  /** Завершить обучение (последний шаг). */
  finish(): void {
    sync();
    if (createdAt == null) return;
    const r = ensureRecord();
    r.status = 'done';
    r.step = TUT_TOTAL - 1;
    writeRecord();
    dismissInGame();
    emit();
  },
  next(): void {
    sync();
    if (!view.active) return;
    const r = ensureRecord();
    if (r.step >= TUT_TOTAL - 1) {
      tutorial.finish();
      return;
    }
    r.step++;
    writeRecord();
    emit();
  },
  back(): void {
    sync();
    if (!view.active) return;
    const r = ensureRecord();
    if (r.step <= 0) return;
    r.step--;
    writeRecord();
    emit();
  },
  /** Шаг выполнен игроком — засчитать и перейти к следующему (один раз на шаг). */
  complete(id: TutStepId): void {
    sync();
    if (!view.active) return;
    const r = ensureRecord();
    if (r.completed.includes(id)) return;
    r.completed = [...r.completed, id];
    if (TUT_STEPS[r.step] === id && r.step < TUT_TOTAL - 1) r.step++;
    writeRecord();
    emit();
  },
  isActive(): boolean {
    return tutorial.get().active;
  },
};

export function useTutorial(): TutorialView {
  return useSyncExternalStore(tutorial.subscribe, tutorial.get);
}

// ───── Условия автоматических шагов ─────

/** seq первой закупки игрока (source 'player') или null. */
let scan = { createdAt: -1, upTo: 0, seq: null as number | null };
export function firstPlayerPurchaseSeq(s: GameState): number | null {
  // Инкрементальный просмотр журнала: операции только дописываются в конец
  if (scan.createdAt !== s.createdAt || scan.upTo > s.operations.length) scan = { createdAt: s.createdAt, upTo: 0, seq: null };
  if (scan.seq != null) return scan.seq;
  const ops = s.operations;
  for (let i = scan.upTo; i < ops.length; i++) {
    const op = ops[i]!;
    if (op.type === 'purchase' && op.source === 'player') {
      scan.seq = op.seq;
      break;
    }
  }
  scan.upTo = ops.length;
  return scan.seq;
}

/** Была ли продажа покупателю после закупки с указанным seq. */
export function hasSaleAfter(s: GameState, seq: number): boolean {
  for (let i = s.operations.length - 1; i >= 0; i--) {
    const op = s.operations[i]!;
    if (op.seq <= seq) return false;
    if (op.type === 'sale') return true;
  }
  return false;
}
