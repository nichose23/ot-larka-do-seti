import type { GameState } from '../engine/types';

// Хранилище: IndexedDB. Большие журналы (операции, автоматизация, адаптация) дописываются инкрементально,
// остальное состояние сохраняется целиком. Всё пишется в одной транзакции, поэтому сохранение атомарно:
// после перезапуска журнал и балансы всегда согласованы.
const DB_NAME = 'ot-larka-do-seti';
const DB_VERSION = 1;
const LOGS = ['operations', 'automationLog', 'demandLog'] as const;
type LogKey = (typeof LOGS)[number];

export interface SaveCursor {
  operations: number;
  automationLog: number;
  demandLog: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      for (const k of LOGS) if (!db.objectStoreNames.contains(k)) db.createObjectStore(k, { keyPath: 'seq' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  // Ошибка открытия не кэшируется: следующая попытка сохранения откроет БД заново
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Транзакция прервана'));
  });
}

function getAll<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const r = store.getAll();
    r.onsuccess = () => resolve(r.result as T[]);
    r.onerror = () => reject(r.error);
  });
}

function get<T>(store: IDBObjectStore, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const r = store.get(key);
    r.onsuccess = () => resolve(r.result as T | undefined);
    r.onerror = () => reject(r.error);
  });
}

export async function loadGame(): Promise<{ state: GameState; cursor: SaveCursor } | null> {
  const db = await openDb();
  const tx = db.transaction(['meta', ...LOGS], 'readonly');
  const meta = await get<GameState>(tx.objectStore('meta'), 'state');
  if (!meta) return null;
  const [operations, automationLog, demandLog] = await Promise.all(LOGS.map((k) => getAll<never>(tx.objectStore(k))));
  const byKey = (a: { seq: number }, b: { seq: number }) => a.seq - b.seq;
  const state: GameState = {
    ...meta,
    operations: (operations as GameState['operations']).sort(byKey),
    automationLog: (automationLog as GameState['automationLog']).sort(byKey),
    demandLog: (demandLog as GameState['demandLog']).sort(byKey),
  };
  return { state, cursor: { operations: state.operations.length, automationLog: state.automationLog.length, demandLog: state.demandLog.length } };
}

export class SaveConflictError extends Error {}

// reset = true — первая запись новой игры: старое сохранение удаляется в той же транзакции.
export async function saveGame(state: GameState, cursor: SaveCursor, reset = false): Promise<SaveCursor> {
  const db = await openDb();
  const tx = db.transaction(['meta', ...LOGS], 'readwrite');
  const done$ = done(tx);
  done$.catch(() => undefined);
  if (reset) {
    tx.objectStore('meta').clear();
    for (const k of LOGS) tx.objectStore(k).clear();
    cursor = { operations: 0, automationLog: 0, demandLog: 0 };
  } else {
    // Защита от двух вкладок: пишем, только если в БД именно та игра и тот же журнал, что мы сохранили в прошлый раз.
    const prev = await get<GameState>(tx.objectStore('meta'), 'state');
    if (prev && (prev.createdAt !== state.createdAt || prev.seq.op !== cursor.operations)) {
      tx.abort();
      throw new SaveConflictError('Игра открыта и сохранена в другой вкладке — сохранение здесь остановлено, чтобы не испортить прогресс. Перезагрузите страницу.');
    }
  }
  const meta: GameState = { ...state, operations: [], automationLog: [], demandLog: [] };
  tx.objectStore('meta').put(meta, 'state');
  const next: SaveCursor = { ...cursor };
  for (const k of LOGS as readonly LogKey[]) {
    const arr = state[k] as { seq: number }[];
    const os = tx.objectStore(k);
    for (let i = cursor[k]; i < arr.length; i++) os.put(arr[i]);
    next[k] = arr.length;
  }
  await done$;
  return next;
}

export async function clearGame(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['meta', ...LOGS], 'readwrite');
  tx.objectStore('meta').clear();
  for (const k of LOGS) tx.objectStore(k).clear();
  await done(tx);
}
