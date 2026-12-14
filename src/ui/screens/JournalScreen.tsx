import { useEffect, useMemo, useState } from 'react';
import { CATEGORIES, EXPENSE_NAMES, OP_TYPE_NAMES, PRODUCT_MAP } from '../../engine/catalog';
import { reconcile } from '../../engine/finance';
import { getStore } from '../../engine/game';
import type { CategoryId, ExpenseCategory, Operation, OpSource, OpType } from '../../engine/types';
import { fmtDate, fmtMoney, fmtTime } from '../../engine/util';
import { useGame } from '../../state/gameStore';
import { Card, Kpi, Modal, Money, Pager, SortTh, useDebounced, usePaged, type SortState, PageHeader } from '../components/common';
import { Icon } from '../components/Icon';
import { ProductIcon } from '../components/ProductIcon';
import { ui, useUi } from '../uiStore';

const SOURCE_NAMES: Record<OpSource, string> = {
  player: 'Игрок',
  automation: 'Автоматизация',
  buyer: 'Закупщик',
  simulation: 'Симуляция',
  system: 'Система',
  customer: 'Покупатель',
};

type SortKey = 'seq' | 'total' | 'cashDelta';

export function JournalScreen() {
  const [tab, setTab] = useState<'ops' | 'rec'>('ops');
  return (
    <div className="col gap-lg">
      <PageHeader
        icon="journal"
        kicker="Деньги"
        title="Журнал операций"
      >
        Продажи, поставки, расходы и движения денег. Откройте операцию, чтобы увидеть, как она изменила деньги и остатки.
      </PageHeader>
      <div className="tabs">
        <button className={tab === 'ops' ? 'on' : ''} onClick={() => setTab('ops')}>
          Операции
        </button>
        <button className={tab === 'rec' ? 'on' : ''} onClick={() => setTab('rec')}>
          Сверка с журналом
        </button>
      </div>
      {tab === 'ops' ? <OpsTable /> : <Reconciliation />}
    </div>
  );
}

function OpsTable() {
  const s = useGame();
  const { journalPreset } = useUi();
  const [search, setSearch] = useState('');
  const [store, setStore] = useState('all');
  const [type, setType] = useState<OpType | 'all'>('all');
  const [cat, setCat] = useState<CategoryId | 'all'>('all');
  const [exp, setExp] = useState<ExpenseCategory | 'all'>('all');
  const [source, setSource] = useState<OpSource | 'all'>('all');
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [sort, setSort] = useState<SortState<SortKey>>({ key: 'seq', dir: 'desc' });
  const [open, setOpen] = useState<Operation | null>(null);
  const q = useDebounced(search.trim().toLowerCase(), 200);

  useEffect(() => {
    if (!journalPreset) return;
    setSearch(journalPreset.search ?? '');
    setStore(journalPreset.storeId ?? 'all');
    setType(journalPreset.type ?? 'all');
    setExp((journalPreset.expenseCategory as ExpenseCategory) ?? 'all');
    setFromDay(journalPreset.fromDay ? String(journalPreset.fromDay) : '');
    setToDay(journalPreset.toDay ? String(journalPreset.toDay) : '');
    setCat('all');
    setSource('all');
  }, [journalPreset?.token]);

  const opsLen = s.operations.length;
  const filtered = useMemo(() => {
    const fd = fromDay ? Number(fromDay) : -Infinity;
    const td = toDay ? Number(toDay) : Infinity;
    const res = s.operations.filter((op) => {
      if (op.day < fd || op.day > td) return false;
      if (store !== 'all' && op.storeId !== store) return false;
      if (type !== 'all' && op.type !== type) return false;
      if (exp !== 'all' && op.expenseCategory !== exp) return false;
      if (source !== 'all' && op.source !== source) return false;
      if (cat !== 'all' && !op.lines.some((l) => l.category === cat)) return false;
      if (q) {
        const hay = `${op.id} ${op.counterparty?.name ?? ''} ${op.counterparty?.id ?? ''} ${op.note ?? ''} ${op.ruleId ?? ''} ${op.linkedOpId ?? ''} ${op.lines.map((l) => l.name).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const dir = sort.dir === 'asc' ? 1 : -1;
    res.sort((a, b) => (a[sort.key] - b[sort.key]) * dir || (a.seq - b.seq) * dir);
    return res;
  }, [opsLen, q, store, type, cat, exp, source, fromDay, toDay, sort]);

  const totals = useMemo(() => {
    let cash = 0;
    let revenue = 0;
    let purchases = 0;
    let expenses = 0;
    let units = 0;
    for (const op of filtered) {
      cash += op.cashDelta;
      if (op.type === 'sale') revenue += op.total;
      if (op.type === 'purchase') purchases += op.total;
      if (op.type === 'expense') expenses += op.total;
      for (const sc of op.stockChanges) units += sc.after - sc.before;
    }
    return { cash, revenue, purchases, expenses, units };
  }, [filtered]);

  const paged = usePaged(filtered, 50, `${q}|${store}|${type}|${cat}|${exp}|${source}|${fromDay}|${toDay}|${sort.key}${sort.dir}`);
  const reset = () => {
    setSearch('');
    setStore('all');
    setType('all');
    setCat('all');
    setExp('all');
    setSource('all');
    setFromDay('');
    setToDay('');
  };

  return (
    <>
      <Card>
        <div className="filters">
          <div className="field grow" style={{ minWidth: 180 }}>
            <label>Поиск</label>
            <input className="input" placeholder="ID, товар, контрагент, примечание" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="field">
            <label>Магазин</label>
            <select className="select" value={store} onChange={(e) => setStore(e.target.value)}>
              <option value="all">Все</option>
              {s.stores.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Тип операции</label>
            <select className="select" value={type} onChange={(e) => setType(e.target.value as OpType | 'all')}>
              <option value="all">Все</option>
              {(Object.keys(OP_TYPE_NAMES) as OpType[]).map((t) => (
                <option key={t} value={t}>
                  {OP_TYPE_NAMES[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Категория товара</label>
            <select className="select" value={cat} onChange={(e) => setCat(e.target.value as CategoryId | 'all')}>
              <option value="all">Все</option>
              {(Object.keys(CATEGORIES) as CategoryId[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORIES[c].name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Статья расхода</label>
            <select className="select" value={exp} onChange={(e) => setExp(e.target.value as ExpenseCategory | 'all')}>
              <option value="all">Все</option>
              {(Object.keys(EXPENSE_NAMES) as ExpenseCategory[]).map((c) => (
                <option key={c} value={c}>
                  {EXPENSE_NAMES[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Источник</label>
            <select className="select" value={source} onChange={(e) => setSource(e.target.value as OpSource | 'all')}>
              <option value="all">Все</option>
              {(Object.keys(SOURCE_NAMES) as OpSource[]).map((c) => (
                <option key={c} value={c}>
                  {SOURCE_NAMES[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>С дня</label>
            <input className="input num" style={{ width: 80 }} inputMode="numeric" value={fromDay} placeholder="1" onChange={(e) => setFromDay(e.target.value.replace(/\D/g, ''))} />
          </div>
          <div className="field">
            <label>По день</label>
            <input className="input num" style={{ width: 80 }} inputMode="numeric" value={toDay} placeholder={String(s.day)} onChange={(e) => setToDay(e.target.value.replace(/\D/g, ''))} />
          </div>
          <button className="btn" onClick={reset}>
            Сбросить фильтры
          </button>
        </div>
        <div className="grid g2">
          <Kpi label="Найдено операций" value={filtered.length.toLocaleString('ru-RU')} sub={`из ${opsLen.toLocaleString('ru-RU')}`} />
          <Kpi label="Изменение денег" value={<Money k={totals.cash} colored sign />} />
          <Kpi label="Выручка" value={fmtMoney(totals.revenue)} />
          <Kpi label="Поставки" value={fmtMoney(totals.purchases)} />
          <Kpi label="Расходы" value={fmtMoney(totals.expenses)} />
          <Kpi label="Изменение остатков" value={`${totals.units > 0 ? '+' : ''}${totals.units.toLocaleString('ru-RU')} шт.`} />
        </div>
      </Card>

      <Card>
        <div className="table-wrap" style={{ maxHeight: 640 }}>
          <table className="t">
            <thead>
              <tr>
                <SortTh k="seq" sort={sort} setSort={setSort}>
                  ID / время
                </SortTh>
                <th>Тип</th>
                <th>Магазин</th>
                <th>Содержание</th>
                <th>Контрагент</th>
                <SortTh k="total" sort={sort} setSort={setSort} right>
                  Сумма
                </SortTh>
                <SortTh k="cashDelta" sort={sort} setSort={setSort} right>
                  Деньги
                </SortTh>
                <th className="r">Остатки</th>
              </tr>
            </thead>
            <tbody>
              {paged.slice.map((op) => (
                <OpRow key={op.id} op={op} storeName={getStore(s, op.storeId)?.name ?? op.storeId} onOpen={() => setOpen(op)} />
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && <div className="empty">Операций по фильтрам не найдено</div>}
        </div>
        <Pager {...paged} />
      </Card>
      {open && <OpDetails op={open} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </>
  );
}

function opSummary(op: Operation): string {
  if (op.lines.length) {
    const first = op.lines
      .slice(0, 3)
      .map((l) => `${l.name.split(' ')[0]} ×${l.qty}`)
      .join(', ');
    return op.lines.length > 3 ? `${first} и ещё ${op.lines.length - 3}` : first;
  }
  if (op.type === 'expense' && op.expenseCategory) return `${EXPENSE_NAMES[op.expenseCategory]}: ${op.note ?? ''}`;
  return op.note ?? '';
}

function OpRow({ op, storeName, onOpen }: { op: Operation; storeName: string; onOpen: () => void }) {
  const units = op.stockChanges.reduce((a, c) => a + c.after - c.before, 0);
  return (
    <tr className="clickable" onClick={onOpen}>
      <td>
        <div className="cell-main num">{op.id}</div>
        <div className="cell-sub">
          День {op.day}, {fmtTime(op.minute)}
        </div>
      </td>
      <td>
        <span className={`badge ${op.type}`}>{op.type === 'expense' && op.expenseCategory ? EXPENSE_NAMES[op.expenseCategory] : OP_TYPE_NAMES[op.type]}</span>
        <div className="cell-sub">{SOURCE_NAMES[op.source]}</div>
      </td>
      <td className="small">{storeName}</td>
      <td className="small" style={{ maxWidth: 320 }}>
        {opSummary(op)}
      </td>
      <td className="small muted">{op.counterparty?.name ?? '—'}</td>
      <td className="r num">{fmtMoney(op.total)}</td>
      <td className="r">
        <Money k={op.cashDelta} colored sign className="small" />
      </td>
      <td className={`r num small ${units > 0 ? 'pos' : units < 0 ? 'neg' : 'dim'}`}>{units ? `${units > 0 ? '+' : ''}${units} шт.` : '—'}</td>
    </tr>
  );
}

function OpDetails({ op, onClose, onOpen }: { op: Operation; onClose: () => void; onOpen: (o: Operation) => void }) {
  const s = useGame();
  const store = getStore(s, op.storeId);
  const linked = op.linkedOpId ? s.operations.find((x) => x.id === op.linkedOpId) : undefined;
  return (
    <Modal title={`${OP_TYPE_NAMES[op.type]} ${op.id}`} onClose={onClose} wide>
      <div className="grid g2">
        <dl className="kv">
          <dt>Тип</dt>
          <dd>
            <span className={`badge ${op.type}`}>{OP_TYPE_NAMES[op.type]}</span> {op.expenseCategory && EXPENSE_NAMES[op.expenseCategory]}
          </dd>
          <dt>Дата и время</dt>
          <dd>
            День {op.day} ({fmtDate(op.day)}), {fmtTime(op.minute)}
          </dd>
          <dt>Магазин</dt>
          <dd>{store?.name ?? op.storeId}</dd>
          <dt>Источник</dt>
          <dd>
            {SOURCE_NAMES[op.source]}
            {op.ruleId && ` · правило ${op.ruleId}`}
          </dd>
          {op.counterparty && (
            <>
              <dt>{op.counterparty.kind === 'customer' ? 'Покупатель' : op.counterparty.kind === 'supplier' ? 'Поставщик' : 'Контрагент'}</dt>
              <dd>
                {op.counterparty.name} <span className="dim">({op.counterparty.id})</span>
              </dd>
            </>
          )}
          {op.note && (
            <>
              <dt>Примечание</dt>
              <dd>{op.note}</dd>
            </>
          )}
          {linked && (
            <>
              <dt>Связанная операция</dt>
              <dd>
                <button className="btn xs" onClick={() => onOpen(linked)}>
                  {linked.id} · {OP_TYPE_NAMES[linked.type]} {fmtMoney(linked.total)}
                </button>
              </dd>
            </>
          )}
        </dl>
        <div className="formula">
          <div>Деньги магазина до: {fmtMoney(op.cashBefore)}</div>
          <div>
            Изменение: <Money k={op.cashDelta} colored sign />
          </div>
          <div>
            Деньги после: <b>{fmtMoney(op.cashAfter)}</b>
          </div>
          {op.type === 'sale' && (
            <>
              <div style={{ marginTop: 8 }}>Выручка: {fmtMoney(op.total)}</div>
              <div>Себестоимость: {fmtMoney(op.cogs)}</div>
              <div>
                Валовая прибыль: <Money k={op.total - op.cogs} colored />
              </div>
            </>
          )}
          {op.type === 'withdrawal' && <div style={{ marginTop: 8 }}>Личные деньги владельца: +{fmtMoney(op.total)} (не расход бизнеса)</div>}
        </div>
      </div>
      {op.lines.length > 0 && (
        <div className="table-wrap mt">
          <table className="t">
            <thead>
              <tr>
                <th>Товар</th>
                <th className="r">Кол-во</th>
                <th className="r">{op.type === 'purchase' ? 'Закупочная цена' : 'Цена продажи'}</th>
                <th className="r">Сумма</th>
                {op.type === 'sale' && <th className="r">Себестоимость</th>}
                <th className="r">Остаток до → после</th>
              </tr>
            </thead>
            <tbody>
              {op.lines.map((l) => {
                const sc = op.stockChanges.find((c) => c.productId === l.productId);
                return (
                  <tr key={l.productId}>
                    <td>
                      <span className="row" style={{ gap: 6 }}>
                        {PRODUCT_MAP[l.productId] && <ProductIcon id={l.productId} size={20} />}
                        {l.name}
                      </span>
                      <div className="cell-sub">{CATEGORIES[l.category].name}</div>
                    </td>
                    <td className="r num">{l.qty}</td>
                    <td className="r num">{fmtMoney(l.price)}</td>
                    <td className="r num">{fmtMoney(l.amount)}</td>
                    {op.type === 'sale' && <td className="r num">{fmtMoney(l.cogs ?? 0)}</td>}
                    <td className="r num">{sc ? `${sc.before} → ${sc.after}` : '—'}</td>
                  </tr>
                );
              })}
              <tr>
                <td className="bold">Итого</td>
                <td className="r num bold">{op.lines.reduce((a, l) => a + l.qty, 0)}</td>
                <td />
                <td className="r num bold">{fmtMoney(op.total)}</td>
                {op.type === 'sale' && <td className="r num bold">{fmtMoney(op.cogs)}</td>}
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

function Reconciliation() {
  const s = useGame();
  const opsLen = s.operations.length;
  const [stamp, setStamp] = useState(0);
  const checks = useMemo(() => reconcile(s, (k) => fmtMoney(k)), [opsLen, stamp, s.personalCash]);
  const ok = checks.every((c) => c.ok);
  return (
    <Card
      title={
        <span className="row" style={{ gap: 6 }}>
          <Icon name={ok ? 'check' : 'alert'} size={18} />
          {ok ? 'Все показатели сходятся с журналом' : 'Есть расхождения'}
        </span>
      }
      sub={`Проверено ${opsLen.toLocaleString('ru-RU')} операций: суммы пересчитаны из журнала и сравнены с состоянием игры.`}
      actions={
        <button className="btn sm" onClick={() => setStamp(Date.now())}>
          <Icon name="refresh" size={16} />
          Перепроверить
        </button>
      }
    >
      <div className="col">
        {checks.map((c) => (
          <div key={c.id} className="req">
            <div className="row wrap between">
              <b className="row" style={{ gap: 6 }}>
                <Icon name={c.ok ? 'check' : 'alert'} size={16} />
                {c.title}
              </b>
              <span className={`badge ${c.ok ? 'ok' : 'fail'}`}>{c.ok ? 'сходится' : 'расхождение'}</span>
            </div>
            <div className="small muted">{c.description}</div>
            <div className="small">
              Ожидается: <span className="num">{c.expected}</span>
            </div>
            <div className="small">
              Факт: <span className="num">{c.actual}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="row mt">
        <button className="btn sm" onClick={() => ui.go('finance')}>
          К финансам
          <Icon name="arrowRight" size={16} />
        </button>
      </div>
    </Card>
  );
}
