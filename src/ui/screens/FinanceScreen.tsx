import { useMemo, useState } from 'react';
import { EXPENSE_HINTS, EXPENSE_NAMES } from '../../engine/catalog';
import { computeMetrics, dailySeries, periodIndexForDay, periodRange, PERIOD_NAMES, type PeriodKind } from '../../engine/finance';
import { dailyFixedCosts, getStore, invest, transfer, withdraw } from '../../engine/game';
import type { ExpenseCategory } from '../../engine/types';
import { fmtMoney, pct } from '../../engine/util';
import { game, newRequestId, useGame } from '../../state/gameStore';
import { BarChart, Card, Kpi, Money, moneyInputToKopecks, Seg, shortMoneyAxis, PageHeader } from '../components/common';
import { Icon } from '../components/Icon';
import { ui, useUi } from '../uiStore';

export function FinanceScreen() {
  const s = useGame();
  const { storeId } = useUi();
  const [kind, setKind] = useState<PeriodKind>('week');
  const [offset, setOffset] = useState(0);
  const [scope, setScope] = useState<string>(s.stores.length > 1 ? 'all' : storeId);
  const curIndex = periodIndexForDay(kind, s.day);
  const index = Math.max(1, curIndex - offset);
  const range = periodRange(kind, index, s.day);
  const sid = scope === 'all' ? null : scope;
  const opsLen = s.operations.length;
  const m = useMemo(() => computeMetrics(s.operations, sid, range.from, range.to), [opsLen, sid, range.from, range.to]);
  const allTime = useMemo(() => computeMetrics(s.operations, sid, 1, s.day), [opsLen, sid, s.day]);
  const chartFrom = kind === 'day' ? Math.max(1, range.from - 13) : kind === 'all' ? Math.max(1, s.day - 29) : range.from;
  const series = useMemo(() => dailySeries(s.operations, sid, chartFrom, range.to), [opsLen, sid, chartFrom, range.to]);
  const scopeStores = sid ? s.stores.filter((x) => x.id === sid) : s.stores;
  const initial = scopeStores.reduce((a, x) => a + x.initialCash, 0);
  const cashNow = scopeStores.reduce((a, x) => a + x.cash, 0);
  const formula = initial + allTime.revenue - allTime.purchases - allTime.opex - allTime.withdrawals - allTime.capex + allTime.investments + allTime.transfersIn - allTime.transfersOut;
  const margin = m.revenue ? m.gross / m.revenue : 0;
  const journal = (extra: Parameters<typeof ui.openJournal>[0]) => ui.openJournal({ storeId: sid ?? undefined, fromDay: range.from, toDay: range.to, ...extra });

  return (
    <div className="col gap-lg">
      <PageHeader
        icon="wallet"
        kicker="Деньги"
        title="Финансы"
      >
        Показатели считаются по журналу операций. Нажмите на показатель, чтобы открыть его операции.
      </PageHeader>

      <Card>
        <div className="row wrap between">
          <div className="row wrap">
            <Seg
              value={kind}
              onChange={(k) => {
                setKind(k);
                setOffset(0);
              }}
              options={(['day', 'week', 'month', 'all'] as PeriodKind[]).map((k) => ({ value: k, label: PERIOD_NAMES[k] }))}
            />
            {kind !== 'all' && (
              <div className="row">
                <button className="btn sm" disabled={index <= 1} onClick={() => setOffset(offset + 1)} aria-label="Предыдущий период" title="Предыдущий период">
                  <Icon name="chevronLeft" size={16} />
                </button>
                <b className="small">{range.label}</b>
                <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 1))} aria-label="Следующий период" title="Следующий период">
                  <Icon name="chevronRight" size={16} />
                </button>
              </div>
            )}
            {kind === 'all' && <b className="small">{range.label}</b>}
          </div>
          <select className="select" value={scope} onChange={(e) => setScope(e.target.value)}>
            {s.stores.length > 1 && <option value="all">Вся сеть</option>}
            {s.stores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <div className="grid g4">
        <Kpi label="Выручка" value={fmtMoney(m.revenue)} sub={`${m.salesCount} продаж · ${m.unitsSold} шт.`} accent="var(--mint)" onClick={() => journal({ type: 'sale' })} />
        <Kpi label="Себестоимость проданного" value={fmtMoney(m.cogs)} sub="Закупочная цена проданных единиц" accent="var(--sky)" onClick={() => journal({ type: 'sale' })} />
        <Kpi label="Валовая прибыль" value={<Money k={m.gross} colored />} sub={`Выручка − себестоимость · маржа ${pct(margin)}`} accent="var(--mint)" />
        <Kpi label="Операционные расходы" value={fmtMoney(m.opex)} sub="Аренда, зарплаты, логистика, коммуналка, реклама" accent="var(--red)" onClick={() => journal({ type: 'expense' })} />
        <Kpi label="Чистая прибыль" value={<Money k={m.net} colored />} sub="Валовая прибыль − операционные расходы" accent="var(--gold)" />
        <Kpi label="Закупки товаров" value={fmtMoney(m.purchases)} sub={`${m.purchaseCount} поставок · ${m.purchaseUnits} шт. · в запасы, не в расходы`} accent="var(--sky)" onClick={() => journal({ type: 'purchase' })} />
        <Kpi label="Забрано владельцем" value={fmtMoney(m.withdrawals)} sub="Не расход бизнеса" accent="var(--gold)" onClick={() => journal({ type: 'withdrawal' })} />
        <Kpi label="Изменение денег за период" value={<Money k={m.cashDelta} colored sign />} sub={`${m.opsCount} операций в журнале`} accent="var(--violet)" onClick={() => journal({})} />
      </div>

      <div className="grid g2">
        <Card title="Динамика по дням" sub="Выручка, валовая и чистая прибыль">
          <BarChart
            labels={series.map((d) => `Д${d.day}`)}
            series={[
              { name: 'Выручка', color: 'var(--chart-1)', values: series.map((d) => d.revenue) },
              { name: 'Валовая прибыль', color: 'var(--chart-2)', values: series.map((d) => d.gross) },
              { name: 'Чистая прибыль', color: 'var(--chart-3)', values: series.map((d) => d.net) },
            ]}
            format={shortMoneyAxis}
          />
        </Card>
        <Card title="Операционные расходы по статьям" sub={range.label}>
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Статья</th>
                  <th className="r">Сумма</th>
                  <th className="r">Доля</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(EXPENSE_NAMES) as ExpenseCategory[]).map((c) => (
                  <tr key={c} className="clickable" onClick={() => journal({ type: 'expense', expenseCategory: c })}>
                    <td>
                      <div className="cell-main">{EXPENSE_NAMES[c]}</div>
                      <div className="cell-sub">{EXPENSE_HINTS[c]}</div>
                    </td>
                    <td className="r num">{fmtMoney(m.expenses[c])}</td>
                    <td className="r num muted">{m.opex ? pct(m.expenses[c] / m.opex, 0) : '—'}</td>
                  </tr>
                ))}
                <tr>
                  <td className="bold">Итого</td>
                  <td className="r num bold">{fmtMoney(m.opex)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          <div className="small muted mt">
            Списывается ежедневно в 22:00:{' '}
            {scopeStores.map((st) => {
              const f = dailyFixedCosts(st);
              return `${st.name} — аренда ${fmtMoney(f.rent)}, коммуналка ${fmtMoney(f.utilities)}, зарплаты ${fmtMoney(f.salary)}`;
            }).join('; ')}
            .
          </div>
        </Card>
      </div>

      <div className="grid g2">
        <Card title="Денежный баланс по формуле" sub={`${sid ? getStore(s, sid)?.name : 'Вся сеть'} · за всё время`}>
          <div className="formula">
            <div>
              Начальный баланс <span className="num">{fmtMoney(initial)}</span>
            </div>
            <div>
              + выручка от продаж <span className="num pos">{fmtMoney(allTime.revenue)}</span>
            </div>
            <div>
              − оплата поставок <span className="num neg">{fmtMoney(allTime.purchases)}</span>
            </div>
            <div>
              − операционные расходы <span className="num neg">{fmtMoney(allTime.opex)}</span>
            </div>
            <div>
              − деньги, забранные владельцем <span className="num neg">{fmtMoney(allTime.withdrawals)}</span>
            </div>
            {allTime.capex > 0 && (
              <div>
                − капвложения (расширение, новые точки) <span className="num neg">{fmtMoney(allTime.capex)}</span>
              </div>
            )}
            {allTime.investments > 0 && (
              <div>
                + вложения владельца <span className="num pos">{fmtMoney(allTime.investments)}</span>
              </div>
            )}
            {(allTime.transfersIn > 0 || allTime.transfersOut > 0) && (
              <div>
                ± переводы между точками <span className="num">{fmtMoney(allTime.transfersIn - allTime.transfersOut, { sign: true })}</span>
              </div>
            )}
            <div className="formula-total">
              = <b className="num">{fmtMoney(formula)}</b> · фактически в кассе <b className="num">{fmtMoney(cashNow)}</b> {formula === cashNow ? (
                <span className="badge ok">
                  <Icon name="check" size={14} />
                  сходится
                </span>
              ) : (
                <span className="badge fail">
                  <Icon name="alert" size={14} />
                  расхождение
                </span>
              )}
            </div>
          </div>
          <div className="small muted mt">
            Закупка становится запасом, в прибыль попадает только себестоимость проданного. За всё время: закупки {fmtMoney(allTime.purchases)} − себестоимость
            проданного {fmtMoney(allTime.cogs)} = {fmtMoney(allTime.purchases - allTime.cogs)} в товарных запасах.
          </div>
          <button className="btn sm mt" onClick={() => ui.openJournal({ type: 'all' })}>
            <Icon name="journal" size={16} />
            Открыть сверку в журнале
          </button>
        </Card>
        <MoneyPanel />
      </div>
    </div>
  );
}

function MoneyPanel() {
  const s = useGame();
  const { storeId } = useUi();
  const [from, setFrom] = useState(storeId);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'withdraw' | 'invest' | 'transfer'>('withdraw');
  const [to, setTo] = useState(s.stores.find((x) => x.id !== storeId)?.id ?? '');
  const store = getStore(s, from) ?? s.stores[0]!;
  const network = s.stores.reduce((a, x) => a + x.cash, 0);
  const k = moneyInputToKopecks(amount || '0');

  const run = () => {
    const rid = newRequestId();
    const r = game.act((st) => (mode === 'withdraw' ? withdraw(st, store.id, k, rid) : mode === 'invest' ? invest(st, store.id, k, rid) : transfer(st, store.id, to, k, rid)));
    if (r.ok) {
      ui.toast('ok', mode === 'withdraw' ? `Вы забрали ${fmtMoney(k)} себе` : mode === 'invest' ? `Вложено ${fmtMoney(k)} в бизнес` : `Переведено ${fmtMoney(k)}`);
      setAmount('');
    } else ui.toast('err', r.error ?? 'Ошибка');
  };
  const reserve = dailyFixedCosts(store);
  const safe = Math.max(0, store.cash - (reserve.rent + reserve.utilities + reserve.salary) * 2);

  return (
    <Card title="Деньги бизнеса и личные деньги" sub="Личные деньги хранятся отдельно от касс магазинов">
      <div className="grid g3">
        <Kpi label="Касса магазина" value={<Money k={store.cash} />} accent="var(--mint)" />
        <Kpi label="Деньги всей сети" value={<Money k={network} />} accent="var(--sky)" />
        <Kpi label="Личные деньги" value={<span className="gold">{fmtMoney(s.personalCash)}</span>} accent="var(--gold)" />
      </div>
      <div className="mt">
        <Seg
          value={mode}
          onChange={setMode}
          options={[
            { value: 'withdraw', label: 'Забрать себе' },
            { value: 'invest', label: 'Вложить в бизнес' },
            ...(s.stores.length > 1 ? [{ value: 'transfer' as const, label: 'Перевод между точками' }] : []),
          ]}
        />
      </div>
      <div className={`grid ${mode === 'transfer' ? 'g3' : 'g2'} mt`} style={{ alignItems: 'end' }}>
        <div className="field">
          <label>{mode === 'transfer' ? 'Откуда' : 'Магазин'}</label>
          <select className="select" value={store.id} onChange={(e) => setFrom(e.target.value)}>
            {s.stores.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({fmtMoney(x.cash)})
              </option>
            ))}
          </select>
        </div>
        {mode === 'transfer' && (
          <div className="field">
            <label>Куда</label>
            <select className="select" value={to} onChange={(e) => setTo(e.target.value)}>
              {s.stores
                .filter((x) => x.id !== store.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </div>
        )}
        <div className="field">
          <label>Сумма, ₽</label>
          <input className="input num" inputMode="decimal" value={amount} placeholder="0" onChange={(e) => setAmount(e.target.value)} />
        </div>
      </div>
      <div className="row wrap mt">
        {mode === 'withdraw' && (
          <button className="btn sm" onClick={() => setAmount(String(Math.floor(safe / 100)))} title="Касса минус запас на 2 дня обязательных платежей">
            Свободные: {fmtMoney(Math.floor(safe / 100) * 100)}
          </button>
        )}
        <button className="btn primary" disabled={!(k > 0)} onClick={run}>
          {mode === 'withdraw' ? 'Забрать деньги' : mode === 'invest' ? 'Вложить деньги' : 'Перевести деньги'}
        </button>
      </div>
      <div className="small muted mt">
        {mode === 'withdraw' && 'Деньги уходят из кассы в личные. Это не расход: чистая прибыль не меняется.'}
        {mode === 'invest' && 'Личные деньги уходят в кассу магазина. Это не выручка: прибыль не меняется.'}
        {mode === 'transfer' && 'Общие деньги сети не меняются: в одном магазине минус, в другом плюс.'}
      </div>
    </Card>
  );
}
